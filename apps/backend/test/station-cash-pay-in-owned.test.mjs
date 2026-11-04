import assert from "node:assert/strict";
import { test } from "node:test";

import { issueOperatorGrant } from "../dist/src/pos/station-grant.js";
import { handleOwnedStationCashPayIn } from "../dist/src/pos/station-cash-pay-in-owned.js";
import { createStationCashPayInDependencies } from "../dist/src/pos/station-discovery-runtime.js";
import { POST } from "../dist/api/pos/v2/station/shifts/pay-in.js";

const key = "ab".repeat(32);
const nowMs = Math.floor(Date.now() / 1000) * 1000;
const ids = {
  organization: "11111111-1111-4111-8111-111111111111",
  store: "22222222-2222-4222-8222-222222222222",
  register: "33333333-3333-4333-8333-333333333333",
  device: "44444444-4444-4444-8444-444444444444",
  session: "55555555-5555-4555-8555-555555555555",
  employee: "66666666-6666-4666-8666-666666666666",
  policy: "77777777-7777-4777-8777-777777777777",
  shift: "88888888-8888-4888-8888-888888888888",
  movement: "99999999-9999-4999-8999-999999999999",
  key: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
};
const grantState = {
  sessionId: ids.session, organizationId: ids.organization,
  storeId: ids.store, registerId: ids.register, deviceId: ids.device,
  kind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee,
  policyId: ids.policy, policyVersion: 2, permissionVersion: 3,
  expiresAtMs: nowMs + 60_000, onlineOnly: true,
};
const device = { deviceId: ids.device, secret: "cd".repeat(32), appVersion: "1.0.0" };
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
    permissions: ["pos.access", "cash.pay_in"], displayName: "Alice" },
  policy: { id: ids.policy, organizationId: ids.organization, storeId: ids.store,
    mode: "INDIVIDUAL_OPERATOR_PIN", version: 2, permissionVersion: 3,
    autoLockSeconds: 300 },
};
const success = {
  ok: true, movementId: ids.movement, createdAt: new Date(nowMs).toISOString(),
  wasReplayed: false, organizationId: ids.organization, storeId: ids.store,
  registerId: ids.register, deviceId: ids.device, shiftId: ids.shift,
  operatorSessionId: ids.session, employeeId: ids.employee, amountMinor: 125,
};
const request = (grant, payIn = {}) => new Request("https://backend.test/api/pos/v2/station/shifts/pay-in", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ protocolVersion: 1, organizationId: ids.organization,
    device, grant, payIn: { shiftId: ids.shift, amountMinor: 125,
      reason: "Petty cash return", idempotencyKey: ids.key, ...payIn } }),
});
const deps = (rpc, payIn) => ({ createRequestId: () => "request-id",
  signingKeyHex: key, nowMs: () => nowMs, rpc, payIn });

test("station pay-in binds the write to verified employee and station", async () => {
  const grant = await issueOperatorGrant(grantState, key, nowMs);
  let args;
  const response = await handleOwnedStationCashPayIn(request(grant), deps(
    async () => state, async (input) => { args = input; return success; }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).movementId, ids.movement);
  assert.equal(args.target_session_id, ids.session);
  assert.equal(args.target_device_id, ids.device);
  assert.equal(args.target_shift_id, ids.shift);
  assert.equal(args.target_amount_minor, 125);
  assert.equal("target_employee_id" in args, false);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("station pay-in denies missing permission, shared mode, and changed result scope", async () => {
  const grant = await issueOperatorGrant(grantState, key, nowMs);
  let writes = 0;
  const denied = await handleOwnedStationCashPayIn(request(grant), deps(
    async () => ({ ...state, session: { ...state.session, permissions: ["pos.access"] } }),
    async () => { writes++; return success; }));
  assert.equal(denied.status, 403);
  assert.equal(writes, 0);
  const sharedState = { ...grantState, kind: "SHARED_LOCATION_OPERATOR", employeeId: null };
  const sharedGrant = await issueOperatorGrant(sharedState, key, nowMs);
  const shared = await handleOwnedStationCashPayIn(request(sharedGrant), deps(
    async () => ({ ...state,
      session: { ...state.session, kind: sharedState.kind, employeeId: null },
      policy: { ...state.policy, mode: "SHARED_LOCATION_PIN" } }),
    async () => { writes++; return success; }));
  assert.equal(shared.status, 403);
  assert.equal(writes, 0);
  const mismatched = await handleOwnedStationCashPayIn(request(grant), deps(
    async () => state, async () => ({ ...success, operatorSessionId: ids.shift })));
  assert.equal(mismatched.status, 503);
  assert.equal((await mismatched.json()).retryable, true);
});

test("station pay-in rejects payout fields and reports uncertain writes for same-key retry", async () => {
  const grant = await issueOperatorGrant(grantState, key, nowMs);
  let writes = 0;
  const invalid = await handleOwnedStationCashPayIn(request(grant,
    { movementType: "PAY_OUT" }), deps(async () => state,
    async () => { writes++; return success; }));
  assert.equal(invalid.status, 400);
  assert.equal(writes, 0);
  const uncertain = await handleOwnedStationCashPayIn(request(grant), deps(
    async () => state, async () => { throw new Error("connection lost"); }));
  assert.equal(uncertain.status, 503);
  assert.equal((await uncertain.json()).retryable, true);
});

test("station pay-in runtime parameterizes secret and fails closed without station role", async () => {
  let seen;
  const runtime = createStationCashPayInDependencies({
    connectionString: "postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    signingKeyHex: key, createRequestId: () => "request-id",
    pool: { query: async (sql, params) => {
      seen = { sql, params }; return { rows: [{ result: success }] };
    } },
  });
  await runtime.payIn({ target_secret: "sensitive", target_amount_minor: 125 });
  assert.match(seen.sql, /^select public\.record_pos_station_cash_pay_in_v1\(/);
  assert.equal(seen.sql.includes("sensitive"), false);
  assert.equal(seen.params[2], "sensitive");
  const previous = process.env.NEON_STATION_DATABASE_URL;
  delete process.env.NEON_STATION_DATABASE_URL;
  try {
    const response = await POST(request("bad"));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).reason, "SERVICE_UNAVAILABLE");
  } finally {
    if (previous === undefined) delete process.env.NEON_STATION_DATABASE_URL;
    else process.env.NEON_STATION_DATABASE_URL = previous;
  }
});
