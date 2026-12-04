import assert from "node:assert/strict";
import { test } from "node:test";

import { resolveOperatorPrincipal } from "../dist/src/pos/station-principal.js";

const org = "11111111-1111-4111-8111-111111111111";
const store = "22222222-2222-4222-8222-222222222222";
const register = "33333333-3333-4333-8333-333333333333";
const device = "44444444-4444-4444-8444-444444444444";
const sessionId = "55555555-5555-4555-8555-555555555555";
const policyId = "66666666-6666-4666-8666-666666666666";
const employeeId = "77777777-7777-4777-8777-777777777777";

function fixture(shared = false) {
  const kind = shared ? "SHARED_LOCATION_OPERATOR" : "INDIVIDUAL_OPERATOR";
  const actor = shared ? null : employeeId;
  const grant = {
    sessionId, organizationId: org, storeId: store, registerId: register,
    deviceId: device, kind, employeeId: actor, policyId,
    policyVersion: 2, permissionVersion: 3, expiresAtMs: 200_000, onlineOnly: true,
  };
  return {
    grant,
    station: { organizationId: org, storeId: store, registerId: register, deviceId: device, active: true },
    session: {
      ...grant, expiresAtMs: 100_000 + 8 * 60 * 60_000,
      lastSeenAtMs: 100_000, verificationMethod: "ONLINE_PIN",
      lockedAtMs: null, revokedAtMs: null,
      employeeActive: shared ? null : true,
      employeeAssignedToStore: shared ? null : true,
      permissions: shared
        ? ["pos.access", "sales.create", "payments.accept", "sales.refund", "devices.manage"]
        : ["pos.access", "sales.create", "payments.accept", "sales.refund"],
    },
    policy: {
      id: policyId, organizationId: org, storeId: store,
      mode: shared ? "SHARED_LOCATION_PIN" : "INDIVIDUAL_OPERATOR_PIN",
      version: 2, permissionVersion: 3, autoLockSeconds: 300,
    },
    nowMs: 100_000,
    requiredPermission: "sales.create",
    shift: { organizationId: org, storeId: store, registerId: register, open: true },
  };
}

test("individual principal retains real employee attribution", () => {
  const result = resolveOperatorPrincipal(fixture());
  assert.equal(result.ok, true);
  assert.equal(result.principal.employeeId, employeeId);
  assert.equal(result.principal.kind, "INDIVIDUAL_OPERATOR");
});

test("owner quick access requires fresh database owner eligibility and retains named attribution", () => {
  const input = fixture();
  input.policy.mode = "OWNER_QUICK_ACCESS";
  for (const eligibility of [undefined, false]) {
    input.session.employeeIsOwner = eligibility;
    assert.deepEqual(resolveOperatorPrincipal(input), { ok: false, reason: "OPERATOR_UNAUTHORIZED" });
  }
  input.session.employeeIsOwner = true;
  const result = resolveOperatorPrincipal(input);
  assert.equal(result.ok, true);
  assert.equal(result.principal.kind, "INDIVIDUAL_OPERATOR");
  assert.equal(result.principal.employeeId, employeeId);
  input.session.verificationMethod = "OFFLINE_PIN";
  assert.deepEqual(resolveOperatorPrincipal(input), { ok: false, reason: "OFFLINE_UNLOCK_UNAVAILABLE" });
});

test("owner policy rejects shared identity even if an ownership field is supplied", () => {
  const input = fixture(true);
  input.policy.mode = "OWNER_QUICK_ACCESS";
  input.session.employeeIsOwner = true;
  assert.deepEqual(resolveOperatorPrincipal(input), { ok: false, reason: "ACCESS_MODE_MISMATCH" });
});

test("database clock lead does not lock a just-unlocked operator", () => {
  const withinSkew = fixture();
  withinSkew.session.lastSeenAtMs = withinSkew.nowMs + 10_000;
  assert.equal(resolveOperatorPrincipal(withinSkew).ok, true);
  const beyondSkew = fixture();
  beyondSkew.session.lastSeenAtMs = beyondSkew.nowMs + 31_000;
  assert.deepEqual(resolveOperatorPrincipal(beyondSkew),
    { ok: false, reason: "OPERATOR_LOCKED" });
});

test("shared principal never acquires human or management capability", () => {
  const result = resolveOperatorPrincipal(fixture(true));
  assert.equal(result.ok, true);
  assert.equal(result.principal.employeeId, null);
  assert.deepEqual(result.principal.permissions, ["pos.access", "sales.create", "payments.accept"]);
  assert.deepEqual(resolveOperatorPrincipal({ ...fixture(true), requiredPermission: "sales.refund" }),
    { ok: false, reason: "OPERATOR_UNAUTHORIZED" });
});

test("station scope, session scope, and shift scope fail closed", () => {
  const stationSwap = fixture();
  stationSwap.station.storeId = "88888888-8888-4888-8888-888888888888";
  assert.deepEqual(resolveOperatorPrincipal(stationSwap), { ok: false, reason: "STATION_BINDING_INVALID" });
  const sessionSwap = fixture();
  sessionSwap.session.deviceId = "88888888-8888-4888-8888-888888888888";
  assert.deepEqual(resolveOperatorPrincipal(sessionSwap), { ok: false, reason: "GRANT_INVALID" });
  const shiftSwap = fixture();
  shiftSwap.shift.registerId = "88888888-8888-4888-8888-888888888888";
  assert.deepEqual(resolveOperatorPrincipal(shiftSwap), { ok: false, reason: "SHIFT_CONFLICT" });
});

test("lock, revoke, expiry, policy and permission changes invalidate grants", () => {
  const cases = [
    [(input) => { input.session.lockedAtMs = 101_000; }, "GRANT_REVOKED"],
    [(input) => { input.session.revokedAtMs = 101_000; }, "GRANT_REVOKED"],
    [(input) => { input.nowMs = 200_000; }, "GRANT_EXPIRED"],
    [(input) => { input.policy.version = 3; }, "POLICY_CHANGED"],
    [(input) => { input.policy.permissionVersion = 4; }, "PERMISSION_CHANGED"],
    [(input) => { input.session.employeeAssignedToStore = false; }, "OPERATOR_UNAUTHORIZED"],
    [(input) => { input.station.active = false; }, "STATION_REVOKED"],
    [(input) => { input.session.lastSeenAtMs = input.nowMs - 300_000; }, "OPERATOR_LOCKED"],
  ];
  for (const [mutate, reason] of cases) {
    const input = fixture();
    mutate(input);
    assert.deepEqual(resolveOperatorPrincipal(input), { ok: false, reason });
  }
});
