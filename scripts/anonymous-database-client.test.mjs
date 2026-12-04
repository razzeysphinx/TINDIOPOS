import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const moduleUrl = source => `data:text/javascript,${encodeURIComponent(source)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const stubs = {
      "server-only": "",
      "@/lib/database/env": "export const getDatabaseEnvironment = () => ({ TINDIO_DATABASE_PROVIDER: 'neon', NEON_DATA_API_URL: 'https://ep-fixture.neon.test/rest/v1' });",
    };
    if (Object.hasOwn(stubs, specifier)) return { shortCircuit: true, url: moduleUrl(stubs[specifier]) };
    return nextResolve(specifier, context);
  },
});
const { createPosV2DatabaseClient } = await import("../src/lib/database/client.ts");
hooks.deregister();

test("public token-scoped RPCs reach Neon without an account session or legacy credentials", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const requests = [];
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    requests.push(request);
    return new Response(JSON.stringify({ valid: true }), { headers: { "content-type": "application/json" } });
  };
  const client = createPosV2DatabaseClient(null);
  const result = await client.rpc("get_customer_display_bootstrap", { target_access_token_hash: "fixture-hash" });
  assert.equal(result.error, null);
  assert.deepEqual(result.data, { valid: true });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://ep-fixture.neon.test/rest/v1/rpc/get_customer_display_bootstrap");
  assert.equal(requests[0].headers.has("authorization"), false);
  assert.equal(requests[0].headers.has("apikey"), false);
  assert.equal(requests[0].headers.has("cookie"), false);
  assert.deepEqual(await requests[0].json(), { target_access_token_hash: "fixture-hash" });
});
