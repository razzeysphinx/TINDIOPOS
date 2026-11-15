import { z } from "zod";

import { posOperatorGrantRequestSchema, posOperatorKindSchema } from "@tindio/contracts/station-operator";

export const POS_STATION_CASH_CHECKOUT_PATH = "/api/pos/v2/station/checkout/cash" as const;

const cashItemSchema = z.strictObject({
  productId: z.uuid(),
  variantId: z.uuid().nullable(),
  quantity: z.number().int().min(1).max(10_000),
});

export const posStationCashCheckoutRequestSchema = posOperatorGrantRequestSchema.extend({
  checkout: z.strictObject({
    idempotencyKey: z.uuid(),
    items: z.array(cashItemSchema).min(1).max(100),
    cash: z.strictObject({
      paymentMethodId: z.uuid(),
      tenderedMinor: z.number().int().positive().safe().max(1_000_000_000_000),
    }),
  }).superRefine((checkout, context) => {
    const keys = checkout.items.map((item) => `${item.productId}:${item.variantId ?? "simple"}`);
    if (new Set(keys).size !== keys.length) {
      context.addIssue({ code: "custom", path: ["items"], message: "Duplicate cart item" });
    }
  }),
}).strict();

export type PosStationCashCheckoutRequest = z.infer<typeof posStationCashCheckoutRequestSchema>;

export const posStationCashCheckoutSuccessSchema = z.strictObject({
  ok: z.literal(true), saleId: z.uuid(), receiptId: z.uuid(),
  receiptNumber: z.number().int().positive().safe(),
  totalMinor: z.number().int().positive().safe(),
  changeMinor: z.number().int().min(0).safe(),
  wasReplayed: z.boolean(),
  operator: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("INDIVIDUAL_OPERATOR"),
      employeeId: z.uuid(), sessionId: z.uuid() }),
    z.strictObject({ kind: z.literal("SHARED_LOCATION_OPERATOR"),
      employeeId: z.null(), sessionId: z.uuid() }),
  ]),
});
export type PosStationCashCheckoutSuccess =
  z.infer<typeof posStationCashCheckoutSuccessSchema>;

// The database must derive all actor fields and payment type from rows it locks.
// These fields let the HTTP boundary detect a malformed or cross-scope result.
export const posStationCashCheckoutDatabaseSuccessSchema = z.object({
  ok: z.literal(true),
  saleId: z.uuid(),
  receiptId: z.uuid(),
  receiptNumber: z.number().int().positive().safe(),
  totalMinor: z.number().int().positive().safe(),
  changeMinor: z.number().int().min(0).safe(),
  wasReplayed: z.boolean(),
  organizationId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(),
  deviceId: z.uuid(), operatorSessionId: z.uuid(),
  operatorKind: posOperatorKindSchema,
  employeeId: z.uuid().nullable(),
  paymentMethodId: z.uuid(),
  paymentType: z.literal("CASH"),
});
