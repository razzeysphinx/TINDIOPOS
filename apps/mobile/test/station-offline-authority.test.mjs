import assert from "node:assert/strict";
import test from "node:test";

import {
  authorizeOfflineCashSale,
  offlineSessionFromVerifiedClaims,
} from "../src/features/station/station-offline-authority.ts";

const ids = {
  manifest: "10000000-0000-4000-8000-000000000001",
  organization: "10000000-0000-4000-8000-000000000002",
  store: "10000000-0000-4000-8000-000000000003",
  register: "10000000-0000-4000-8000-000000000004",
  device: "10000000-0000-4000-8000-000000000005",
  employee: "10000000-0000-4000-8000-000000000006",
  policy: "10000000-0000-4000-8000-000000000007",
  verifier: "10000000-0000-4000-8000-000000000008",
  shift: "10000000-0000-4000-8000-000000000009",
  idempotency: "10000000-0000-4000-8000-000000000010",
};

const claims = {
  version: 1,
  manifestId: ids.manifest,
  organizationId: ids.organization,
  storeId: ids.store,
  registerId: ids.register,
  deviceId: ids.device,
  operatorKind: "INDIVIDUAL_OPERATOR",
  employeeId: ids.employee,
  displayName: "Offline Cashier",
  policyId: ids.policy,
  policyVersion: 4,
  permissionVersion: 9,
  permissionCodes: ["pos.sale.create"],
  verifierId: ids.verifier,
  issuedAtSec: 1_000,
  expiresAtSec: 2_000,
  revocationCheckpoint: 12,
  trustedTimeCapability: "OFFLINE_POST_REBOOT_TRUSTED_TIME_V1",
  trustedTimeAttestationId: "certified-attestation-1",
  trustedTimeMinimumSequence: 30,
  operations: ["CATALOG_READ", "CASH_SALE_CREATE"],
};

function session() {
  const value = offlineSessionFromVerifiedClaims(claims, 1_200, 31);
  assert.ok(value);
  return value;
}

function boundary() {
  return {
    organizationId: ids.organization,
    storeId: ids.store,
    registerId: ids.register,
    deviceId: ids.device,
    employeeId: ids.employee,
    policyVersion: 4,
    permissionVersion: 9,
    trustedTimeSec: 1_201,
    trustedSequence: 32,
    paymentKind: "CASH",
    idempotencyKey: ids.idempotency,
    custodyState: "PREPARED",
    shift: {
      state: "OPEN",
      shiftId: ids.shift,
      organizationId: ids.organization,
      storeId: ids.store,
      registerId: ids.register,
      custodianEmployeeId: ids.employee,
      policyVersion: 4,
      permissionVersion: 9,
      offlineValidUntilSec: 1_800,
    },
    inventory: {
      complete: true,
      organizationId: ids.organization,
      storeId: ids.store,
      policyValidated: true,
      validUntilSec: 1_500,
    },
  };
}

test("verified manifest yields only a bounded individual offline session", () => {
  const value = session();
  assert.equal(value.kind, "OFFLINE_INDIVIDUAL_OPERATOR");
  assert.equal(value.employeeId, ids.employee);
  assert.deepEqual(value.operations, ["CATALOG_READ", "CASH_SALE_CREATE"]);
  assert.equal(offlineSessionFromVerifiedClaims(claims, 2_000, 31), null);
  assert.equal(offlineSessionFromVerifiedClaims(claims, 1_200, 29), null);
});

test("cash sale requires exact station, shift, policy, inventory, idempotency and custody", () => {
  assert.deepEqual(authorizeOfflineCashSale(session(), boundary()), {
    ok: true,
    shiftId: ids.shift,
  });
  const cases = [
    [{ storeId: "10000000-0000-4000-8000-000000000099" }, "STATION_BINDING_INVALID"],
    [{ policyVersion: 5 }, "POLICY_CHANGED"],
    [{ permissionVersion: 10 }, "PERMISSION_CHANGED"],
    [{ paymentKind: "ELECTRONIC" }, "PAYMENT_METHOD_UNAVAILABLE"],
    [{ idempotencyKey: "missing" }, "IDEMPOTENCY_REQUIRED"],
    [{ custodyState: "UNRESOLVED_PRIOR" }, "CUSTODY_NOT_PREPARED"],
  ];
  for (const [change, reason] of cases) {
    assert.deepEqual(authorizeOfflineCashSale(session(), { ...boundary(), ...change }), {
      ok: false,
      reason,
    });
  }
});

test("cash sale cannot bypass shift or inventory authorization", () => {
  const closed = boundary();
  closed.shift = { ...closed.shift, state: "CLOSED" };
  assert.deepEqual(authorizeOfflineCashSale(session(), closed), {
    ok: false,
    reason: "SHIFT_CLOSED",
  });
  const otherCustodian = boundary();
  otherCustodian.shift = {
    ...otherCustodian.shift,
    custodianEmployeeId: "10000000-0000-4000-8000-000000000099",
  };
  assert.deepEqual(authorizeOfflineCashSale(session(), otherCustodian), {
    ok: false,
    reason: "SHIFT_CONFLICT",
  });
  const staleInventory = boundary();
  staleInventory.inventory = { ...staleInventory.inventory, validUntilSec: 1_200 };
  assert.deepEqual(authorizeOfflineCashSale(session(), staleInventory), {
    ok: false,
    reason: "INVENTORY_SNAPSHOT_INVALID",
  });
  const expiredManifest = boundary();
  expiredManifest.trustedTimeSec = 2_000;
  assert.deepEqual(authorizeOfflineCashSale(session(), expiredManifest), {
    ok: false,
    reason: "OFFLINE_SESSION_EXPIRED",
  });
  const rolledBackTime = boundary();
  rolledBackTime.trustedSequence = 30;
  assert.deepEqual(authorizeOfflineCashSale(session(), rolledBackTime), {
    ok: false,
    reason: "OFFLINE_SESSION_EXPIRED",
  });
});
