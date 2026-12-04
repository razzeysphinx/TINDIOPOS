import { z } from "zod";

import { posDeviceCredentialSchema } from "@tindio/contracts/device";

export const POS_OPERATOR_PROTOCOL_VERSION = 1 as const;
// Shared cashier vocabulary from the UPX screen/action contract.
export const POS_CASHIER_COPY = {
  lock: "Lock POS", unlock: "Unlock POS", switchOperator: "Switch operator",
  products: "Products", cart: "Cart", search: "Search products",
  received: "Cash received", complete: "Complete cash sale",
  nextSale: "Acknowledge and start next sale",
  savedCart: "Your cart stays saved when POS locks. Discard it before switching operators.",
} as const;
export const POS_STATION_BOOTSTRAP_PATH = "/api/pos/v2/station/bootstrap" as const;
export const POS_STATION_OPERATORS_PATH = "/api/pos/v2/station/operators" as const;
export const POS_STATION_PIN_UNLOCK_PATH = "/api/pos/v2/station/unlock/pin" as const;
export const POS_STATION_EMPLOYEE_UNLOCK_PATH = "/api/pos/v2/station/unlock/employee" as const;
export const POS_STATION_SHARED_UNLOCK_PATH = "/api/pos/v2/station/unlock/shared" as const;
export const POS_STATION_OPERATOR_REFRESH_PATH = "/api/pos/v2/station/operator/refresh" as const;
export const POS_STATION_OPERATOR_LOCK_PATH = "/api/pos/v2/station/operator/lock" as const;
export const POS_STATION_OPERATOR_REVOKE_PATH = "/api/pos/v2/station/operator/revoke" as const;
export const POS_STATION_OFFLINE_MANIFEST_PATH = "/api/pos/v2/station/offline-manifest" as const;

export const posOperatorErrorCodeSchema = z.enum([
  "AUTH_REQUIRED", "AUTH_INVALID", "STATION_NOT_ENROLLED", "STATION_REVOKED",
  "STATION_BINDING_INVALID", "CLIENT_UPGRADE_REQUIRED", "ACCESS_MODE_MISMATCH",
  "OPERATOR_LOCKED", "OPERATOR_UNAUTHORIZED", "PIN_NOT_SET", "PIN_INVALID",
  "PIN_LOCKED", "GRANT_INVALID", "GRANT_EXPIRED", "GRANT_REVOKED",
  "POLICY_CHANGED", "PERMISSION_CHANGED", "SHIFT_CLOSED", "SHIFT_CONFLICT",
  "OFFLINE_UNLOCK_UNAVAILABLE", "OFFLINE_GRANT_EXPIRING", "INVALID_REQUEST",
  "SERVICE_UNAVAILABLE",
]);
export type PosOperatorErrorCode = z.infer<typeof posOperatorErrorCodeSchema>;

// Access recovery only. An unconfirmed financial operation must keep its
// operation-specific outcome message instead of suggesting an ordinary retry.
export const POS_STATION_ACCESS_MESSAGES: Readonly<Record<PosOperatorErrorCode, string>> = {
  AUTH_REQUIRED: "Sign in to continue using this station.",
  AUTH_INVALID: "Your account session is no longer valid. Sign in again.",
  STATION_NOT_ENROLLED: "This station is not enrolled. Ask an authorized manager to enroll it.",
  STATION_REVOKED: "This station was revoked. Ask an authorized manager to review its access.",
  STATION_BINDING_INVALID: "The station binding changed. Ask an authorized manager to review it.",
  CLIENT_UPGRADE_REQUIRED: "Update this station before continuing.",
  ACCESS_MODE_MISMATCH: "The access policy changed. Refresh this station before unlocking again.",
  OPERATOR_LOCKED: "This station is locked. Enter an operator PIN to continue.",
  OPERATOR_UNAUTHORIZED: "This operator cannot perform that station action. Ask an authorized manager to review access.",
  PIN_NOT_SET: "The PIN is not ready. Ask an authorized manager to set it in Back Office.",
  PIN_INVALID: "That PIN was not accepted. Try again.",
  PIN_LOCKED: "Too many PIN attempts. Wait before trying again or ask an authorized manager for help.",
  GRANT_INVALID: "This operator session is no longer valid. Unlock the station again.",
  GRANT_EXPIRED: "This operator session expired. Unlock the station again.",
  GRANT_REVOKED: "This operator session was revoked. Unlock the station again.",
  POLICY_CHANGED: "The access policy changed. Refresh this station before unlocking again.",
  PERMISSION_CHANGED: "Operator permissions changed. Unlock the station again.",
  SHIFT_CLOSED: "Open a register shift before checkout.",
  SHIFT_CONFLICT: "The register shift changed. Refresh the cashier before continuing.",
  OFFLINE_UNLOCK_UNAVAILABLE: "Offline unlock is unavailable. Reconnect before unlocking this station.",
  OFFLINE_GRANT_EXPIRING: "Offline access is expiring. Reconnect to verify station access.",
  INVALID_REQUEST: "The station request was not accepted. Refresh the station or ask an authorized manager for help.",
  SERVICE_UNAVAILABLE: "Station service is unavailable. Check the connection before continuing.",
};

