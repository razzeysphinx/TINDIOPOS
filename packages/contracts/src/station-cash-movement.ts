import { z } from "zod";

import { posOperatorGrantRequestSchema } from "@tindio/contracts/station-operator";

export const POS_STATION_CASH_PAY_IN_PATH = "/api/pos/v2/station/shifts/pay-in" as const;

// A station may only add cash to its own open drawer. Payouts retain the
// account-linked approval path until manager step-up is implemented.
export const posStationCashPayInRequestSchema = posOperatorGrantRequestSchema.extend({
  payIn: z.strictObject({
    shiftId: z.uuid(),
    amountMinor: z.number().int().positive().safe().max(1_000_000_000_000),
    reason: z.string().trim().min(2).max(500),
    idempotencyKey: z.uuid(),
  }),
}).strict();

export const posStationCashPayInDatabaseSuccessSchema = z.object({
  ok: z.literal(true), movementId: z.uuid(), createdAt: z.iso.datetime({ offset: true }),
  wasReplayed: z.boolean(), organizationId: z.uuid(), storeId: z.uuid(),
  registerId: z.uuid(), deviceId: z.uuid(), shiftId: z.uuid(),
  operatorSessionId: z.uuid(), employeeId: z.uuid(),
  amountMinor: z.number().int().positive().safe(),
});
