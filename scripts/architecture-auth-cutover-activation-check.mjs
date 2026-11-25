import assert from "node:assert/strict";
import test from "node:test";

import { resolveWebAuthProvider } from "../src/lib/auth/provider.ts";
import { resolveBackendAuthProvider } from "../apps/backend/src/auth/provider.ts";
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

test("cutover activation preserves Supabase as the fail-closed default", () => {
  assert.equal(resolveWebAuthProvider(undefined), "supabase");
  assert.equal(resolveBackendAuthProvider(undefined), "supabase");
  assert.throws(() => resolveWebAuthProvider("neon", {
    ...webCutover,
    cutoverMode: "disabled",
  }));
  assert.throws(() => resolveBackendAuthProvider("neon", {
    ...backendCutover,
    TINDIO_AUTH_CUTOVER_MODE: "disabled",
  }));
});

test("production Web and Backend require the explicit gate and managed Neon URLs", () => {
  assert.equal(resolveWebAuthProvider("neon", webCutover), "neon");
  assert.equal(resolveBackendAuthProvider("neon", backendCutover), "neon");
  assert.throws(() => resolveWebAuthProvider("neon", {
    ...webCutover,
    neonAuthBaseUrl: "https://attacker.invalid/auth",
  }));
  assert.throws(() => resolveBackendAuthProvider("neon", {
    ...backendCutover,
    NEON_AUTH_JWKS_URL: "https://attacker.invalid/jwks.json",
  }));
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
