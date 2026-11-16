import assert from "node:assert/strict";
import { test } from "node:test";

import { issueOperatorGrant } from "../dist/src/pos/station-grant.js";
import { handleOwnedStationShift } from "../dist/src/pos/station-shift-owned.js";

const key = "ab".repeat(32);
const nowMs = Math.floor(Date.now() / 1000) * 1000;
const grant = {
  sessionId: "55555555-5555-4555-8555-555555555555",
  organizationId: "11111111-1111-4111-8111-111111111111",
  storeId: "22222222-2222-4222-8222-222222222222",
  registerId: "33333333-3333-4333-8333-333333333333",
  deviceId: "44444444-4444-4444-8444-444444444444",
  kind: "INDIVIDUAL_OPERATOR",
  employeeId: "66666666-6666-4666-8666-666666666666",
  policyId: "77777777-7777-4777-8777-777777777777",
  policyVersion: 2, permissionVersion: 3,
  expiresAtMs: nowMs + 60_000, onlineOnly: true,
};
const shiftId = "88888888-8888-4888-8888-888888888888";
const device = { deviceId: grant.deviceId, secret: "cd".repeat(32),
  appVersion: "1.0.0" };
const state = {
  ok: true,
  station: { organizationId: grant.organizationId,
    storeId: grant.storeId, registerId: grant.registerId,
    deviceId: grant.deviceId, active: true },
  session: { sessionId: grant.sessionId, organizationId: grant.organizationId,
    storeId: grant.storeId, registerId: grant.registerId, deviceId: grant.deviceId,
    kind: grant.kind, employeeId: grant.employeeId, policyId: grant.policyId,
    policyVersion: 2, permissionVersion: 3,
    expiresAt: new Date(nowMs + 8 * 60 * 60_000).toISOString(),
    lastSeenAt: new Date(nowMs).toISOString(), lockedAt: null, revokedAt: null,
    verificationMethod: "ONLINE_PIN", employeeActive: true,
    employeeAssignedToStore: true,
    permissions: ["pos.access", "shifts.open", "shifts.close"],
    displayName: "Test Operator" },
  policy: { id: grant.policyId, organizationId: grant.organizationId,
    storeId: grant.storeId, mode: "INDIVIDUAL_OPERATOR_PIN", version: 2,
    permissionVersion: 3, autoLockSeconds: 300 },
};
const status = { ok: true, organizationId: grant.organizationId,
  deviceId: grant.deviceId, storeId: grant.storeId,
  registerId: grant.registerId, operatorSessionId: grant.sessionId,
  shift: { id: shiftId, custodianEmployeeId: grant.employeeId,
    openingCashMinor: 0, openedAt: new Date(nowMs).toISOString() } };
const opened = { ok: true, shiftId, openedAt: new Date(nowMs).toISOString(),
  wasReplayed: false, operatorSessionId: grant.sessionId };
const closed = { ok: true, shiftId, expectedCashMinor: 200,
  countedCashMinor: 200, differenceMinor: 0,
  closedAt: new Date(nowMs).toISOString(), wasReplayed: false,
  operatorSessionId: grant.sessionId };
function request(action, signed, extra = {}) {
  return new Request(`https://backend.test/api/pos/v2/station/shifts/${action}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ protocolVersion: 1,
      organizationId: grant.organizationId, device, grant: signed, ...extra }),
  });
}
function deps(rpc, shiftRpc) {
  return { createRequestId: () => "request-id", signingKeyHex: key,
    nowMs: () => nowMs, rpc, shiftRpc };
}

test("station shift status, open, and close bind the current operator and drawer", async () => {
  const signed = await issueOperatorGrant(grant, key, nowMs);
  const calls = [];
  for (const [action, extra, result] of [
    ["status", {}, status],
    ["open", { openingCashMinor: 0, openingNote: "" }, opened],
    ["close", { shiftId, countedCashMinor: 200, closingNote: "" }, closed],
  ]) {
    const response = await handleOwnedStationShift(request(action, signed, extra),
      action, deps(async () => state, async (seenAction, args) => {
        calls.push({ seenAction, args }); return result;
      }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  assert.deepEqual(calls.map((call) => call.seenAction),
    ["status", "open", "close"]);
  assert.equal(calls[2].args.target_shift_id, shiftId);
  assert.equal(calls[2].args.target_counted_cash_minor, 200);
  assert.equal(calls[0].args.target_device_id, grant.deviceId);
});

test("shared operators cannot open or close a shift", async () => {
  const shared = { ...grant, kind: "SHARED_LOCATION_OPERATOR", employeeId: null };
  const signed = await issueOperatorGrant(shared, key, nowMs);
  const sharedState = { ...state,
    session: { ...state.session, kind: shared.kind, employeeId: null,
      employeeActive: null, employeeAssignedToStore: null },
    policy: { ...state.policy, mode: "SHARED_LOCATION_PIN" } };
  for (const [action, extra] of [
    ["open", { openingCashMinor: 0, openingNote: "" }],
    ["close", { shiftId, countedCashMinor: 200, closingNote: "" }],
  ]) {
    const response = await handleOwnedStationShift(request(action, signed, extra),
      action, deps(async () => sharedState,
        async () => { throw Error("Shared mutation reached database"); }));
    assert.equal(response.status, 403);
  }
});

test("station shift rejects permission loss and mismatched result scope", async () => {
  const signed = await issueOperatorGrant(grant, key, nowMs);
  const denied = await handleOwnedStationShift(request("open", signed,
    { openingCashMinor: 0, openingNote: "" }), "open",
    deps(async () => ({ ...state, session: { ...state.session,
      permissions: ["pos.access"] } }),
    async () => { throw Error("Unauthorized mutation reached database"); }));
  assert.equal(denied.status, 403);
  const mismatch = await handleOwnedStationShift(request("status", signed),
    "status", deps(async () => state,
      async () => ({ ...status, registerId: grant.storeId })));
  assert.equal(mismatch.status, 503);
});
