import {posStationCashCheckoutRequestSchema,type PosStationCashCheckoutRequest} from "@tindio/contracts/station-checkout";
import { z } from "zod";
import { posOperatorGrantRequestSchema } from "@tindio/contracts/station-operator";
import { posStationCashPayInRequestSchema } from "@tindio/contracts/station-cash-movement";
export const POS_STATION_OPERATIONS_PATH = "/api/pos/v2/station/operations";
export const stationPayInPayloadSchema = posStationCashPayInRequestSchema.shape.payIn.extend({ originalSessionId: z.uuid() });
export type StationPayInPayload = z.infer<typeof stationPayInPayloadSchema>;
const cursor = z.strictObject({ issuedAt: z.iso.datetime({ offset: true }), receiptId: z.uuid() });
export const stationOperationSchema = z.discriminatedUnion("action", [
    z.strictObject({action:z.literal('approval-prepare'),checkout:posStationCashCheckoutRequestSchema.shape.checkout}),
    z.strictObject({action:z.literal('approval-status'),requestId:z.uuid(),checkout:posStationCashCheckoutRequestSchema.shape.checkout}),
    z.strictObject({action:z.literal('approval-manager'),requestId:z.uuid(),checkout:posStationCashCheckoutRequestSchema.shape.checkout,employeeNumber:z.string().trim().min(2).max(32).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),pin:z.string().regex(/^\d{6,12}$/)}),
    z.strictObject({ action: z.literal("capabilities") }),
    z.strictObject({ action: z.literal("receipt-history"), search: z.string().trim().regex(/^\d{0,18}$/), cursor: cursor.nullable() }),
    ...(["pay-in", "pay-in-outcome", "pay-in-cancel"] as const).map(action => z.strictObject({ action: z.literal(action), payIn: stationPayInPayloadSchema })),
]);
export type StationOperation = z.infer<typeof stationOperationSchema>;
export const stationOperationRequestSchema = posOperatorGrantRequestSchema.extend({ operation: stationOperationSchema }).strict();
const base = z.object({ ok: z.literal(true), organizationId: z.uuid(), deviceId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(), currentOperatorSessionId: z.uuid() });
export const stationHistoryItemSchema = z.object({ receiptId: z.uuid(), saleId: z.uuid(), receiptNumber: z.number().int().positive().safe(),
    totalMinor: z.number().int().nonnegative().safe(), currencyCode: z.string().regex(/^[A-Z]{3}$/), issuedAt: z.iso.datetime({ offset: true }),
    originalSessionId: z.uuid(), operatorKind: z.enum(["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR"]), employeeId: z.uuid().nullable(), storeId: z.uuid(), registerId: z.uuid() });
export type StationHistoryItem = z.infer<typeof stationHistoryItemSchema>;
export const stationHistorySchema = base.extend({ kind: z.literal("RECEIPT_HISTORY"), items: z.array(stationHistoryItemSchema).max(20), nextCursor: cursor.nullable() });
export type StationHistory = z.infer<typeof stationHistorySchema>;
export const stationPayInOutcomeSchema = base.extend({ kind: z.literal("PAY_IN_OUTCOME"), status: z.enum(["UNRESOLVED", "COMPLETED", "CANCELLED"]),
    payIn: stationPayInPayloadSchema, employeeId: z.uuid(), movementId: z.uuid().nullable(), createdAt: z.iso.datetime({ offset: true }).nullable() })
    .refine(value => value.status === "COMPLETED" ? value.movementId !== null && value.createdAt !== null : value.movementId === null && value.createdAt === null, "Invalid cash outcome");
