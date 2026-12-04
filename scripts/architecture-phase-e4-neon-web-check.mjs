import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";

import { isManagedNeonAuthUrl, resolveWebAuthProvider } from "../src/lib/auth/provider.ts";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("E4 selects only Neon and validates managed endpoint syntax", () => {
  assert.equal(resolveWebAuthProvider(undefined), "neon");
  assert.equal(resolveWebAuthProvider("neon"), "neon");
  assert.throws(() => resolveWebAuthProvider("supabase"));
  assert.equal(isManagedNeonAuthUrl("https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth"), true);
  for (const rejected of [undefined, "https://attacker.invalid/auth", "http://fixture.neonauth.neon.tech/auth", "https://fixture.neonauth.neon.tech/auth?token=fixture"]) {
    assert.equal(isManagedNeonAuthUrl(rejected), false);
  }
});

test("E4 Web proof configuration validates its endpoint before exposing it to callers", async () => {
  const hook = registerHooks({ resolve(specifier, context, next) {
    if (context.parentURL?.endsWith("/neon-web-proof.ts")) {
      if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript,export{}" };
      if (specifier === "@neondatabase/auth/next/server") return { shortCircuit: true, url: "data:text/javascript,export function createNeonAuth(){throw Error('SDK must not run in configuration test')}" };
      if (specifier === "@/lib/auth/provider") return { shortCircuit: true, url: new URL("../src/lib/auth/provider.ts", import.meta.url).href };
    }
    return next(specifier, context);
  } });
  try {
    const { getNeonWebProofConfiguration, NeonWebProofConfigurationError } = await import("../src/lib/auth/neon-web-proof.ts");
    const environment = { TINDIO_AUTH_PROVIDER: "neon", NEON_AUTH_COOKIE_SECRET: "synthetic-configuration-secret-32-characters", NEON_AUTH_BASE_URL: "https://fixture.neonauth.neon.tech/neondb/auth" };
    assert.equal(getNeonWebProofConfiguration(environment).baseUrl, environment.NEON_AUTH_BASE_URL);
    for (const baseUrl of ["https://attacker.invalid/auth", "http://fixture.neonauth.neon.tech/auth", "https://fixture.neonauth.neon.tech/auth?token=fixture"]) {
      assert.throws(() => getNeonWebProofConfiguration({ ...environment, NEON_AUTH_BASE_URL: baseUrl }), NeonWebProofConfigurationError);
    }
  } finally {
    hook.deregister();
  }
});

test("E4 adapter and proof route enforce synthetic-only isolation", async () => {
  const [adapter, actions, page, surface, sessionRoute, harness] = await Promise.all([
    read("src/lib/auth/neon-web-proof.ts"),
    read("src/features/auth/neon-proof-actions.ts"),
    read("src/app/(auth)/auth-proof/page.tsx"),
    read("src/features/auth/neon-proof-surface.tsx"),
    read("src/app/api/auth-proof/session/route.ts"),
    read("scripts/phase-e4-neon-web-proof.mjs"),
  ]);

  assert.match(adapter, /createNeonAuth/);
  assert.match(adapter, /NEON_AUTH_COOKIE_SECRET/);
  assert.match(adapter, /auth-proof\.tindio\.invalid/);
  assert.match(actions, /isSyntheticNeonProofEmail/);
  assert.match(page, /getNeonWebProofConfiguration/);
  assert.match(surface, /Local synthetic proof only/);
  assert.match(sessionRoute, /Cache-Control.*no-store/);
  assert.doesNotMatch(sessionRoute, /accessToken|access_token|session\.token/);
  assert.match(harness, /revoked cookie replay must not restore the session/);
  assert.doesNotMatch([adapter, actions, page, surface, sessionRoute, harness].join("\n"), /billowing-night|br-spring-shape|ep-round-sound/);
});

test("E4 pins the official SDK without changing deployment configuration", async () => {
  const [packageJson, gitignore, matrixSource, evidenceSource] = await Promise.all([
    read("package.json"),
    read(".gitignore"),
    read("docs/architecture/TINDIO_PHASE_E_AUTH_PROOF_MATRIX.json"),
    read("docs/architecture/TINDIO_PHASE_E4_NEON_WEB_PROOF.json"),
  ]);
  const parsed = JSON.parse(packageJson);
  const matrix = JSON.parse(matrixSource);
  const evidence = JSON.parse(evidenceSource);
  assert.equal(parsed.dependencies["@neondatabase/auth"], "0.6.0-beta");
  assert.equal(parsed.scripts["test:architecture-phase-e4-neon-web"], "node --test scripts/architecture-phase-e4-neon-web-check.mjs");
  assert.equal(parsed.scripts["certify:phase-e4:neon-web"], "node scripts/phase-e4-neon-web-proof.mjs");
  assert.match(gitignore, /\.env\*/);
  for (const id of ["E-AUTH-01", "E-AUTH-03", "E-AUTH-06"]) {
    assert.equal(matrix.flows.find((flow) => flow.id === id)?.status, "PASS");
  }
  assert.deepEqual(evidence.promotedFlows, ["E-AUTH-01", "E-AUTH-03", "E-AUTH-06"]);
  assert.equal(evidence.environment.supabaseRemainsDefault, true);
  assert.equal(evidence.environment.deployedConfigurationChanged, false);
});