export const posStationRequestSchema = z.object({
  protocolVersion: z.literal(POS_OPERATOR_PROTOCOL_VERSION),
  organizationId: z.uuid(),
  device: posDeviceCredentialSchema,
});
export const posEmployeeUnlockRequestSchema = posStationRequestSchema.extend({
  employeeId: z.uuid(),
  pin: z.string().regex(/^[0-9]{4,12}$/),
});
export const posStationOperatorListRequestSchema = posStationRequestSchema.extend({
  search: z.string().trim().max(80).optional(),
});
export const posSharedUnlockRequestSchema = posStationRequestSchema.extend({
  pin: z.string().regex(/^[0-9]{4,12}$/),
});
export const posPinUnlockRequestSchema = posSharedUnlockRequestSchema.strict();
export const posOperatorGrantRequestSchema = posStationRequestSchema.extend({
  grant: z.string().min(1).max(8192),
});
export const posOperatorRevokeRequestSchema = posOperatorGrantRequestSchema.extend({
  reason: z.enum(["MANUAL_REVOKE", "DEVICE_SECURITY", "ACCOUNT_SECURITY"]),
});

export const posAccessModeSchema = z.enum(["INDIVIDUAL_OPERATOR_PIN", "SHARED_LOCATION_PIN", "OWNER_QUICK_ACCESS"]);
export type PosAccessMode = z.infer<typeof posAccessModeSchema>;
export function isNamedStationAccess(mode: PosAccessMode): boolean {
  return mode === "INDIVIDUAL_OPERATOR_PIN" || mode === "OWNER_QUICK_ACCESS";
}
export const POS_ACCESS_PRESENTATION = {
  INDIVIDUAL_OPERATOR_PIN: { name: "Individual employee access", heading: "Choose your employee", pinLabel: "Operator PIN" },
  SHARED_LOCATION_PIN: { name: "Shared location access", heading: "Shared location access", pinLabel: "Location PIN" },
  OWNER_QUICK_ACCESS: { name: "Owner quick access", heading: "Owner quick access", pinLabel: "Owner PIN" },
} as const;
export const OWNER_PIN_ACCESS_HELP = "Unlock online with your owner PIN. Activity is recorded under your name. Biometric and offline owner unlock are not available yet.";
export const posOperatorKindSchema = z.enum(["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR"]);

export type PosStationRequest = z.infer<typeof posStationRequestSchema>;
export type PosEmployeeUnlockRequest = z.infer<typeof posEmployeeUnlockRequestSchema>;
export type PosSharedUnlockRequest = z.infer<typeof posSharedUnlockRequestSchema>;
export type PosOperatorGrantRequest = z.infer<typeof posOperatorGrantRequestSchema>;

export type PosOperatorAttribution =
  | { kind: "INDIVIDUAL_OPERATOR"; employeeId: string; displayName: string }
  | { kind: "SHARED_LOCATION_OPERATOR"; employeeId: null; displayName: string };

export type PosStationPolicy = {
  id: string;
  version: number;
  mode: z.infer<typeof posAccessModeSchema>;
  pinMinLength: number;
  pinLength?: number | null;
  pinOnlyEntry?: boolean;
  pinRequired?: boolean;
  autoLockSeconds: number;
  lockOnBackground: boolean;
  lockAfterCheckout: boolean;
  offlineUnlockEnabled: boolean;
};

export type PosStationBootstrapResponse =
  | { ok: true; protocolVersion: typeof POS_OPERATOR_PROTOCOL_VERSION; organizationId: string; storeId: string; registerId: string; deviceId: string; deviceName: string; policy: PosStationPolicy; currentOperator: PosOperatorAttribution | null }
  | { ok: false; reason: PosOperatorErrorCode; requestId: string };

export type PosEligibleOperator = { employeeId: string; displayName: string; employeeNumber: string; pinReady: boolean; pinLength?: number | null };
export type PosOperatorListResponse =
  | { ok: true; operators: PosEligibleOperator[] }
  | { ok: false; reason: PosOperatorErrorCode; requestId: string };

