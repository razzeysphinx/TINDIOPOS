import { z } from "zod";
import { posOperatorGrantRequestSchema, posOperatorKindSchema }
  from "@tindio/contracts/station-operator";

export const POS_STATION_RECEIPT_DETAIL_PATH = "/api/pos/v2/station/receipts/detail" as const;
export const posStationReceiptRequestSchema = posOperatorGrantRequestSchema
  .extend({ receiptId: z.uuid() }).strict();
export const posStationReceiptDatabaseSuccessSchema = z.object({
  ok: z.literal(true), organizationId: z.uuid(), storeId: z.uuid(),
  registerId: z.uuid(), deviceId: z.uuid(), operatorSessionId: z.uuid(),
  operatorKind: posOperatorKindSchema, employeeId: z.uuid().nullable(),
  receiptId: z.uuid(), detail: z.unknown(),
});
