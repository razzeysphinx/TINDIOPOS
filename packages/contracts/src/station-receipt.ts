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

export const posStationReceiptDetailSchema = z.object({
  receipt: z.object({ id: z.uuid(), number: z.number().int().positive().safe() }),
  sale: z.object({ id: z.uuid(), storeId: z.uuid(), registerId: z.uuid(),
    currencyCode: z.string().regex(/^[A-Z]{3}$/), cashierName: z.string().min(1),
    operator: z.object({
      kind: z.enum(["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR", "LEGACY_EMPLOYEE", "LEGACY_UNATTRIBUTED"]),
      integrity: z.enum(["VERIFIED", "LEGACY", "BROKEN"]),
      operatorSessionId: z.uuid().nullable(), employeeId: z.uuid().nullable(), label: z.string().min(1),
    }),
    subtotalMinor:z.number().int().nonnegative().safe().optional(),discountMinor:z.number().int().nonnegative().safe().optional(),taxMinor:z.number().int().nonnegative().safe().optional(),taxIsInclusive:z.boolean().optional(),
    totalMinor: z.number().int().nonnegative().safe() }),
  items: z.array(z.object({ id: z.uuid(), name: z.string(), modifiers:z.array(z.string()).max(50).optional(), quantity: z.number().positive(),
    lineTotalMinor: z.number().int().safe() })),
  payments: z.array(z.object({ id: z.uuid(), name: z.string(), amountMinor: z.number().int().safe(),
    tenderedMinor: z.number().int().safe().nullable(), changeMinor: z.number().int().safe().nullable() })),
});
export type PosStationReceiptDetail = z.infer<typeof posStationReceiptDetailSchema>;

// An in-memory review reference is not a receipt or an authorization grant.
// Receipt content must still be fetched and checked against the original sale.
export type StationReceiptReference = {
  receiptId: string; saleId: string; receiptNumber: number; totalMinor: number;
  changeMinor: number; storeId: string; registerId: string; originalSessionId: string | null;
  operatorKind: "INDIVIDUAL_OPERATOR" | "SHARED_LOCATION_OPERATOR";
  employeeId: string | null; currencyCode?: string | null;
};
export function rememberStationReceipt(previous: StationReceiptReference[], next: StationReceiptReference) {
  return [next, ...previous.filter(item => item.receiptId !== next.receiptId)].slice(0, 20);
}
export const POS_STATION_RECEIPT_REVIEW_HELP = "Recent receipts from this unlock session. This is not the full business receipt history. Receipt details require an online permission check.";

export function stationReceiptMatchesCheckout(detail: PosStationReceiptDetail, expected: {
  receiptId: string; saleId: string; receiptNumber: number; totalMinor: number;
  storeId: string; registerId: string; originalSessionId: string | null;
  operatorKind: "INDIVIDUAL_OPERATOR" | "SHARED_LOCATION_OPERATOR";
  employeeId: string | null; currencyCode?: string | null;
}): boolean {
  return detail.receipt.id === expected.receiptId && detail.receipt.number === expected.receiptNumber
    && detail.sale.id === expected.saleId && detail.sale.totalMinor === expected.totalMinor
    && detail.sale.storeId === expected.storeId && detail.sale.registerId === expected.registerId
    && !!expected.originalSessionId && detail.sale.operator.operatorSessionId === expected.originalSessionId
    && detail.sale.operator.integrity === "VERIFIED" && detail.sale.operator.kind === expected.operatorKind
    && detail.sale.operator.employeeId === expected.employeeId
    && (!expected.currencyCode || detail.sale.currencyCode === expected.currencyCode);
}
