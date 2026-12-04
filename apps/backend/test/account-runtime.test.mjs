import assert from "node:assert/strict";
import test from "node:test";
import { getNativeAccountRuntime, nativeAccountConfiguration } from "../dist/src/database/account-runtime.js";

const host = "ep-autumn-grass-b5cnwmz5";
const environment = {
  NEON_ACCOUNT_DATABASE_URL: `postgresql://tindio_account_api:test-password@${host}.c-7.us-east-2.aws.neon.tech/tindio_r6_recovery?sslmode=verify-full`,
  NEON_AUTH_BASE_URL: `https://${host}.neonauth.c-7.us-east-2.aws.neon.tech/tindio_r6_recovery/auth`,
  NEON_DATA_API_URL: `https://${host}.apirest.c-7.us-east-2.aws.neon.tech/tindio_r6_recovery/rest/v1`,
};
test("native account configuration accepts only the approved restricted main connection", () => {
  assert.equal(nativeAccountConfiguration(environment).connectionString, environment.NEON_ACCOUNT_DATABASE_URL);
  for (const connection of [
    environment.NEON_ACCOUNT_DATABASE_URL.replace("tindio_account_api", "tindio_r6_recovery_owner"),
    environment.NEON_ACCOUNT_DATABASE_URL.replace(host + ".", host + "-pooler."),
    environment.NEON_ACCOUNT_DATABASE_URL.replace("verify-full", "require"),
    environment.NEON_ACCOUNT_DATABASE_URL.replace("/tindio_r6_recovery?", "/other?"),
    "",
  ]) assert.throws(() => nativeAccountConfiguration({ ...environment, NEON_ACCOUNT_DATABASE_URL: connection }), /^Error: The shared main account database configuration is unavailable\.$/);
});
test("native account configuration rejects mismatched or credential-bearing API endpoints", () => {
  for (const key of ["NEON_AUTH_BASE_URL", "NEON_DATA_API_URL"]) {
    for (const url of [environment[key].replace(host, "other"), environment[key] + "?token=secret", environment[key].replace("https://", "https://user:secret@")]) {
      assert.throws(() => nativeAccountConfiguration({ ...environment, [key]: url }), error => !error.message.includes("secret") && error.message.includes("configuration is unavailable"));
    }
  }
});

test("separate server module instances share the same native account runtime", async () => {
  const other = await import("../dist/src/database/account-runtime.js?other-server-bundle");
  const env = { ...environment, TINDIO_AUTH_PROVIDER: "neon", NEON_AUTH_JWKS_URL: environment.NEON_AUTH_BASE_URL + "/.well-known/jwks.json" };
  assert.equal(getNativeAccountRuntime(env), other.getNativeAccountRuntime(env));
});
