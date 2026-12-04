import { z } from "zod";
import { posOperatorGrantRequestSchema } from "@tindio/contracts/station-operator";
import { posStationRequestSchema } from "@tindio/contracts/station-operator";
import { posOfflineCashReplaySuccessSchema } from "@tindio/contracts/station-offline";

// A short outage permit never claims the certified post-reboot capability.
export const STATION_OUTAGE_PERMIT_TYPE = "tindio-pos-outage-permit+jws";
export const STATION_OUTAGE_MAX_SECONDS = 15 * 60;
export const STATION_OUTAGE_MAX_BYTES = 32_768;
export const STATION_OUTAGE_ISSUE_PATH = "/api/pos/v2/station/outage-permit";
export const STATION_OUTAGE_MAX_WORKSPACE_BYTES = 8 * 1024 * 1024;

const money = z.number().int().positive().max(9_999_999_999_999).safe();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const timestamp = z.number().int().nonnegative().safe();

export const stationOutagePermitSchema = z.strictObject({
  version: z.literal(1),
  mode: z.literal("ACTIVE_PROCESS_CASH_OUTAGE"),
  permitId: z.uuid(),
  organizationId: z.uuid(),
  deviceId: z.uuid(),
  storeId: z.uuid(),
  registerId: z.uuid(),
  employeeId: z.uuid(),
  operatorSessionId: z.uuid(),
  operatorKind: z.literal("INDIVIDUAL_OPERATOR"),
  policyId: z.uuid(),
  policyVersion: z.number().int().positive().safe(),
  permissionVersion: z.number().int().positive().safe(),
  permissionCodes: z.array(z.string().min(1).max(120)).max(128),
  shiftId: z.uuid(),
  processNonce: digest,
  workspaceSha256: digest,
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
  inventoryPolicy: z.literal("UNTRACKED_ITEMS_ONLY"),
  paymentKind: z.literal("CASH"),
  issuedAtSec: timestamp,
  expiresAtSec: timestamp,
  operatorGrantExpiresAtSec: timestamp,
  maxSales: z.number().int().positive().max(10_000),
  maxSaleMinor: money,
  maxTotalMinor: money,
}).superRefine((value, context) => {
  if (value.expiresAtSec <= value.issuedAtSec
    || value.expiresAtSec - value.issuedAtSec > STATION_OUTAGE_MAX_SECONDS
    || value.expiresAtSec > value.operatorGrantExpiresAtSec) {
    context.addIssue({ code: "custom", message: "Outage authority exceeds its original session lifetime." });
  }
  if (value.maxSaleMinor > value.maxTotalMinor) {
    context.addIssue({ code: "custom", message: "Per-sale cash exceeds the total allowance." });
  }
  if (!["pos.access", "sales.create", "payments.accept"].every(code => value.permissionCodes.includes(code))) {
    context.addIssue({ code: "custom", message: "Required cashier permissions are missing." });
  }
});

