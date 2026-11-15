import assert from "node:assert/strict";
import { test } from "node:test";

import { issueOperatorGrant } from "../dist/src/pos/station-grant.js";
import { handleOwnedStationCheckoutOutcome } from
  "../dist/src/pos/station-checkout-outcome-owned.js";
import { createStationCheckoutOutcomeDependencies } from
  "../dist/src/pos/station-discovery-runtime.js";

const ids = {
  organization: "11111111-1111-4111-8111-111111111111",
  store: "22222222-2222-4222-8222-222222222222",
  register: "33333333-3333-4333-8333-333333333333",
  device: "44444444-4444-4444-8444-444444444444",
  session: "55555555-5555-4555-8555-555555555555",
  original: "66666666-6666-4666-8666-666666666666",
  employee: "77777777-7777-4777-8777-777777777777",
  policy: "88888888-8888-4888-8888-888888888888",
  key: "99999999-9999-4999-8999-999999999999",
  sale: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  receipt: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  method: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};
const key = "ab".repeat(32);
const nowMs = Math.floor(Date.now() / 1000) * 1000;
const device = { deviceId: ids.device, secret: "cd".repeat(32), appVersion: "1.0.0" };
const grant = { sessionId: ids.session, organizationId: ids.organization,
  storeId: ids.store, registerId: ids.register, deviceId: ids.device,
  kind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee,
  policyId: ids.policy, policyVersion: 2, permissionVersion: 3,
  expiresAtMs: nowMs + 60_000, onlineOnly: true };
const state = {
  ok: true,
  station: { organizationId: ids.organization, storeId: ids.store,
    registerId: ids.register, deviceId: ids.device, active: true },
  session: { sessionId: ids.session, organizationId: ids.organization,
    storeId: ids.store, registerId: ids.register, deviceId: ids.device,
    kind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee, policyId: ids.policy,
    policyVersion: 2, permissionVersion: 3,
    expiresAt: new Date(nowMs + 8 * 60 * 60_000).toISOString(),
    lastSeenAt: new Date(nowMs).toISOString(), lockedAt: null, revokedAt: null,
    verificationMethod: "ONLINE_PIN", employeeActive: true,
    employeeAssignedToStore: true,
    permissions: ["pos.access", "sales.create", "payments.accept"],
    displayName: "Alice" },
  policy: { id: ids.policy, organizationId: ids.organization, storeId: ids.store,
    mode: "INDIVIDUAL_OPERATOR_PIN", version: 2, permissionVersion: 3,
    autoLockSeconds: 300 },
};
const scope = { ok: true, organizationId: ids.organization,
  storeId: ids.store, registerId: ids.register, deviceId: ids.device,
  currentOperatorSessionId: ids.session, idempotencyKey: ids.key };
const completed = { ...scope, status: "COMPLETED",
  originalOperatorSessionId: ids.original,
  operatorKind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee,
  saleId: ids.sale, receiptId: ids.receipt, receiptNumber: 25,
  totalMinor: 200, paymentMethodId: ids.method,
  tenderedMinor: 250, changeMinor: 50 };
const request = (signed, extra = {}) => new Request(
  "https://backend.test/api/pos/v2/station/checkout/cash/outcome", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ protocolVersion: 1, organizationId: ids.organization,
      device, grant: signed, idempotencyKey: ids.key, ...extra }),
  });
const deps = (rpc, loadOutcome) => ({ createRequestId: () => "request-id",
  signingKeyHex: key, nowMs: () => nowMs, rpc, loadOutcome });

test("outcome lookup recovers a sale from an older locked session", async () => {
  const signed = await issueOperatorGrant(grant, key, nowMs);
  let seen;
  const response = await handleOwnedStationCheckoutOutcome(request(signed),
    deps(async () => state, async (args) => { seen = args; return completed; }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).originalOperatorSessionId, ids.original);
  assert.equal(seen.target_session_id, ids.session);
  assert.equal(seen.target_idempotency_key, ids.key);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("unknown outcome stays unknown and missing permissions stop the read", async () => {
  const signed = await issueOperatorGrant(grant, key, nowMs);
  const unknown = await handleOwnedStationCheckoutOutcome(request(signed),
    deps(async () => state, async () => ({ ...scope, status: "UNKNOWN" })));
  assert.equal((await unknown.json()).status, "UNKNOWN");
  let reads = 0;
  const denied = await handleOwnedStationCheckoutOutcome(request(signed),
    deps(async () => ({ ...state, session: { ...state.session,
      permissions: ["pos.access"] } }),
    async () => { reads++; return completed; }));
  assert.equal(denied.status, 403);
  assert.equal(reads, 0);
});

test("outcome lookup rejects cross-station and malformed financial results", async () => {
  const signed = await issueOperatorGrant(grant, key, nowMs);
  for (const bad of [
    { ...completed, deviceId: ids.original },
    { ...completed, employeeId: ids.original },
    { ...completed, changeMinor: 51 },
    { ...completed, idempotencyKey: ids.original },
  ]) {
    const response = await handleOwnedStationCheckoutOutcome(request(signed),
      deps(async () => state, async () => bad));
    assert.equal(response.status, 503);
  }
});

test("outcome runtime parameterizes the station-only read", async () => {
  let seen;
  const runtime = createStationCheckoutOutcomeDependencies({
    connectionString:
      "postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    signingKeyHex: key, createRequestId: () => "request-id",
    pool: { query: async (sql, params) => {
      seen = { sql, params }; return { rows: [{ result: completed }] };
    } },
  });
  await runtime.loadOutcome({ target_secret: "sensitive", target_idempotency_key: ids.key });
  assert.match(seen.sql, /^select public\.get_pos_station_cash_checkout_outcome_v1\(/);
  assert.equal(seen.sql.includes("sensitive"), false);
  assert.equal(seen.params[2], "sensitive");
  assert.equal(seen.params[5], ids.key);
});
