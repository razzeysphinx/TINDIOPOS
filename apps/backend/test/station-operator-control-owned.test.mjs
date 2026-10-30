import assert from "node:assert/strict";
import { test } from "node:test";

import { issueOperatorGrant, verifyOperatorGrant } from "../dist/src/pos/station-grant.js";
import { authorizeStationOperator } from "../dist/src/pos/station-authorize.js";
import { handleOwnedStationOperatorControl } from "../dist/src/pos/station-operator-control-owned.js";

const key = "ab".repeat(32);
const nowMs = Math.floor(Date.now() / 1000) * 1000;
const grantState = {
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
const device = { deviceId: grantState.deviceId, secret: "cd".repeat(32), appVersion: "1.0.0" };
const state = {
  ok: true,
  station: {
    organizationId: grantState.organizationId, storeId: grantState.storeId,
    registerId: grantState.registerId, deviceId: grantState.deviceId, active: true,
  },
  session: {
    sessionId: grantState.sessionId, organizationId: grantState.organizationId,
    storeId: grantState.storeId, registerId: grantState.registerId,
    deviceId: grantState.deviceId, kind: grantState.kind,
    employeeId: grantState.employeeId, policyId: grantState.policyId,
    policyVersion: 2, permissionVersion: 3,
    expiresAt: new Date(nowMs + 8 * 60 * 60_000).toISOString(),
    lastSeenAt: new Date(nowMs).toISOString(),
    lockedAt: null, revokedAt: null, verificationMethod: "ONLINE_PIN",
    employeeActive: true, employeeAssignedToStore: true,
    permissions: ["pos.access", "sales.create"], displayName: "Alice",
  },
  policy: {
    id: grantState.policyId, organizationId: grantState.organizationId,
    storeId: grantState.storeId, mode: "INDIVIDUAL_OPERATOR_PIN",
    version: 2, permissionVersion: 3, autoLockSeconds: 300,
  },
};
const request = (grant, extras = {}) => new Request("https://backend.test/api/pos/v2/station/operator/refresh", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ protocolVersion: 1, organizationId: grantState.organizationId,
    device, grant, ...extras }),
});
const deps = (rpc) => ({ createRequestId: () => "request-id", rpc,
  signingKeyHex: key, nowMs: () => nowMs });

test("refresh revalidates database state and extends only the grant", async () => {
  const oldGrant = await issueOperatorGrant(grantState, key, nowMs);
  let called;
  const response = await handleOwnedStationOperatorControl(request(oldGrant), "refresh", deps(async (name, args) => {
    called = { name, args }; return state;
  }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(called.name, "validate_pos_operator_session_v1");
  assert.equal(called.args.target_session_id, grantState.sessionId);
  const refreshed = await verifyOperatorGrant(body.grant, key, nowMs);
  assert.equal(refreshed.sessionId, grantState.sessionId);
  assert.equal(refreshed.expiresAtMs, nowMs + 300_000);
  assert.equal(body.operator.employeeId, grantState.employeeId);
});

test("lock and revoke bind the signed session to station RPC", async () => {
  const oldGrant = await issueOperatorGrant(grantState, key, nowMs);
  for (const [action, expectedAction, expectedState] of [
    ["lock", "LOCK", "LOCKED"], ["revoke", "REVOKE", "REVOKED"],
  ]) {
    let called;
    const response = await handleOwnedStationOperatorControl(
      request(oldGrant, action === "revoke" ? { reason: "DEVICE_SECURITY" } : {}),
      action, deps(async (name, args) => {
        called = { name, args };
        return { ok: true, sessionId: grantState.sessionId, state: expectedState };
      }),
    );
    assert.equal(response.status, 200);
    assert.equal(called.name, "end_pos_operator_session_v1");
    assert.equal(called.args.target_action, expectedAction);
    assert.equal(called.args.target_session_id, grantState.sessionId);
    assert.equal(called.args.target_reason, action === "revoke" ? "DEVICE_SECURITY" : null);
  }
});

test("invalid grants and station swaps fail before database access", async () => {
  let calls = 0;
  const never = deps(async () => { calls++; return state; });
  const invalid = await handleOwnedStationOperatorControl(request("bad"), "refresh", never);
  assert.equal(invalid.status, 403);
  const oldGrant = await issueOperatorGrant(grantState, key, nowMs);
  const swapped = await handleOwnedStationOperatorControl(request(oldGrant, {
    device: { ...device, deviceId: grantState.storeId },
  }), "refresh", never);
  assert.equal(swapped.status, 403);
  assert.equal(calls, 0);
});

test("expired signed grant reports expiry without accessing database", async () => {
  let calls = 0;
  const expiring = await issueOperatorGrant({ ...grantState, expiresAtMs: nowMs + 1_000 }, key, nowMs);
  const response = await handleOwnedStationOperatorControl(request(expiring), "refresh", {
    ...deps(async () => { calls++; return state; }), nowMs: () => nowMs + 2_000,
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).reason, "GRANT_EXPIRED");
  assert.equal(calls, 0);
});

test("stale policy and permission state cannot refresh a grant", async () => {
  const oldGrant = await issueOperatorGrant(grantState, key, nowMs);
  for (const [changed, reason] of [
    [{ ...state, policy: { ...state.policy, version: 3 } }, "POLICY_CHANGED"],
    [{ ...state, policy: { ...state.policy, permissionVersion: 4 } }, "PERMISSION_CHANGED"],
    [{ ...state, session: { ...state.session, lockedAt: new Date(nowMs).toISOString() } }, "GRANT_REVOKED"],
  ]) {
    const response = await handleOwnedStationOperatorControl(request(oldGrant), "refresh", deps(async () => changed));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).reason, reason);
  }
});

