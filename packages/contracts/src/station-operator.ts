import { z } from "zod";

import { posDeviceCredentialSchema } from "./device.js";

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
  device: posDeviceCredentialSchema,
});
export const posEmployeeUnlockRequestSchema = posStationRequestSchema.extend({
  employeeId: z.uuid(),
  pin: z.string().regex(/^[0-9]{4,12}$/),
});
export const posSharedUnlockRequestSchema = posStationRequestSchema.extend({
  pin: z.string().regex(/^[0-9]{4,12}$/),
});
export const posOperatorGrantRequestSchema = posStationRequestSchema.extend({
  grant: z.string().min(1).max(8192),
});
export const posOperatorRevokeRequestSchema = posStationRequestSchema.extend({
  sessionId: z.uuid(),
  reason: z.string().trim().min(2).max(100),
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
  | { ok: true; protocolVersion: typeof POS_OPERATOR_PROTOCOL_VERSION; organizationId: string; storeId: string; registerId: string; deviceId: string; policy: PosStationPolicy; currentOperator: PosOperatorAttribution | null }
  | { ok: false; reason: PosOperatorErrorCode; requestId: string };

export type PosEligibleOperator = { employeeId: string; displayName: string; employeeNumber: string; pinReady: boolean };
export type PosOperatorListResponse =
  | { ok: true; operators: PosEligibleOperator[] }
  | { ok: false; reason: PosOperatorErrorCode; requestId: string };

export type PosOperatorGrantResponse =
  | { ok: true; grant: string; sessionId: string; expiresAt: string; operator: PosOperatorAttribution; policyVersion: number }
  | { ok: false; reason: PosOperatorErrorCode; requestId: string; retryAfterSeconds?: number };

export type PosRequestPrincipal =
  | { kind: "HUMAN_ACCOUNT"; organizationId: string; employeeId: string; permissions: readonly string[] }
  | { kind: "INDIVIDUAL_OPERATOR"; organizationId: string; storeId: string; registerId: string; deviceId: string; sessionId: string; employeeId: string; permissions: readonly string[] }
  | { kind: "SHARED_LOCATION_OPERATOR"; organizationId: string; storeId: string; registerId: string; deviceId: string; sessionId: string; employeeId: null; permissions: readonly string[] };
