import { z } from "zod";

import { posDeviceCredentialSchema } from "@tindio/contracts/device";

export const POS_OPERATOR_PROTOCOL_VERSION = 1 as const;
export const POS_STATION_BOOTSTRAP_PATH = "/api/pos/v2/station/bootstrap" as const;
export const POS_STATION_OPERATORS_PATH = "/api/pos/v2/station/operators" as const;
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
export const posOperatorGrantRequestSchema = posStationRequestSchema.extend({
  grant: z.string().min(1).max(8192),
});
export const posOperatorRevokeRequestSchema = posOperatorGrantRequestSchema.extend({
  reason: z.enum(["MANUAL_REVOKE", "DEVICE_SECURITY", "ACCOUNT_SECURITY"]),
});

export const posAccessModeSchema = z.enum(["INDIVIDUAL_OPERATOR_PIN", "SHARED_LOCATION_PIN"]);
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
  autoLockSeconds: number;
  lockOnBackground: boolean;
  lockAfterCheckout: boolean;
  offlineUnlockEnabled: boolean;
};

export type PosStationBootstrapResponse =
  | { ok: true; protocolVersion: typeof POS_OPERATOR_PROTOCOL_VERSION; organizationId: string; storeId: string; registerId: string; deviceId: string; deviceName: string; policy: PosStationPolicy; currentOperator: PosOperatorAttribution | null }
  | { ok: false; reason: PosOperatorErrorCode; requestId: string };

export type PosEligibleOperator = { employeeId: string; displayName: string; employeeNumber: string; pinReady: boolean };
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
    autoLockSeconds: z.number().int().positive(),
    lockOnBackground: z.boolean(), lockAfterCheckout: z.boolean(),
    offlineUnlockEnabled: z.boolean(),
  }),
  currentOperator: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("INDIVIDUAL_OPERATOR"), employeeId: z.uuid(), displayName: z.string().min(1) }),
    z.object({ kind: z.literal("SHARED_LOCATION_OPERATOR"), employeeId: z.null(), displayName: z.string().min(1) }),
  ]).nullable(),
});
export const posOperatorListSuccessSchema = z.object({
  ok: z.literal(true),
  operators: z.array(z.object({
    employeeId: z.uuid(), displayName: z.string().min(1),
    employeeNumber: z.string().min(1), pinReady: z.boolean(),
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
