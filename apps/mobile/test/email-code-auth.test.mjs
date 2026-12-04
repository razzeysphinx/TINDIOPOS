import assert from "node:assert/strict";
import test from "node:test";
import { createNeonMobileAuth, NEON_MOBILE_AUTH_COOKIE_KEY } from "../src/features/session/neon-mobile-auth.ts";
import { authEmailCodeRequestSchema, authEmailCodeVerifySchema, emailCodeSignInEnabled } from "@tindio/contracts/auth-email-code";

function fixture({ mismatch = false, sessionMissing = false } = {}) {
  const values = new Map(), calls = [], events = [];
  const adapter = createNeonMobileAuth({ baseUrl: "https://code-proof.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth",
    origin: "http://localhost:3108", storage: {
      async getItem(key) { return values.get(key) ?? null; },
      async setItem(key, value) { values.set(key, value); },
      async removeItem(key) { values.delete(key); },
    }, fetch: async (url, options) => {
      const path = new URL(url).pathname, body = options.body ? JSON.parse(options.body) : null;
      calls.push({ path, body });
      if (path.endsWith("/send-verification-otp")) return Response.json({ success: true });
      if (path.endsWith("/sign-in/email-otp")) return Response.json({ success: true }, {
        headers: { "set-cookie": "neon-auth.session_token=test-only; HttpOnly; Secure; Path=/" } });
      if (path.endsWith("/get-session")) return Response.json(sessionMissing || !new Headers(options.headers).get("cookie") ? null : {
        session: { expiresAt: "2099-01-01T00:00:00.000Z" },
        user: { id: "test-user", email: mismatch ? "other@auth-proof.tindio.invalid" : "code@auth-proof.tindio.invalid", name: "Test" },
      });
      if (path.endsWith("/token")) return Response.json({ token: "header.payload.signature" });
      if (path.endsWith("/sign-out")) return Response.json({ success: true }, { headers: {
        "set-cookie": "neon-auth.session_token=; Max-Age=0; Path=/" } });
      return Response.json({}, { status: 404 });
    } });
  adapter.onAuthStateChange(event => events.push(event));
  return { adapter, values, calls, events };
}

test("email-code schema normalizes email, requires six digits and is disabled by default", () => {
  assert.equal(authEmailCodeRequestSchema.parse({ email: " Code@Example.com " }).email, "code@example.com");
  for (const otp of ["12345", "1234567", "abcdef", ""]) assert.equal(authEmailCodeVerifySchema.safeParse({ email: "code@example.com", otp }).success, false);
  assert.equal(emailCodeSignInEnabled("neon", undefined), false);
  assert.equal(emailCodeSignInEnabled("supabase", "true"), false);
  assert.equal(emailCodeSignInEnabled("neon", "true"), true);
});

test("requesting a code sends sign-in purpose without signing up or creating an authenticated event", async () => {
  const h = fixture();
  assert.equal((await h.adapter.requestEmailCode(" Code@Auth-Proof.Tindio.Invalid ")).ok, true);
  const sent = h.calls.filter(call => call.path.endsWith("/send-verification-otp"));
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body, { email: "code@auth-proof.tindio.invalid", type: "sign-in" });
  assert.equal(h.events.includes("SIGNED_IN"), false);
  assert.equal(h.values.has(NEON_MOBILE_AUTH_COOKIE_KEY), false);
});

test("verified code restores a cookie-backed matching session and bearer token", async () => {
  const h = fixture();
  const result = await h.adapter.signInWithEmailCode({ email: "code@auth-proof.tindio.invalid", otp: "123456" });
  assert.equal(result.ok, true);
  assert.equal(result.value.identity.email, "code@auth-proof.tindio.invalid");
  assert.equal(h.events.filter(event => event === "SIGNED_IN").length, 1);
  assert.ok(h.values.get(NEON_MOBILE_AUTH_COOKIE_KEY));
  assert.equal(h.calls.some(call => call.path.includes("sign-up")), false);
});

test("missing or mismatched post-code session is signed out and cannot emit SIGNED_IN", async () => {
  for (const options of [{ mismatch: true }, { sessionMissing: true }]) {
    const h = fixture(options);
    assert.equal((await h.adapter.signInWithEmailCode({ email: "code@auth-proof.tindio.invalid", otp: "123456" })).ok, false);
    assert.equal(h.values.has(NEON_MOBILE_AUTH_COOKIE_KEY), false);
    assert.equal(h.events.includes("SIGNED_IN"), false);
    assert.equal(h.calls.some(call => call.path.endsWith("/sign-out")), true);
  }
});
