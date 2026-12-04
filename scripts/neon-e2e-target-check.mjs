import assert from "node:assert/strict";
import test from "node:test";
import { neonE2eTarget, verifyNeonE2eTarget, neonE2eEnvironment } from "./lib/neon-e2e-target.mjs";

const environment = {
  TINDIO_E2E_NEON_PROJECT_ID: "divine-sound-41148108",
  TINDIO_E2E_NEON_BRANCH_ID: "br-lucky-sunset-b553a678",
  TINDIO_E2E_NEON_AUTH_URL: "https://ep-test.neonauth.us-east-2.aws.neon.tech/tindio_r6_recovery/auth",
  TINDIO_E2E_NEON_DATA_API_URL: "https://ep-test.apirest.us-east-2.aws.neon.tech/tindio_r6_recovery/rest/v1",
  TINDIO_E2E_NEON_DATABASE_NAME: "tindio_r6_recovery", TINDIO_E2E_NEON_ROLE_NAME: "test_role", NEON_API_KEY: "fixture-only-key",
};
const target = neonE2eTarget(environment);
const responses = {
  "": { branch: { id: target.branchId, project_id: target.projectId, name: "main", default: true, protected: false, parent_id: null } },
  "/auth": { base_url: target.authUrl, db_name: target.databaseName },
  "/data-api/tindio_r6_recovery": { url: target.dataApiUrl },
  "/auth/email_and_password": { enabled: true, disable_sign_up: false, email_verification_method: "otp" },
};
const preflight = (overrides = {}) => {
  const calls = [];
  return { calls, fetch: async (url, init) => {
    const prefix = `https://console.neon.tech/api/v2/projects/${target.projectId}/branches/${target.branchId}`;
    assert.ok(url.startsWith(prefix));
    assert.equal(init.redirect, "error");
    calls.push(url);
    return { ok: true, json: async () => ({ ...responses[url.slice(prefix.length)], ...overrides[url.slice(prefix.length)] }) };
  } };
};

test("shared-main browser preflight binds Auth and Data API to the selected root branch", async () => {
  const mock = preflight();
  await verifyNeonE2eTarget(target, mock.fetch);
  assert.equal(mock.calls.length, 4);
});

test("retired application, retained and recovery branches are rejected before network access", () => {
  for (const branch of ["br-snowy-heart-b5nf6q3n", "br-patient-sea-b5kr2cvr", "br-soft-pine-b5ut598c", "br-solitary-wind-b5dqy02i", "br-bold-block-b5m7yff2"]) {
    assert.throws(() => neonE2eTarget({ ...environment, TINDIO_E2E_NEON_BRANCH_ID: branch }), /BLOCKED/);
  }
  assert.throws(() => neonE2eTarget({ ...environment, TINDIO_E2E_NEON_AUTH_URL: "https://user:do-not-echo@example.com" }), (error) => !error.message.includes("do-not-echo"));
});

test("non-default/protected branches, mismatched endpoints and disabled signup block fixtures", async () => {
  for (const override of [
    { "": { branch: { ...responses[""].branch, default: false } } },
    { "": { branch: { ...responses[""].branch, protected: true } } },
    { "/auth": { base_url: "https://other.example/auth" } },
    { "/data-api/tindio_r6_recovery": { url: "https://other.example/rest/v1" } },
    { "/auth/email_and_password": { disable_sign_up: true } },
  ]) await assert.rejects(verifyNeonE2eTarget(target, preflight(override).fetch), /BLOCKED/);
});

test("browser environment overrides inherited production targets without mutating them", () => {
  const inherited = { ...environment, NEON_AUTH_BASE_URL: "production", NEON_AUTH_JWKS_URL: "production", NEON_DATA_API_URL: "production", DATABASE_URL: "production", NEON_ACCOUNT_DATABASE_URL: "server-only-native-credential", TINDIO_STATION_BACKEND_URL: "production", TINDIO_TSO_5_WEB_ENABLED: "true" };
  const scoped = neonE2eEnvironment(inherited, target, "x".repeat(64), "fixture-run");
  assert.equal(scoped.NEON_AUTH_BASE_URL, target.authUrl);
  assert.equal(scoped.NEON_AUTH_JWKS_URL, `${target.authUrl}/.well-known/jwks.json`);
  assert.equal(scoped.NEON_DATA_API_URL, target.dataApiUrl);
  assert.equal(scoped.DATABASE_URL, "");
  assert.equal(scoped.NEON_ACCOUNT_DATABASE_URL, "");
  assert.equal(scoped.TINDIO_STATION_BACKEND_URL, "");
  assert.equal(scoped.TINDIO_TSO_5_WEB_ENABLED, "false");
  assert.equal(scoped.TINDIO_AUTH_ORIGIN, "https://127.0.0.1:3100");
  assert.equal(inherited.NEON_AUTH_BASE_URL, "production");
});
