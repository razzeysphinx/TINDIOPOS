import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const moduleUrl = source => `data:text/javascript,${encodeURIComponent(source)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const stubs = {
      "server-only": "",
      "next/headers": "export const cookies = async () => ({ getAll: () => [] });",
      "@/lib/auth/neon-read-only-token": "export const getNeonReadOnlyToken = async () => globalThis.providerBoundary.token;",
      "@/lib/database/env": "export const getDatabaseEnvironment = () => ({ TINDIO_DATABASE_PROVIDER: 'neon' });",
      "@/lib/public-env": "export const getPublicEnvironment = () => { if (globalThis.providerBoundary.missingLegacyEnvironment) throw new Error('Legacy configuration unavailable'); return {}; };",
      "@/lib/database/client": "export const createPosV2DatabaseClient = (token, options) => ({ provider: 'neon', token, options });",
    };
    if (Object.hasOwn(stubs, specifier)) return { shortCircuit: true, url: moduleUrl(stubs[specifier]) };
    if (specifier === "@/lib/auth/provider") return { shortCircuit: true, url: new URL("../src/lib/auth/provider.ts", import.meta.url).href };
    return nextResolve(specifier, context);
  },
});
const { createClient } = await import("../src/lib/database/server.ts");
hooks.deregister();

const names = ["TINDIO_AUTH_PROVIDER", "TINDIO_AUTH_CUTOVER_MODE", "NEON_AUTH_BASE_URL"];
test("server database clients stay within the configured authentication provider", async t => {
  const previous = names.map(name => process.env[name]);
  t.after(() => {
    names.forEach((name, index) => {
      if (previous[index] === undefined) delete process.env[name];
      else process.env[name] = previous[index];
    });
    delete globalThis.providerBoundary;
  });
  process.env.TINDIO_AUTH_PROVIDER = "neon";
  process.env.TINDIO_AUTH_CUTOVER_MODE = "enabled";
  process.env.NEON_AUTH_BASE_URL = "https://ep-fixture.neonauth.us-east-2.aws.neon.tech/auth";

  await t.test("an absent Neon token cannot activate a legacy cookie session", async () => {
    globalThis.providerBoundary = { token: null, legacyClients: 0 };
    await assert.rejects(createClient(), /Neon.*session/i);
    assert.equal(globalThis.providerBoundary.legacyClients, 0);
  });
  await t.test("a valid Neon session reaches its token client before legacy configuration", async () => {
    globalThis.providerBoundary = { token: "verified.fixture.jwt", legacyClients: 0, missingLegacyEnvironment: true };
    const options = { headers: { "x-request-id": "fixture-request" } };
    assert.deepEqual(await createClient(options), { provider: "neon", token: "verified.fixture.jwt", options });
    assert.equal(globalThis.providerBoundary.legacyClients, 0);
  });
  await t.test("a retired provider value cannot bypass the Neon session requirement", async () => {
    process.env.TINDIO_AUTH_PROVIDER = "supabase";
    globalThis.providerBoundary = { token: null, legacyClients: 0 };
    await assert.rejects(createClient(), /Neon.*session/i);
    assert.equal(globalThis.providerBoundary.legacyClients, 0);
  });
});
