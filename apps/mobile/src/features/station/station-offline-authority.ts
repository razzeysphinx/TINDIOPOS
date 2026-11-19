import type { PosOfflineManifestClaims, PosOfflineOperation } from "@tindio/contracts/station-offline";

export type OfflineStationSession = {
  kind: "OFFLINE_INDIVIDUAL_OPERATOR";
  manifestId: string;
  organizationId: string;
  storeId: string;
  registerId: string;
  deviceId: string;
  employeeId: string;
  displayName: string;
  policyId: string;
  policyVersion: number;
  permissionVersion: number;
  permissionCodes: readonly string[];
  operations: readonly PosOfflineOperation[];
  revocationCheckpoint: number;
  trustedTimeSec: number;
  trustedSequence: number;
  expiresAtSec: number;
};

export type OfflineCashSaleBoundary = {
  organizationId: string;
  storeId: string;
  registerId: string;
  deviceId: string;
  employeeId: string;
  policyVersion: number;
  permissionVersion: number;
  trustedTimeSec: number;
  trustedSequence: number;
  paymentKind: "CASH" | "ELECTRONIC";
  idempotencyKey: string;
  custodyState: "PREPARED" | "MISSING" | "UNRESOLVED_PRIOR";
  shift: {
    state: "OPEN" | "CLOSED";
    shiftId: string;
    organizationId: string;
    storeId: string;
    registerId: string;
    custodianEmployeeId: string;
    policyVersion: number;
    permissionVersion: number;
    offlineValidUntilSec: number;
  };
  inventory: {
    complete: boolean;
    organizationId: string;
    storeId: string;
    policyValidated: boolean;
    validUntilSec: number;
  };
};

export type OfflineCashSaleDenial =
  | "OFFLINE_OPERATION_NOT_ALLOWED"
  | "OFFLINE_SESSION_EXPIRED"
  | "STATION_BINDING_INVALID"
  | "POLICY_CHANGED"
  | "PERMISSION_CHANGED"
  | "SHIFT_CLOSED"
  | "SHIFT_CONFLICT"
  | "INVENTORY_SNAPSHOT_INVALID"
  | "PAYMENT_METHOD_UNAVAILABLE"
  | "IDEMPOTENCY_REQUIRED"
  | "CUSTODY_NOT_PREPARED";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function offlineSessionFromVerifiedClaims(
  claims: PosOfflineManifestClaims,
  trustedTimeSec: number,
  trustedSequence: number,
): OfflineStationSession | null {
  if (!Number.isSafeInteger(trustedTimeSec) || !Number.isSafeInteger(trustedSequence)
    || trustedTimeSec < claims.issuedAtSec || trustedTimeSec >= claims.expiresAtSec
    || trustedSequence < claims.trustedTimeMinimumSequence
    || claims.operatorKind !== "INDIVIDUAL_OPERATOR") return null;
  return {
    kind: "OFFLINE_INDIVIDUAL_OPERATOR",
    manifestId: claims.manifestId,
    organizationId: claims.organizationId,
    storeId: claims.storeId,
    registerId: claims.registerId,
    deviceId: claims.deviceId,
    employeeId: claims.employeeId,
    displayName: claims.displayName,
    policyId: claims.policyId,
    policyVersion: claims.policyVersion,
    permissionVersion: claims.permissionVersion,
    permissionCodes: Object.freeze([...claims.permissionCodes]),
    operations: Object.freeze([...claims.operations]),
    revocationCheckpoint: claims.revocationCheckpoint,
    trustedTimeSec,
    trustedSequence,
    expiresAtSec: claims.expiresAtSec,
  };
}

export function authorizeOfflineCashSale(
  session: OfflineStationSession,
  boundary: OfflineCashSaleBoundary,
): { ok: true; shiftId: string } | { ok: false; reason: OfflineCashSaleDenial } {
  if (!session.operations.includes("CASH_SALE_CREATE")) {
    return { ok: false, reason: "OFFLINE_OPERATION_NOT_ALLOWED" };
  }
  if (!Number.isSafeInteger(boundary.trustedTimeSec)
    || !Number.isSafeInteger(boundary.trustedSequence)
    || boundary.trustedTimeSec < session.trustedTimeSec
    || boundary.trustedSequence <= session.trustedSequence
    || boundary.trustedTimeSec >= session.expiresAtSec) {
    return { ok: false, reason: "OFFLINE_SESSION_EXPIRED" };
  }
  if (boundary.organizationId !== session.organizationId
    || boundary.storeId !== session.storeId
    || boundary.registerId !== session.registerId
    || boundary.deviceId !== session.deviceId
    || boundary.employeeId !== session.employeeId) {
    return { ok: false, reason: "STATION_BINDING_INVALID" };
  }
  if (boundary.policyVersion !== session.policyVersion) {
    return { ok: false, reason: "POLICY_CHANGED" };
  }
  if (boundary.permissionVersion !== session.permissionVersion) {
    return { ok: false, reason: "PERMISSION_CHANGED" };
  }
  if (boundary.paymentKind !== "CASH") {
    return { ok: false, reason: "PAYMENT_METHOD_UNAVAILABLE" };
  }
  if (!UUID.test(boundary.idempotencyKey)) {
    return { ok: false, reason: "IDEMPOTENCY_REQUIRED" };
  }
  if (boundary.custodyState !== "PREPARED") {
    return { ok: false, reason: "CUSTODY_NOT_PREPARED" };
  }
  const shift = boundary.shift;
  if (shift.state !== "OPEN" || boundary.trustedTimeSec >= shift.offlineValidUntilSec) {
    return { ok: false, reason: "SHIFT_CLOSED" };
  }
  if (shift.organizationId !== session.organizationId || shift.storeId !== session.storeId
    || shift.registerId !== session.registerId
    || shift.custodianEmployeeId !== session.employeeId) {
    return { ok: false, reason: "SHIFT_CONFLICT" };
  }
  if (shift.policyVersion !== session.policyVersion) {
    return { ok: false, reason: "POLICY_CHANGED" };
  }
  if (shift.permissionVersion !== session.permissionVersion) {
    return { ok: false, reason: "PERMISSION_CHANGED" };
  }
  const inventory = boundary.inventory;
  if (!inventory.complete || !inventory.policyValidated
    || inventory.organizationId !== session.organizationId
    || inventory.storeId !== session.storeId
    || boundary.trustedTimeSec >= inventory.validUntilSec) {
    return { ok: false, reason: "INVENTORY_SNAPSHOT_INVALID" };
  }
  return { ok: true, shiftId: shift.shiftId };
}