export type StationPayInOutcome = z.infer<typeof stationPayInOutcomeSchema>;
export const stationCapabilitiesSchema = base.extend({ kind: z.literal("CAPABILITIES"), cashPayIn: z.boolean(), receiptHistory: z.boolean() });
export const stationDiscountApprovalSchema=base.extend({kind:z.literal('DISCOUNT_APPROVAL'),employeeId:z.uuid(),originalSessionId:z.uuid(),checkoutKey:z.uuid(),requestId:z.uuid().nullable(),decision:z.enum(['ALLOWED','DENIED','APPROVAL_REQUIRED','APPROVED','REJECTED','EXPIRED','CONSUMED','CANCELLED']),verificationFailed:z.boolean().optional(),quote:z.object({subtotalMinor:z.number().int().nonnegative().safe(),discountMinor:z.number().int().nonnegative().safe(),taxMinor:z.number().int().nonnegative().safe(),totalMinor:z.number().int().positive().safe(),taxInclusive:z.boolean(),currencyCode:z.string().regex(/^[A-Z]{3}$/)})});
export type StationDiscountApproval=z.infer<typeof stationDiscountApprovalSchema>;
export function stationApprovalMatchesCheckout(value:StationDiscountApproval,checkout:PosStationCashCheckoutRequest['checkout']){return value.checkoutKey===checkout.idempotencyKey&&value.quote.totalMinor===checkout.expectedTotalMinor;}
export const stationOperationResultSchema = z.union([stationCapabilitiesSchema, stationHistorySchema, stationPayInOutcomeSchema,stationDiscountApprovalSchema]);
export type StationOperationResult = z.infer<typeof stationOperationResultSchema>;
export const stationPayInIntentSchema = z.object({ organizationId: z.uuid(), deviceId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(), employeeId: z.uuid(),
    currencyCode: z.string().regex(/^[A-Z]{3}$/).nullable(), payIn: stationPayInPayloadSchema,
    state: z.enum(["PENDING", "COMPLETED", "CANCELLED"]), result: stationPayInOutcomeSchema.nullable() }).superRefine((intent, context) => {
    if (intent.state === "PENDING" ? intent.result !== null : !intent.result || intent.result.status !== intent.state || !stationPayInMatches(intent, intent.result))
        context.addIssue({ code: "custom", message: "Saved cash movement requires review." });
});
export type StationPayInIntent = z.infer<typeof stationPayInIntentSchema>;
export function stationPayInMatches(intent: {
    organizationId: string;
    deviceId: string;
    storeId: string;
    registerId: string;
    employeeId: string;
    payIn: StationPayInPayload;
}, outcome: StationPayInOutcome) {
    return ["organizationId", "deviceId", "storeId", "registerId", "employeeId"].every(key => intent[key as keyof typeof intent] === outcome[key as keyof typeof outcome])
        && ["originalSessionId", "shiftId", "amountMinor", "reason", "idempotencyKey"].every(key => intent.payIn[key as keyof StationPayInPayload] === outcome.payIn[key as keyof StationPayInPayload]);
}
export const STATION_PAY_IN_RECOVERY_HELP = "This cash addition is saved on this device. Check its original outcome before adding cash again. Cancellation only closes an unrecorded request; it never reverses recorded cash.";
export type StationPayInStore = {
    read: () => Promise<StationPayInIntent | null>;
    reserve: (intent: StationPayInIntent) => Promise<void>;
    settle: (key: string, result: StationPayInOutcome) => Promise<void>;
    acknowledge: (key: string, employeeId: string) => Promise<void>;
};
export function assertStationPayInOwner(intent: StationPayInIntent, actor: {
    organizationId: string;
    deviceId: string;
    storeId: string;
    registerId: string;
    employeeId: string | null;
}) {
    if (["organizationId", "deviceId", "storeId", "registerId", "employeeId"].some(key => intent[key as keyof StationPayInIntent] !== actor[key as keyof typeof actor]))
        throw new Error("A saved cash addition belongs to another operator or station. Its original operator must recover it.");
}
export async function recoverStationPayIn(store: StationPayInStore, send: (operation: StationOperation) => Promise<StationOperationResult>, action: "pay-in" | "pay-in-outcome" | "pay-in-cancel") {
    const intent = await store.read();
    if (!intent)
        throw new Error("Saved cash addition is unavailable.");
    const outcome = stationPayInOutcomeSchema.parse(await send({ action, payIn: intent.payIn }));
    if (!stationPayInMatches(intent, outcome))
        throw new Error("Cash addition outcome does not match. Keep it for review.");
    if (outcome.status !== "UNRESOLVED")
        await store.settle(intent.payIn.idempotencyKey, outcome);
    return store.read();
}
