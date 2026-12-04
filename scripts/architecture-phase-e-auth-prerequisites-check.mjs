import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const matrix = JSON.parse(await read("docs/architecture/TINDIO_PHASE_E_AUTH_PROOF_MATRIX.json"));

test("E1 freezes exactly thirteen synthetic-only Auth proof flows", () => {
  assert.equal(matrix.phase, "E");
  assert.equal(matrix.syntheticOnly, true);
  assert.equal(matrix.flows.length, 13);
  assert.equal(matrix.requiredFlowCount, 13);
  assert.equal(new Set(matrix.flows.map((flow) => flow.id)).size, 13);
  assert.deepEqual([...new Set(matrix.flows.map((flow) => flow.surface))].sort(), ["Backend", "Data API", "Database", "Mobile", "Rollback", "Web"]);
  assert.ok(matrix.flows.every((flow) => ["NOT_RUN", "PASS", "FAIL", "BLOCKED"].includes(flow.status)));
});

test("E1 retains its original provider and branch findings after E2", async () => {
  const source = await read("docs/architecture/TINDIO_PHASE_E_NEON_AUTH_PREREQUISITES.md");
  for (const marker of ["E2 ISOLATED PROVISIONING COMPLETE", "divine-sound-41148108", "br-snowy-heart-b5nf6q3n", "aws-us-east-2", "Neon Auth is not configured for this branch", "CLI 4.14.3"]) assert.ok(source.includes(marker), `missing ${marker}`);
});

test("E1 current configuration selects managed Neon Auth and Data API", async () => {
  const neon = await read("neon.ts");
  assert.match(neon, /auth:\s*true/);
  assert.match(neon, /authProvider:\s*["']neon["']/);
  assert.doesNotMatch(neon, /NEXT_PUBLIC_SUPABASE_URL|authProvider:\s*["']external["']/);
});

test("E1 current Web, Mobile and Backend retain verified token and session boundaries", async () => {
  const sources = await Promise.all([
    read("src/lib/database/server.ts"),
    read("src/lib/database/client.ts"),
    read("apps/mobile/src/lib/secure-storage.ts"),
    read("apps/mobile/src/features/session/session-provider.tsx"),
    read("apps/mobile/src/features/session/auth-provider.ts"),
    read("apps/backend/src/pos/bootstrap-runtime.ts"),
    read("apps/backend/src/pos/pos-read-runtime.ts"),
    read("apps/backend/src/auth/provider.ts"),
  ]);
  assert.match(sources[0], /getNeonReadOnlyToken/);
  assert.match(sources[0], /if \(!token\) throw/);
  assert.match(sources[1], /NeonPostgrestClient/);
  assert.match(sources[1], /Authorization = 'Bearer ' \+ accessToken/);
  assert.match(sources[2], /expo-secure-store/);
  assert.match(sources[3], /mobileAuth\.signInWithPassword/);
  assert.match(sources[3], /mobileAuth\.refreshSession/);
  assert.match(sources[4], /createNeonMobileAuth/);
  assert.match(sources[4], /storage: secureStorage/);
  assert.match(sources[5], /verifyClaims:\s*runtime\.verifyClaims/);
  assert.match(sources[6], /createBackendClaimsVerifier/);
  assert.match(sources[6], /fetchWithToken\(async \(\) => token, fetchImpl\)/);
  assert.match(sources[7], /jwtVerify\(token, keySet/);
});

test("E1 fails closed on branch, password, email, Mobile, and rollback decisions", async () => {
  const source = await read("docs/architecture/TINDIO_PHASE_E_NEON_AUTH_PREREQUISITES.md");
  for (const decision of ["Disposable branch approval", "Password continuity policy", "Synthetic identity and email policy", "Mobile proof path", "Rollback authority"]) assert.ok(source.includes(decision), `missing ${decision}`);
  assert.match(source, /existing\s+Supabase password hashes cannot migrate/);
  assert.match(source, /Do not create the branch, enable Neon Auth/);
});

test("E1 remains an executable historical gate without provider-cutover evidence", async () => {
  const packageJson = JSON.parse(await read("package.json"));
  assert.match(packageJson.scripts["test:architecture-phase-e-auth-prerequisites"], /architecture-phase-e-auth-prerequisites-check\.mjs/);
  assert.match(await read("docs/architecture/TINDIO_MIGRATION_SEQUENCE.md"), /Completed Slice E1: Neon Auth prerequisite assessment/);
  assert.match(await read("docs/architecture/TINDIO_ARCHITECTURE_CERTIFICATION.md"), /The E1 prerequisite assessment used only repository inspection/);
});
