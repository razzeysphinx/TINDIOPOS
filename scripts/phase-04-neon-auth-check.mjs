import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const harnesses = ["phase-04-neon-api-certification.mjs", "phase-04-pos-v2-core-deployed-check.mjs", "phase-04-v2-final-deployed-certification.mjs"];

test("Phase 04 stable harnesses use the shared Neon auth boundary", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(manifest.scripts["test:phase-04-neon-auth"], "node --test scripts/phase-04-neon-auth-check.mjs");
  assert.equal(manifest.scripts["certify:production:api"], "node scripts/phase-04-v2-final-deployed-certification.mjs");
  assert.equal(manifest.scripts["certify:phase-04:neon-api"], "node scripts/phase-04-neon-api-certification.mjs");
  assert.equal(manifest.scripts["certify:phase-04:pos-v2-core"], "node scripts/phase-04-pos-v2-core-deployed-check.mjs");
  for (const path of harnesses) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    assert.doesNotMatch(source, /@supabase\/|NEXT_PUBLIC_SUPABASE_|supabaseUrl|publishableKey/, path);
    assert.match(source, /createNeonCertificationAuth/, path);
    assert.match(source, /auth\s*\.\s*signInWithPassword/, path);
  }
});

test("Phase 04 auth configuration refuses unsafe endpoints and origins before requests", async () => {
  const { createNeonCertificationAuth } = await import("./lib/neon-certification-auth.mjs");
  const valid = { NEON_AUTH_BASE_URL: "https://ep-fixture.neonauth.neon.tech/testdb/auth", TINDIO_AUTH_ORIGIN: "https://localhost:3100" };
  assert.doesNotThrow(() => createNeonCertificationAuth(valid));
  for (const patch of [
    { NEON_AUTH_BASE_URL: undefined },
    { NEON_AUTH_BASE_URL: "https://credential:private-value@attacker.invalid/auth" },
    { NEON_AUTH_BASE_URL: "http://ep-fixture.neonauth.neon.tech/testdb/auth" },
    { NEON_AUTH_BASE_URL: valid.NEON_AUTH_BASE_URL + "?token=private-value" },
    { TINDIO_AUTH_ORIGIN: undefined },
    { TINDIO_AUTH_ORIGIN: "http://remote.example" },
    { TINDIO_AUTH_ORIGIN: "https://localhost:3100/path" },
  ]) {
    assert.throws(() => createNeonCertificationAuth({ ...valid, ...patch }), error => error.message.startsWith("BLOCKED:") && !error.message.includes("private-value"));
  }
});

test("Phase 04 uses the real Neon SDK with an origin and private cookie jar", async () => {
  const { createNeonCertificationAuth } = await import("./lib/neon-certification-auth.mjs");
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input), headers = new Headers(init?.headers);
    calls.push({ path: url.pathname, origin: headers.get("origin"), cookie: headers.get("cookie") });
    if (url.pathname.endsWith("/sign-in/email")) return Response.json({ user: { id: "fixture-user", email: "fixture@tindio.local", emailVerified: true }, token: "fixture-cookie" }, { headers: { "set-cookie": "neon-auth.session_token=fixture-cookie; HttpOnly; Secure; Path=/" } });
    if (url.pathname.endsWith("/get-session")) return Response.json({ session: { id: "fixture-session", expiresAt: "2033-05-18T03:33:20.000Z" }, user: { id: "fixture-user", email: "fixture@tindio.local", emailVerified: true } }, { headers: { "set-auth-jwt": "header.payload.signature" } });
    if (url.pathname.endsWith("/token")) return Response.json({ token: "header.payload.signature" });
    if (url.pathname.endsWith("/sign-out")) return Response.json({ success: true }, { headers: { "set-cookie": "neon-auth.session_token=; Max-Age=0; Path=/" } });
    throw new Error("Unexpected SDK endpoint");
  };
  try {
    const auth = createNeonCertificationAuth({ NEON_AUTH_BASE_URL: "https://ep-flow.neonauth.neon.tech/testdb/auth", TINDIO_AUTH_ORIGIN: "http://127.0.0.1:3100" });
    const result = await auth.signInWithPassword({ email: "fixture@tindio.local", password: "synthetic-only" });
    assert.equal(result.error, null);
    assert.equal(result.data.session?.access_token, "header.payload.signature");
    assert.ok(calls.some(call => call.path.endsWith("/get-session") && call.cookie?.includes("fixture-cookie")));
    assert.ok(calls.every(call => call.origin === "http://127.0.0.1:3100"));
    assert.equal((await auth.signOut()).error, null);
    const other = createNeonCertificationAuth({ NEON_AUTH_BASE_URL: "https://ep-other.neonauth.neon.tech/testdb/auth", TINDIO_AUTH_ORIGIN: "http://127.0.0.1:3100" });
    await other.signInWithPassword({ email: "other@tindio.local", password: "synthetic-only" });
    assert.equal(calls.filter(call => call.path.endsWith("/sign-in/email")).at(-1).cookie, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
