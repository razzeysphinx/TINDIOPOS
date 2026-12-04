import { z } from "zod";

import { posStationRequestSchema } from "@tindio/contracts/station-operator";
import { posStationCashCheckoutRequestSchema } from "@tindio/contracts/station-checkout";

export const POS_OFFLINE_MANIFEST_VERSION = 1 as const;
export const POS_OFFLINE_TRUSTED_TIME_CAPABILITY = "OFFLINE_POST_REBOOT_TRUSTED_TIME_V1" as const;
export const POS_STATION_OFFLINE_MANIFEST_REVALIDATE_PATH = "/api/pos/v2/station/offline-manifest/revalidate" as const;
export const POS_STATION_OFFLINE_CASH_REPLAY_PATH = "/api/pos/v2/station/offline-sales/replay" as const;

export const posOfflineOperationSchema = z.enum([
  "CATALOG_READ",
  "RECEIPT_READ",
  "CASH_SALE_CREATE",
]);

export const posOfflineManifestRequestSchema = posStationRequestSchema.extend({
  grant: z.string().min(1).max(8192),
  verifierId: z.uuid(),
});

export const posOfflineManifestClaimsSchema = z.object({
  version: z.literal(POS_OFFLINE_MANIFEST_VERSION),
  manifestId: z.uuid(),
  organizationId: z.uuid(),
  storeId: z.uuid(),
  registerId: z.uuid(),
  deviceId: z.uuid(),
  operatorKind: z.literal("INDIVIDUAL_OPERATOR"),
  employeeId: z.uuid(),
  displayName: z.string().min(1).max(160),
  policyId: z.uuid(),
  policyVersion: z.number().int().positive().safe(),
  permissionVersion: z.number().int().positive().safe(),
  permissionCodes: z.array(z.string().min(1).max(120)).max(128),
  verifierId: z.uuid(),
  issuedAtSec: z.number().int().nonnegative().safe(),
  expiresAtSec: z.number().int().positive().safe(),
  revocationCheckpoint: z.number().int().nonnegative().safe(),
  trustedTimeCapability: z.literal(POS_OFFLINE_TRUSTED_TIME_CAPABILITY),
  trustedTimeAttestationId: z.string().min(16).max(512),
  trustedTimeMinimumSequence: z.number().int().nonnegative().safe(),
  operations: z.array(posOfflineOperationSchema).min(1).max(3),
}).strict();

export const posOfflineManifestSuccessSchema = z.object({
  ok: z.literal(true),
  manifest: z.string().min(1).max(32_768),
  manifestId: z.uuid(),
  expiresAt: z.iso.datetime({ offset: true }),
  verifierId: z.uuid(),
  keyId: z.string().min(1).max(128),
});

export const posOfflineManifestRevalidateRequestSchema = posStationRequestSchema.extend({
  manifestId: z.uuid(),
  verifierId: z.uuid(),
});

export const posOfflineManifestRevalidationReasonSchema = z.enum([
  "MANIFEST_NOT_CURRENT",
  "MANIFEST_EXPIRED",
  "STATION_CHANGED",
  "POLICY_CHANGED",
  "PERMISSION_CHANGED",
  "OPERATOR_UNAUTHORIZED",
  "TRUST_REVOKED",
  "SESSION_REVOKED",
]);

export const posOfflineManifestRevalidateSuccessSchema = z.discriminatedUnion("state", [
  z.object({
    ok: z.literal(true),
    state: z.literal("CURRENT"),
    manifestId: z.uuid(),
    verifierId: z.uuid(),
    policyVersion: z.number().int().positive().safe(),
    permissionVersion: z.number().int().positive().safe(),
    revocationCheckpoint: z.number().int().positive().safe(),
    expiresAt: z.iso.datetime({ offset: true }),
  }),
  z.object({
    ok: z.literal(true),
    state: z.literal("REVOKE"),
    manifestId: z.uuid(),
    verifierId: z.uuid(),
    reason: posOfflineManifestRevalidationReasonSchema,
  }),
]);

export const posOfflineManifestPreparationSuccessSchema = posOfflineManifestClaimsSchema.extend({
  ok: z.literal(true),
});

const offlineReplayOperatorSchema = z.strictObject({
  manifestId: z.uuid(), verifierId: z.uuid(), employeeId: z.uuid(),
  policyVersion: z.number().int().positive().safe(),
  permissionVersion: z.number().int().positive().safe(),
  revocationCheckpoint: z.number().int().nonnegative().safe(),
  trustedTimeSec: z.number().int().nonnegative().safe(),
  trustedSequence: z.number().int().nonnegative().safe(),
});

export const posOfflineCashReplayRequestSchema = posStationRequestSchema.extend({
  event: z.strictObject({
    eventId: z.uuid(),
    deviceSequence: z.number().int().positive().safe(),
    localReceiptReference: z.string().regex(/^OFF-[A-Z0-9]{6,32}$/),
    createdAt: z.iso.datetime(),
    shiftId: z.uuid(),
    expectedTotalMinor:z.number().int().positive().safe(),
    currencyCode:z.string().regex(/^[A-Z]{3}$/),
    operator: offlineReplayOperatorSchema,
    checkout: posStationCashCheckoutRequestSchema.shape.checkout.refine(
      checkout => checkout.configurationVersion === undefined,
      "Configured carts require online checkout.",
    ),
  }),
}).strict();

export const posOfflineCashReplaySuccessSchema = z.strictObject({
  ok: z.literal(true), state: z.literal("SYNCED"), eventId: z.uuid(),
  deviceSequence: z.number().int().positive().safe(),
  serverCheckpoint: z.number().int().nonnegative().safe(),
  saleId: z.uuid(), receiptId: z.uuid(),
  receiptNumber: z.number().int().positive().safe(),
  wasReplayed: z.boolean(), employeeId: z.uuid(),
  tenderedMinor:z.number().int().positive().safe(),changeMinor:z.number().int().nonnegative().safe(),
  totalMinor:z.number().int().positive().safe(),currencyCode:z.string().regex(/^[A-Z]{3}$/),
});

export type PosOfflineOperation = z.infer<typeof posOfflineOperationSchema>;
export type PosOfflineManifestRequest = z.infer<typeof posOfflineManifestRequestSchema>;
export type PosOfflineManifestClaims = z.infer<typeof posOfflineManifestClaimsSchema>;
export type PosOfflineManifestSuccess = z.infer<typeof posOfflineManifestSuccessSchema>;
export type PosOfflineManifestRevalidateRequest = z.infer<typeof posOfflineManifestRevalidateRequestSchema>;
export type PosOfflineManifestRevalidateSuccess = z.infer<typeof posOfflineManifestRevalidateSuccessSchema>;
export type PosOfflineManifestPreparationSuccess = z.infer<typeof posOfflineManifestPreparationSuccessSchema>;
export type PosOfflineCashReplayRequest = z.infer<typeof posOfflineCashReplayRequestSchema>;
export type PosOfflineCashReplaySuccess = z.infer<typeof posOfflineCashReplaySuccessSchema>;
