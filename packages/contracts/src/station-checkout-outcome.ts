import { z } from "zod";

import { posOperatorGrantRequestSchema, posOperatorKindSchema } from "@tindio/contracts/station-operator";

export const POS_STATION_CASH_CHECKOUT_OUTCOME_PATH =
  "/api/pos/v2/station/checkout/cash/outcome" as const;

// Transport failure is not proof that checkout failed. Keep the original intent
// and look up its outcome; this wording never grants permission to resubmit.
export const POS_STATION_CHECKOUT_UNCONFIRMED_MESSAGE =
  "The payment result is unconfirmed. Check the original sale outcome before taking another payment.";
export const POS_STATION_CHECKOUT_UNKNOWN_MESSAGE =
  "The sale outcome is still unknown. Do not take another payment. Check the original sale outcome again or ask an authorized manager to reconcile it.";

// Saved checkout presentation must not adopt a later catalogue's currency.
// Older records have no currency evidence; show their exact stored units.
export function formatStationCashMinor(minor: number, currencyCode?: string | null): string {
  return currencyCode && /^[A-Z]{3}$/.test(currencyCode)
    ? `${currencyCode} ${(minor / 100).toFixed(2)}`
    : `${minor} minor units (currency unavailable)`;
}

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
