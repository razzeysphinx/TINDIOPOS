import assert from "node:assert/strict";
import test from "node:test";

import { createOwnedCustomerDisplayDependencies } from "../dist/src/pos/customer-display-runtime.js";

test("Neon customer-display verification rejects a legacy token without consulting Supabase", async () => {
  const observed = [];
  const runtime = createOwnedCustomerDisplayDependencies({
    environment: {
      TINDIO_AUTH_PROVIDER: "neon",
      TINDIO_AUTH_CUTOVER_MODE: "enabled",
      NEON_AUTH_BASE_URL: "https://ep-fixture.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth",
      NEON_AUTH_JWKS_URL: "https://ep-fixture.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json",
      NEON_AUTH_BASE_URL: "https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth",
      NEON_AUTH_JWKS_URL: "https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json",
      NEON_DATA_API_URL: "https://data.example.test/rest/v1",
    },
    fetchImpl: async (input, init) => { const request = new Request(input, init);
      observed.push(request);
      return Response.json({ id: "legacy-user", aud: "authenticated" });
    },
  });
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: "legacy-user", role: "authenticated", exp: 4_000_000_000 })}.c2lnbmF0dXJl`;
  const result = await runtime.verifyClaims(token);
  assert.equal(result.data, null);
  assert.ok(result.error);
  assert.equal(observed.length, 0);
});

test("customer-display runtime sends both RPC calls only to Neon", async () => {
  const observed = [];
  const runtime = createOwnedCustomerDisplayDependencies({
    environment: {
      NEON_AUTH_BASE_URL: "https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth",
      NEON_AUTH_JWKS_URL: "https://ep-synthetic.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json",
      NEON_DATA_API_URL: "https://data.example.test/rest/v1",
    },
    fetchImpl: async (input, init) => { const request = new Request(input, init);
      observed.push(request);
      return Response.json({ ok: true });
    },
  });

  const token = "header.payload.signature";
  await runtime.loadCore(token, "organization");
  await runtime.updateDisplay(token, "organization", {
    sessionId: "session",
    state: {
      status: "idle",
      items: [],
      subtotalMinor: 0,
      discountMinor: 0,
      taxMinor: 0,
      totalMinor: 0,
      payments: [],
      customer: null,
      saleId: null,
      receiptNumber: null,
      changeMinor: 0,
      updatedAt: "2026-10-20T10:00:00.000Z",
    },
  });

  assert.equal(observed.length, 2);
  for (const request of observed) {
    assert.equal(new URL(request.url).origin, "https://data.example.test");
    assert.equal(request.headers.get("apikey"), null);
    assert.equal(request.headers.get("authorization"), `Bearer ${token}`);
  }
  assert.equal(
    observed[0].url,
    "https://data.example.test/rest/v1/rpc/get_pos_bootstrap_core_v2",
  );
  assert.equal(
    observed[1].url,
    "https://data.example.test/rest/v1/rpc/set_customer_display_state",
  );
  assert.deepEqual(JSON.parse(await observed[1].text()), {
    target_organization_id: "organization",
    target_session_id: "session",
    target_state: {
      status: "idle",
      items: [],
      subtotalMinor: 0,
      discountMinor: 0,
      taxMinor: 0,
      totalMinor: 0,
      payments: [],
      customer: null,
      saleId: null,
      receiptNumber: null,
      changeMinor: 0,
      updatedAt: "2026-10-20T10:00:00.000Z",
    },
  });
});