export type StationOutagePermit = z.infer<typeof stationOutagePermitSchema>;
export const STATION_OUTAGE_REPLAY_PATH = "/api/pos/v2/station/outage-sales/replay";
export const STATION_OUTAGE_CLOSE_PATH = "/api/pos/v2/station/outage-permit/close";
export const STATION_OUTAGE_RECOVERY_PATH = "/api/pos/v2/station/outage-permit/recovery";
export const stationOutageRecoveryRequestSchema = posOperatorGrantRequestSchema.extend({ permitId: z.uuid().optional() }).strict();
export const stationOutageRecoverySchema = z.strictObject({
  ok: z.literal(true), permit: stationOutagePermitSchema.nullable(), state: z.enum(["OPEN","CLOSED"]).nullable(),
  usedSales: z.number().int().nonnegative().max(10_000),
  usedTotalMinor: z.number().int().nonnegative().max(9_999_999_999_999).safe(),
  events: z.array(z.strictObject({ eventId: z.uuid(), idempotencyKey: z.uuid(),
    totalMinor: money, state: z.enum(["RECEIVED", "APPLIED", "REVIEW_REQUIRED"]) })).max(10_000),
}).superRefine((v,c) => {
  if ((!v.permit && (v.state !== null || v.usedSales || v.usedTotalMinor || v.events.length))
    || (v.permit && v.state === null)
    || v.usedSales !== v.events.length || v.usedTotalMinor !== v.events.reduce((sum,e) => sum + e.totalMinor,0)
    || new Set(v.events.map(e => e.eventId)).size !== v.events.length
    || new Set(v.events.map(e => e.idempotencyKey)).size !== v.events.length
    || (v.permit && (v.usedSales > v.permit.maxSales || v.usedTotalMinor > v.permit.maxTotalMinor))) {
    c.addIssue({ code: "custom", message: "Unresolved permit inventory." });
  }
});
export const stationOutageEventSchema = z.strictObject({
  version: z.literal(1), mode: z.literal("ACTIVE_PROCESS_CASH_OUTAGE"),
  permitId: z.uuid(), processNonce: digest, elapsedMs: timestamp,
  eventId: z.uuid(), deviceSequence: z.number().int().positive().safe(),
  localReceiptReference: z.string().regex(/^OFF-[A-Z0-9]{6,32}$/),
  createdAt: z.iso.datetime(), employeeId: z.uuid(), shiftId: z.uuid(),
  expectedTotalMinor: money, currencyCode: z.string().regex(/^[A-Z]{3}$/),
  checkout: z.strictObject({
    idempotencyKey: z.uuid(),
    items: z.array(z.strictObject({ productId: z.uuid(), variantId: z.uuid().nullable(),
      quantity: z.number().int().positive().max(9999) })).min(1).max(100),
    cash: z.strictObject({ paymentMethodId: z.uuid(), tenderedMinor: money.max(1_000_000_000_000) }),
  }),
}).superRefine((value, context) => {
  if (value.checkout.cash.tenderedMinor < value.expectedTotalMinor
    || value.elapsedMs >= STATION_OUTAGE_MAX_SECONDS * 1000
    || new Set(value.checkout.items.map(item => item.productId + ":" + item.variantId)).size !== value.checkout.items.length) {
    context.addIssue({ code: "custom", message: "Invalid outage acceptance." });
  }
});
export type StationOutageEvent = z.infer<typeof stationOutageEventSchema>;
export const stationOutageReplayRequestSchema = posStationRequestSchema.extend({ event: stationOutageEventSchema }).strict();
export const stationOutageReplaySuccessSchema = posOfflineCashReplaySuccessSchema.extend({ permitId: z.uuid() }).strict();
export const stationOutageCloseRequestSchema = posOperatorGrantRequestSchema.extend({
  permitId: z.uuid(),
  acceptedEvents: z.array(z.strictObject({ eventId: z.uuid(), idempotencyKey: z.uuid() })).max(10_000),
  acceptedTotalMinor: z.number().int().nonnegative().max(9_999_999_999_999).safe(),
}).strict().superRefine((value, context) => {
  if (new Set(value.acceptedEvents.map(event => event.eventId)).size !== value.acceptedEvents.length
    || new Set(value.acceptedEvents.map(event => event.idempotencyKey)).size !== value.acceptedEvents.length) {
    context.addIssue({ code: "custom", message: "Duplicate outage closure identity." });
  }
});
export const stationOutageCloseSuccessSchema = z.strictObject({
  ok: z.literal(true), state: z.literal("CLOSED"), permitId: z.uuid(),
  acceptedSales: z.number().int().nonnegative().max(10_000),
  acceptedTotalMinor: z.number().int().nonnegative().max(9_999_999_999_999).safe(),
});
export const stationOutageIssueRequestSchema = posOperatorGrantRequestSchema.extend({
  processNonce: digest,
}).strict();
export const stationOutageIssueDatabaseSchema = z.strictObject({
  ok: z.literal(true),
  permit: stationOutagePermitSchema,
  workspaceJson: z.string().min(1).max(STATION_OUTAGE_MAX_WORKSPACE_BYTES),
});
export const stationOutageIssueSuccessSchema = z.strictObject({
  ok: z.literal(true),
  permit: z.string().min(1).max(STATION_OUTAGE_MAX_BYTES),
  permitId: z.uuid(),
  keyId: z.string().min(1).max(128),
  expiresAt: z.iso.datetime({ offset: true }),
  workspaceJson: z.string().min(1).max(STATION_OUTAGE_MAX_WORKSPACE_BYTES),
});
export type StationOutageBinding = Pick<StationOutagePermit,
  "organizationId" | "deviceId" | "storeId" | "registerId" | "employeeId"
  | "operatorSessionId" | "policyId" | "policyVersion" | "permissionVersion"
  | "shiftId" | "processNonce" | "workspaceSha256" | "currencyCode">;

export function stationOutageBindingMatches(permit: StationOutagePermit, expected: StationOutageBinding): boolean {
  return permit.organizationId === expected.organizationId
    && permit.deviceId === expected.deviceId
    && permit.storeId === expected.storeId
    && permit.registerId === expected.registerId
    && permit.employeeId === expected.employeeId
    && permit.operatorSessionId === expected.operatorSessionId
    && permit.policyId === expected.policyId
    && permit.policyVersion === expected.policyVersion
    && permit.permissionVersion === expected.permissionVersion
    && permit.shiftId === expected.shiftId
    && permit.processNonce === expected.processNonce
    && permit.workspaceSha256 === expected.workspaceSha256
    && permit.currencyCode === expected.currencyCode;
}
