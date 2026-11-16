import { z } from "zod";

import { posOperatorGrantRequestSchema, posOperatorKindSchema } from "@tindio/contracts/station-operator";

export const POS_STATION_CASH_CHECKOUT_OUTCOME_PATH =
  "/api/pos/v2/station/checkout/cash/outcome" as const;

export const posStationCashCheckoutOutcomeRequestSchema =
  posOperatorGrantRequestSchema.extend({ idempotencyKey: z.uuid() }).strict();

const base = z.strictObject({
  ok: z.literal(true), organizationId: z.uuid(), storeId: z.uuid(),
  registerId: z.uuid(), deviceId: z.uuid(),
  currentOperatorSessionId: z.uuid(), idempotencyKey: z.uuid(),
});

export const posStationCashCheckoutOutcomeSuccessSchema = z.discriminatedUnion("status", [
  base.extend({ status: z.literal("UNKNOWN") }),
  base.extend({ status: z.literal("CANCELLED"),
    originalOperatorSessionId: z.uuid() }),
  base.extend({
    status: z.literal("COMPLETED"), originalOperatorSessionId: z.uuid(),
    operatorKind: posOperatorKindSchema, employeeId: z.uuid().nullable(),
    saleId: z.uuid(), receiptId: z.uuid(),
    receiptNumber: z.number().int().positive().safe(),
    totalMinor: z.number().int().positive().safe(),
    paymentMethodId: z.uuid(), tenderedMinor: z.number().int().positive().safe(),
    changeMinor: z.number().int().min(0).safe(),
  }),
]);

export type PosStationCashCheckoutOutcome =
  z.infer<typeof posStationCashCheckoutOutcomeSuccessSchema>;