test("protected authorization requires every current permission and exact station scope", async () => {
  const signed = await issueOperatorGrant(grantState, key, nowMs);
  const input = { protocolVersion: 1, organizationId: grantState.organizationId,
    device, grant: signed };
  const authorized = await authorizeStationOperator(input, ["sales.create"],
    deps(async () => state));
  assert.equal(authorized.ok, true);
  assert.equal(authorized.principal.employeeId, grantState.employeeId);
  assert.equal(authorized.principal.sessionId, grantState.sessionId);
  const missing = await authorizeStationOperator(input, ["payments.accept"],
    deps(async () => state));
  assert.deepEqual(missing, { ok: false, reason: "OPERATOR_UNAUTHORIZED" });
  const swapped = await authorizeStationOperator({ ...input,
    device: { ...device, deviceId: grantState.storeId } }, ["sales.create"],
  deps(async () => { throw Error("should not reach database"); }));
  assert.deepEqual(swapped, { ok: false, reason: "STATION_BINDING_INVALID" });
});

test("shared authorization remains a null employee and excludes management capabilities", async () => {
  const sharedGrant = { ...grantState, kind: "SHARED_LOCATION_OPERATOR",
    employeeId: null };
  const signed = await issueOperatorGrant(sharedGrant, key, nowMs);
  const sharedState = { ...state, session: { ...state.session,
    kind: "SHARED_LOCATION_OPERATOR", employeeId: null,
    employeeActive: null, employeeAssignedToStore: null,
    permissions: ["pos.access", "sales.create", "payments.accept", "devices.manage"],
  }, policy: { ...state.policy, mode: "SHARED_LOCATION_PIN" } };
  const input = { protocolVersion: 1, organizationId: grantState.organizationId,
    device, grant: signed };
  const allowed = await authorizeStationOperator(input,
    ["sales.create", "payments.accept"], deps(async () => sharedState));
  assert.equal(allowed.ok, true);
  assert.equal(allowed.principal.employeeId, null);
  assert.equal(allowed.principal.permissions.includes("devices.manage"), false);
  const denied = await authorizeStationOperator(input, ["devices.manage"],
    deps(async () => sharedState));
  assert.deepEqual(denied, { ok: false, reason: "OPERATOR_UNAUTHORIZED" });
});

test("protected authorization fails closed on malformed or unavailable state", async () => {
  const signed = await issueOperatorGrant(grantState, key, nowMs);
  const input = { protocolVersion: 1, organizationId: grantState.organizationId,
    device, grant: signed };
  const malformed = await authorizeStationOperator(input, ["sales.create"],
    deps(async () => ({ ok: true })));
  assert.deepEqual(malformed, { ok: false, reason: "SERVICE_UNAVAILABLE" });
  const unavailable = await authorizeStationOperator(input, ["sales.create"],
    deps(async () => { throw Error("database down"); }));
  assert.deepEqual(unavailable, { ok: false, reason: "SERVICE_UNAVAILABLE" });
  const revoked = await authorizeStationOperator(input, ["sales.create"],
    deps(async () => ({ ok: false, reason: "GRANT_REVOKED" })));
  assert.deepEqual(revoked, { ok: false, reason: "GRANT_REVOKED" });
});
