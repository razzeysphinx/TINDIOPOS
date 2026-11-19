import assert from "node:assert/strict";
import { test } from "node:test";

import { issueOperatorGrant } from "../dist/src/pos/station-grant.js";
import { handleOwnedStationReceipt } from "../dist/src/pos/station-receipt-owned.js";

const key = "ab".repeat(32);
const nowMs = Math.floor(Date.now() / 1000) * 1000;
const grant = {
  sessionId: "55555555-5555-4555-8555-555555555555",
  organizationId: "11111111-1111-4111-8111-111111111111",
  storeId: "22222222-2222-4222-8222-222222222222",
  registerId: "33333333-3333-4333-8333-333333333333",
  deviceId: "44444444-4444-4444-8444-444444444444",
  kind: "SHARED_LOCATION_OPERATOR", employeeId: null,
  policyId: "77777777-7777-4777-8777-777777777777",
  policyVersion: 2, permissionVersion: 3,
  expiresAtMs: nowMs + 60_000, onlineOnly: true,
};
const receiptId = "88888888-8888-4888-8888-888888888888";
const device = { deviceId: grant.deviceId, secret: "cd".repeat(32), appVersion: "1.0.0" };
const state = {
  ok: true,
  station: { organizationId: grant.organizationId, storeId: grant.storeId,
    registerId: grant.registerId, deviceId: grant.deviceId, active: true },
  session: { sessionId: grant.sessionId, organizationId: grant.organizationId,
    storeId: grant.storeId, registerId: grant.registerId, deviceId: grant.deviceId,
    kind: grant.kind, employeeId: null, policyId: grant.policyId,
    policyVersion: 2, permissionVersion: 3,
    expiresAt: new Date(nowMs + 8 * 60 * 60_000).toISOString(),
    lastSeenAt: new Date(nowMs).toISOString(), lockedAt: null, revokedAt: null,
    verificationMethod: "ONLINE_PIN", employeeActive: null,
    employeeAssignedToStore: null,
    permissions: ["pos.access", "receipts.view"], displayName: "Shared location" },
  policy: { id: grant.policyId, organizationId: grant.organizationId,
    storeId: grant.storeId, mode: "SHARED_LOCATION_PIN", version: 2,
    permissionVersion: 3, autoLockSeconds: 300 },
};
const detail = {
  receipt: { id: receiptId, number: 25,
    issuedAt: "2026-10-30T00:00:00.000Z", layout: null },
  customerEmail: null,
  sale: { id: "99999999-9999-4999-8999-999999999999",
    storeId: grant.storeId, registerId: grant.registerId,
    currencyCode: "PHP", organizationName: "TINDIO", storeName: "Test Store",
    registerName: "Register", cashierName: "Shared location",
    operator: { kind: "SHARED_LOCATION_OPERATOR", integrity: "VERIFIED",
      operatorSessionId: grant.sessionId, employeeId: null,
      label: "Shared location · Test Store" },
    subtotalMinor: 100, discountMinor: 0, taxMinor: 0, totalMinor: 100 },
  items: [], payments: [], refunds: [],
};
const success = { ok: true, organizationId: grant.organizationId,
  storeId: grant.storeId, registerId: grant.registerId, deviceId: grant.deviceId,
  operatorSessionId: grant.sessionId, operatorKind: grant.kind, employeeId: null,
  receiptId, detail };
function request(signed, extras = {}) {
  return new Request("https://backend.test/api/pos/v2/station/receipts/detail", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ protocolVersion: 1, organizationId: grant.organizationId,
      device, grant: signed, receiptId, ...extras }),
  });
}
function deps(rpc, loadReceipt) {
  return { createRequestId: () => "request-id", signingKeyHex: key,
    nowMs: () => nowMs, rpc, loadReceipt };
}

test("station receipt binds shared session and returns the existing detail shape", async () => {
  const signed = await issueOperatorGrant(grant, key, nowMs);
  let seen;
  const response = await handleOwnedStationReceipt(request(signed),
    deps(async () => state, async (args) => { seen = args; return success; }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), detail);
  assert.deepEqual(seen, { target_organization_id: grant.organizationId,
    target_device_id: grant.deviceId, target_secret: device.secret,
    target_app_version: device.appVersion, target_session_id: grant.sessionId,
    target_receipt_id: receiptId });
});

test("station receipt denies absent permission before reading financial data", async () => {
  const signed = await issueOperatorGrant(grant, key, nowMs);
  let reads = 0;
  const response = await handleOwnedStationReceipt(request(signed),
    deps(async () => ({ ...state, session: { ...state.session,
      permissions: ["pos.access"] } }), async () => { reads++; return success; }));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).reason, "OPERATOR_UNAUTHORIZED");
  assert.equal(reads, 0);
});

test("station receipt fails closed on switched scope, missing receipt, and malformed detail", async () => {
  const signed = await issueOperatorGrant(grant, key, nowMs);
  for (const [raw, status] of [
    [{ ...success, storeId: grant.registerId }, 503],
    [{ ok: false, reason: "OPERATOR_UNAUTHORIZED" }, 403],
    [{ ...success, detail: { ...detail, receipt: { ...detail.receipt, id: grant.storeId } } }, 503],
  ]) {
    const response = await handleOwnedStationReceipt(request(signed),
      deps(async () => state, async () => raw));
    assert.equal(response.status, status);
  }
  const invalid = await handleOwnedStationReceipt(request(signed,
    { receiptId, cashierEmployeeId: grant.storeId }),
    deps(async () => { throw Error("Unexpected database call"); }, async () => success));
  assert.equal(invalid.status, 400);
});
