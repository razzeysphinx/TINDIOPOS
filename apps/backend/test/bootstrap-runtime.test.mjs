import assert from "node:assert/strict";
import test from "node:test";

import { createOwnedBootstrapDependencies } from "../dist/src/pos/bootstrap-runtime.js";

test("owned runtime fails closed when required provider configuration is absent", () => {
  for (const environment of [
    {},
    {
      NEON_AUTH_BASE_URL: "file:///auth",
      NEON_AUTH_JWKS_URL: "https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json",
      NEON_DATA_API_URL: "https://data.example.test/rest/v1",
    },
    {
      NEON_AUTH_BASE_URL: "https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth",
      NEON_AUTH_JWKS_URL: "https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json",
      NEON_DATA_API_URL: "https://user:password@data.example.test/rest/v1",
    },
  ]) {
    assert.throws(() => createOwnedBootstrapDependencies({
      environment,
      createRequestId: () => "id",
    }));
  }
});

test("owned runtime sends only bearer-authorized RPC traffic to Neon", async () => {
  let observedRequest;
  const runtime = createOwnedBootstrapDependencies({
    environment: {
      NEON_AUTH_BASE_URL: "https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth",
      NEON_AUTH_JWKS_URL: "https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json",
      NEON_DATA_API_URL: "https://data.example.test/rest/v1",
    },
    createRequestId: () => "id",
    fetchImpl: async (input, init) => { const request = new Request(input, init);
      observedRequest = request;
      return Response.json({
        ok: true,
        permissions: ["pos.access", "sales.create"],
      });
    },
  });

  const result = await runtime.loadCore(
    "header.payload.signature",
    "11111111-1111-4111-8111-111111111111",
  );

  assert.equal(
    observedRequest.url,
    "https://data.example.test/rest/v1/rpc/get_pos_bootstrap_core_v2",
  );
  assert.equal(observedRequest.method, "POST");
  assert.equal(observedRequest.headers.get("apikey"), null);
  assert.equal(
    observedRequest.headers.get("authorization"),
    "Bearer header.payload.signature",
  );
  assert.deepEqual(JSON.parse(await observedRequest.text()), {
    target_organization_id: "11111111-1111-4111-8111-111111111111",
  });
  assert.equal(result.error, null);
  assert.equal(result.data.ok, true);
});
