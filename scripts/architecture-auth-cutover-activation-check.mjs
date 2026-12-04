import assert from "node:assert/strict";
import test from "node:test";

import { isManagedNeonAuthUrl, resolveWebAuthProvider } from "../src/lib/auth/provider.ts";
import { createBackendAuthTokenVerifier, resolveBackendAuthProvider } from "../apps/backend/src/auth/provider.ts";
import {
  createNeonMobileAuth,
  neonMobileAuthEnabled,
} from "../apps/mobile/src/features/session/neon-mobile-auth.ts";

const baseUrl =
  "https://cutover.neonauth.c-7.us-east-2.aws.neon.tech/tindio/auth";
const jwksUrl = `${baseUrl}/.well-known/jwks.json`;
const webCutover = {
  mode: "off",
  cutoverMode: "enabled",
  nodeEnvironment: "production",
  deploymentEnvironment: "production",
  neonAuthBaseUrl: baseUrl,
};
const backendCutover = {
  TINDIO_AUTH_PROVIDER: "neon",
  TINDIO_AUTH_CUTOVER_MODE: "enabled",
  NODE_ENV: "production",
  NEON_AUTH_BASE_URL: baseUrl,
  NEON_AUTH_JWKS_URL: jwksUrl,
};

test("Neon-only activation rejects legacy and unknown providers", () => {
  assert.equal(resolveWebAuthProvider(undefined), "neon");
  assert.equal(resolveBackendAuthProvider(undefined), "neon");
  for (const provider of ["supabase", "unexpected"]) {
    assert.throws(() => resolveWebAuthProvider(provider));
    assert.throws(() => resolveBackendAuthProvider(provider));
  }
});

test("production endpoint validators require managed Neon URLs", () => {
  assert.equal(resolveWebAuthProvider("neon", webCutover), "neon");
  assert.equal(resolveBackendAuthProvider("neon", backendCutover), "neon");
  assert.equal(isManagedNeonAuthUrl(baseUrl), true);
  assert.equal(isManagedNeonAuthUrl("https://attacker.invalid/auth"), false);
  assert.doesNotThrow(() => createBackendAuthTokenVerifier({ environment: backendCutover }));
  assert.throws(() => createBackendAuthTokenVerifier({ environment: {
    ...backendCutover,
    NEON_AUTH_JWKS_URL: "https://attacker.invalid/jwks.json",
  } }));
});

test("production Mobile requires an explicit gate, managed endpoint, and HTTPS origin", () => {
  const configuration = {
    provider: "neon",
    proofMode: "off",
    cutoverMode: "enabled",
    baseUrl,
    origin: "https://mobile.tindio.example",
    productionBuild: true,
  };
  assert.equal(neonMobileAuthEnabled(configuration), true);
  assert.equal(neonMobileAuthEnabled({
    ...configuration,
    cutoverMode: "disabled",
  }), false);
  assert.equal(neonMobileAuthEnabled({
    ...configuration,
    origin: "http://mobile.tindio.example",
  }), false);
  assert.equal(neonMobileAuthEnabled({
    ...configuration,
    baseUrl: "https://attacker.invalid/auth",
  }), false);

  assert.doesNotThrow(() => createNeonMobileAuth({
    baseUrl,
    origin: configuration.origin,
    storage: {
      async getItem() { return null; },
      async setItem() {},
      async removeItem() {},
    },
  }));
});