export const posStationBootstrapSuccessSchema = z.object({
  ok: z.literal(true),
  protocolVersion: z.literal(POS_OPERATOR_PROTOCOL_VERSION),
  organizationId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(), deviceId: z.uuid(),
  deviceName: z.string().min(1),
  policy: z.object({
    id: z.uuid(), version: z.number().int().positive(), mode: posAccessModeSchema,
    pinMinLength: z.number().int().min(4).max(12),
    pinLength: z.number().int().min(4).max(12).nullable().optional(),
    pinOnlyEntry: z.boolean().optional(),
    pinRequired: z.boolean().default(true),
    autoLockSeconds: z.number().int().positive(),
    lockOnBackground: z.boolean(), lockAfterCheckout: z.boolean(),
    offlineUnlockEnabled: z.boolean(),
  }).refine(policy => policy.pinRequired || policy.mode === "INDIVIDUAL_OPERATOR_PIN", "Owner and shared access require a PIN.").refine(policy => policy.mode !== "OWNER_QUICK_ACCESS" || (policy.pinMinLength >= 6 && !policy.offlineUnlockEnabled),
    "Owner PIN access requires a strong PIN and online unlock."),
  currentOperator: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("INDIVIDUAL_OPERATOR"), employeeId: z.uuid(), displayName: z.string().min(1) }),
    z.object({ kind: z.literal("SHARED_LOCATION_OPERATOR"), employeeId: z.null(), displayName: z.string().min(1) }),
  ]).nullable(),
});
export const posOperatorListSuccessSchema = z.object({
  ok: z.literal(true),
  operators: z.array(z.object({
    employeeId: z.uuid(), displayName: z.string().min(1),
    employeeNumber: z.string().min(1), pinReady: z.boolean(), pinLength: z.number().int().min(4).max(12).nullable().optional(),
  })).max(100),
});

const posOperatorUnlockDatabaseBaseSchema = z.object({
  ok: z.literal(true),
  sessionId: z.uuid(), organizationId: z.uuid(), deviceId: z.uuid(),
  storeId: z.uuid(), registerId: z.uuid(), displayName: z.string().min(1),
  policyId: z.uuid(), policyVersion: z.number().int().positive().safe(),
  permissionVersion: z.number().int().positive().safe(),
  expiresAt: z.iso.datetime({ offset: true }),
  sessionExpiresAt: z.iso.datetime({ offset: true }),
});
export const posOperatorUnlockDatabaseSuccessSchema = z.union([
  posOperatorUnlockDatabaseBaseSchema.extend({
    kind: z.literal("INDIVIDUAL_OPERATOR"), employeeId: z.uuid(),
  }),
  posOperatorUnlockDatabaseBaseSchema.extend({
    kind: z.literal("SHARED_LOCATION_OPERATOR"), employeeId: z.null(),
  }),
]);

export const posOperatorStateDatabaseSuccessSchema = z.object({
  ok: z.literal(true),
  station: z.object({
    organizationId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(),
    deviceId: z.uuid(), active: z.literal(true),
  }),
  session: z.object({
    sessionId: z.uuid(), organizationId: z.uuid(), storeId: z.uuid(),
    registerId: z.uuid(), deviceId: z.uuid(), kind: posOperatorKindSchema,
    employeeId: z.uuid().nullable(), policyId: z.uuid(),
    policyVersion: z.number().int().positive().safe(),
    permissionVersion: z.number().int().positive().safe(),
    expiresAt: z.iso.datetime({ offset: true }),
    lastSeenAt: z.iso.datetime({ offset: true }),
    lockedAt: z.iso.datetime({ offset: true }).nullable(),
    revokedAt: z.iso.datetime({ offset: true }).nullable(),
    verificationMethod: z.enum(["ONLINE_PIN", "OFFLINE_PIN"]),
    employeeActive: z.boolean().nullable(),
    employeeAssignedToStore: z.boolean().nullable(),
    employeeIsOwner: z.boolean().optional(),
    permissions: z.array(z.string().min(1)).max(128),
    displayName: z.string().min(1),
  }),
  policy: z.object({
    id: z.uuid(), organizationId: z.uuid(), storeId: z.uuid().nullable(),
    mode: posAccessModeSchema, version: z.number().int().positive().safe(),
    permissionVersion: z.number().int().positive().safe(),
    autoLockSeconds: z.number().int().min(60).max(900),
  }),
});
export const posOperatorEndDatabaseSuccessSchema = z.object({
  ok: z.literal(true), sessionId: z.uuid(), state: z.enum(["LOCKED", "REVOKED"]),
});

export type PosOperatorGrantResponse =
  | { ok: true; grant: string; sessionId: string; expiresAt: string; operator: PosOperatorAttribution; policyVersion: number }
  | { ok: false; reason: PosOperatorErrorCode; requestId: string; retryAfterSeconds?: number };

export type PosRequestPrincipal =
  | { kind: "HUMAN_ACCOUNT"; organizationId: string; employeeId: string; permissions: readonly string[] }
  | { kind: "INDIVIDUAL_OPERATOR"; organizationId: string; storeId: string; registerId: string; deviceId: string; sessionId: string; employeeId: string; permissions: readonly string[] }
  | { kind: "SHARED_LOCATION_OPERATOR"; organizationId: string; storeId: string; registerId: string; deviceId: string; sessionId: string; employeeId: null; permissions: readonly string[] };

/** Chooses presentation only; ACCOUNT still requires current account authorization. */
export function stationEntryRoute(policy:Pick<PosStationPolicy,"mode"|"pinRequired">,custodyHeld:boolean):"PIN"|"PIN_RECOVERY"|"ACCOUNT" {
  if(policy.mode!=="INDIVIDUAL_OPERATOR_PIN"||policy.pinRequired!==false)return "PIN";
  return custodyHeld?"PIN_RECOVERY":"ACCOUNT";
}
