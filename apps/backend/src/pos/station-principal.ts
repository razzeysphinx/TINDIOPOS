import type { PosOperatorErrorCode, PosRequestPrincipal } from "@tindio/contracts/station-operator";

// These are the only capabilities a shared location session can carry. The
// database RPC for each mutation still has to enforce its own authority.
export const SHARED_OPERATOR_CAPABILITIES = new Set([
  "pos.access", "pos.edit_quantity", "pos.remove_item", "sales.create",
  "payments.accept", "tickets.manage", "receipts.view", "receipts.reprint",
]);

export type VerifiedOperatorGrant = {
  sessionId: string;
  organizationId: string;
  storeId: string;
  registerId: string;
  deviceId: string;
  kind: "INDIVIDUAL_OPERATOR" | "SHARED_LOCATION_OPERATOR";
  employeeId: string | null;
  policyId: string;
  policyVersion: number;
  permissionVersion: number;
  expiresAtMs: number;
  onlineOnly: true;
};

export type AuthoritativeStation = {
  organizationId: string;
  storeId: string;
  registerId: string;
  deviceId: string;
  active: boolean;
};
export type AuthoritativeOperator = {
  sessionId: string;
  organizationId: string;
  storeId: string;
  registerId: string;
  deviceId: string;
  kind: VerifiedOperatorGrant["kind"];
  employeeId: string | null;
  policyId: string;
  policyVersion: number;
  permissionVersion: number;
  expiresAtMs: number;
  lastSeenAtMs: number;
  lockedAtMs: number | null;
  revokedAtMs: number | null;
  verificationMethod: "ONLINE_PIN" | "OFFLINE_PIN";
  employeeActive: boolean | null;
  employeeAssignedToStore: boolean | null;
  employeeIsOwner?: boolean;
  permissions: readonly string[];
};
export type AuthoritativePolicy = {
  id: string;
  organizationId: string;
  storeId: string | null;
  mode: "INDIVIDUAL_OPERATOR_PIN" | "SHARED_LOCATION_PIN" | "OWNER_QUICK_ACCESS";
  version: number;
  permissionVersion: number;
  autoLockSeconds: number;
};
export type PrincipalResolutionInput = {
  grant: VerifiedOperatorGrant;
  station: AuthoritativeStation;
  session: AuthoritativeOperator;
  policy: AuthoritativePolicy;
  nowMs: number;
  requiredPermission?: string;
  shift?: { organizationId: string; storeId: string; registerId: string; open: boolean };
};
export type PrincipalResolution =
  | { ok: true; principal: Exclude<PosRequestPrincipal, { kind: "HUMAN_ACCOUNT" }> }
  | { ok: false; reason: PosOperatorErrorCode };

const denied = (reason: PosOperatorErrorCode): PrincipalResolution => ({ ok: false, reason });
// Neon Postgres and the HTTP process may differ by several seconds. SQL also
// checks inactivity against its own clock before returning session state.
const MAX_DATABASE_CLOCK_LEAD_MS = 30_000;

// Input grant must have already passed cryptographic verification. Every field
// that confers authority is compared with a fresh database read. This resolver
// never treats a request body or the signed grant as the permission source.
export function resolveOperatorPrincipal(input: PrincipalResolutionInput): PrincipalResolution {
  const { grant, station, session, policy, nowMs, shift } = input;
  if (!Number.isFinite(nowMs) || !Number.isFinite(grant.expiresAtMs) || grant.expiresAtMs <= nowMs) return denied("GRANT_EXPIRED");
  if (!station.active) return denied("STATION_REVOKED");
  if (
    grant.organizationId !== station.organizationId || grant.storeId !== station.storeId
    || grant.registerId !== station.registerId || grant.deviceId !== station.deviceId
  ) return denied("STATION_BINDING_INVALID");
  if (
    session.sessionId !== grant.sessionId || session.organizationId !== grant.organizationId
    || session.storeId !== grant.storeId || session.registerId !== grant.registerId
    || session.deviceId !== grant.deviceId || session.kind !== grant.kind
    || session.employeeId !== grant.employeeId || session.policyId !== grant.policyId
    || session.expiresAtMs < grant.expiresAtMs || session.expiresAtMs <= nowMs
  ) return denied("GRANT_INVALID");
  if (session.revokedAtMs !== null || session.lockedAtMs !== null) return denied("GRANT_REVOKED");
  if (session.verificationMethod !== "ONLINE_PIN" || grant.onlineOnly !== true) return denied("OFFLINE_UNLOCK_UNAVAILABLE");
  if (
    policy.organizationId !== grant.organizationId || policy.id !== grant.policyId
    || (policy.storeId !== null && policy.storeId !== grant.storeId)
    || policy.version !== grant.policyVersion || session.policyVersion !== grant.policyVersion
  ) return denied("POLICY_CHANGED");
  if (policy.permissionVersion !== grant.permissionVersion || session.permissionVersion !== grant.permissionVersion) return denied("PERMISSION_CHANGED");
  if (!Number.isSafeInteger(policy.autoLockSeconds) || policy.autoLockSeconds < 60
    || !Number.isFinite(session.lastSeenAtMs)
    || session.lastSeenAtMs > nowMs + MAX_DATABASE_CLOCK_LEAD_MS
    || nowMs - session.lastSeenAtMs >= policy.autoLockSeconds * 1000) return denied("OPERATOR_LOCKED");
  if (shift && (shift.organizationId !== grant.organizationId || shift.storeId !== grant.storeId || shift.registerId !== grant.registerId)) return denied("SHIFT_CONFLICT");
  if (shift && !shift.open) return denied("SHIFT_CLOSED");
  if (grant.kind === "INDIVIDUAL_OPERATOR") {
    if (policy.mode !== "INDIVIDUAL_OPERATOR_PIN" && policy.mode !== "OWNER_QUICK_ACCESS") return denied("ACCESS_MODE_MISMATCH");
    if (policy.mode === "OWNER_QUICK_ACCESS" && session.employeeIsOwner !== true) return denied("OPERATOR_UNAUTHORIZED");
    if (!grant.employeeId || !session.employeeActive || !session.employeeAssignedToStore) return denied("OPERATOR_UNAUTHORIZED");
    if (!session.permissions.includes("pos.access") || (input.requiredPermission && !session.permissions.includes(input.requiredPermission))) return denied("OPERATOR_UNAUTHORIZED");
    return { ok: true, principal: {
      kind: grant.kind, organizationId: grant.organizationId, storeId: grant.storeId,
      registerId: grant.registerId, deviceId: grant.deviceId, sessionId: grant.sessionId,
      employeeId: grant.employeeId, permissions: session.permissions,
    } };
  }
  if (policy.mode !== "SHARED_LOCATION_PIN" || grant.employeeId !== null) return denied("ACCESS_MODE_MISMATCH");
  const permissions = session.permissions.filter((code) => SHARED_OPERATOR_CAPABILITIES.has(code));
  if (!permissions.includes("pos.access") || (input.requiredPermission && !permissions.includes(input.requiredPermission))) return denied("OPERATOR_UNAUTHORIZED");
  return { ok: true, principal: {
    kind: grant.kind, organizationId: grant.organizationId, storeId: grant.storeId,
    registerId: grant.registerId, deviceId: grant.deviceId, sessionId: grant.sessionId,
    employeeId: null, permissions,
  } };
}
