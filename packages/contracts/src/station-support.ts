import {z} from 'zod';
import {refundSaleSchema} from '@tindio/contracts/refund';
import {receiptDeliverySchema} from '@tindio/contracts/receipt-delivery';
import {cashMovementSchema} from '@tindio/contracts/shift-control';
import {receiveStockTransferSchema} from '@tindio/contracts/transfer-receipt';
import {receiveStockRequestSchema} from '@tindio/contracts/stock-request-receipt';
import {clockInSchema,clockOutSchema} from '@tindio/contracts/attendance-mutation';

export const stationSupportCandidateSchema=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('refund'),receiptId:z.uuid(),refund:refundSaleSchema.strict()}),
  z.strictObject({kind:z.literal('cash-movement'),movement:cashMovementSchema.strict()}),
]);
export const stationSupportRecoveryCandidateSchema=z.discriminatedUnion('kind',[
 ...stationSupportCandidateSchema.options,
 z.strictObject({kind:z.literal('receipt-delivery'),delivery:receiptDeliverySchema.strict()}),
 z.strictObject({kind:z.literal('transfer-receive'),receipt:receiveStockTransferSchema}),
 z.strictObject({kind:z.literal('stock-request-receive'),receipt:receiveStockRequestSchema}),
]);
export type StationSupportRecoveryCandidate=z.infer<typeof stationSupportRecoveryCandidateSchema>;
export const stationSupportOperationSchema=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('support-outcome'),originalSessionId:z.uuid(),candidate:stationSupportRecoveryCandidateSchema}),
  z.strictObject({action:z.literal('support-cancel'),originalSessionId:z.uuid(),candidate:stationSupportRecoveryCandidateSchema}),
  z.strictObject({action:z.literal('receipt-search'),query:z.string().trim().max(100),beforeReceiptNumber:z.number().int().positive().safe().nullable()}),
  z.strictObject({action:z.literal('receipt-detail'),receiptId:z.uuid()}),
  z.strictObject({action:z.literal('receipt-delivery'),delivery:receiptDeliverySchema.strict()}),
  z.strictObject({action:z.literal('refund'),receiptId:z.uuid(),refund:refundSaleSchema.strict()}),
  z.strictObject({action:z.literal('cash-movement'),movement:cashMovementSchema.strict()}),
  z.strictObject({action:z.literal('transfers')}),
  z.strictObject({action:z.literal('transfer-receive'),receipt:receiveStockTransferSchema}),
  z.strictObject({action:z.literal('stock-request-receive'),receipt:receiveStockRequestSchema}),
  z.strictObject({action:z.literal('attendance-employees')}),
  z.strictObject({action:z.literal('attendance-clock-in'),attendance:clockInSchema.strict()}),
  z.strictObject({action:z.literal('attendance-clock-out'),attendance:clockOutSchema.strict()}),
  z.strictObject({action:z.literal('support-approval-prepare'),candidate:stationSupportCandidateSchema}),
  z.strictObject({action:z.literal('support-approval-status'),requestId:z.uuid(),candidate:stationSupportCandidateSchema}),
  z.strictObject({action:z.literal('support-approval-manager'),requestId:z.uuid(),candidate:stationSupportCandidateSchema,employeeNumber:z.string().trim().min(2).max(32).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),pin:z.string().regex(/^\d{6,12}$/)}),
]);
export type StationSupportOperation=z.infer<typeof stationSupportOperationSchema>;
export function isStationSupportAction(action:string){return stationSupportOperationSchema.options.some(option=>option.shape.action.value===action);}
const money=z.number().int().nonnegative().safe();
const paymentType=z.enum(['CASH','CARD','E_WALLET','BANK_TRANSFER','VOUCHER','OTHER']);
export const stationSupportReceiptSummarySchema=z.object({receipt_id:z.uuid(),sale_id:z.uuid(),receipt_number:money,issued_at:z.string(),store_id:z.uuid(),register_id:z.uuid(),store_name:z.string(),register_name:z.string(),cashier_name:z.string(),total_minor:money,currency_code:z.string(),refund_total_minor:money,refund_count:money,has_refundable_quantity:z.boolean(),payment_methods:z.array(z.object({name:z.string(),type:paymentType}))});
export const stationSupportReceiptDetailSchema=z.object({receipt:z.object({id:z.uuid(),number:money,issuedAt:z.string(),layout:z.json().nullable()}),customerEmail:z.string().nullable(),
  sale:z.object({id:z.uuid(),storeId:z.uuid(),registerId:z.uuid(),currencyCode:z.string(),organizationName:z.string(),storeName:z.string(),registerName:z.string(),cashierName:z.string(),operator:z.object({kind:z.enum(['INDIVIDUAL_OPERATOR','SHARED_LOCATION_OPERATOR','LEGACY_EMPLOYEE','LEGACY_UNATTRIBUTED']),integrity:z.enum(['VERIFIED','LEGACY','BROKEN']),operatorSessionId:z.uuid().nullable(),employeeId:z.uuid().nullable(),label:z.string()}),subtotalMinor:money,discountMinor:money,taxMinor:money,totalMinor:money}),
  items:z.array(z.object({id:z.uuid(),name:z.string(),sku:z.string().nullable(),quantity:z.number().positive(),unit:z.string(),unitPriceMinor:money,lineTotalMinor:money})),
  payments:z.array(z.object({id:z.uuid(),name:z.string(),type:paymentType,amountMinor:money,tenderedMinor:money.nullable(),changeMinor:money.nullable(),referenceNumber:z.string().nullable()})),
  refunds:z.array(z.object({id:z.uuid(),number:money,totalMinor:money,completedAt:z.string(),reason:z.string(),paymentName:z.string().nullable(),paymentReference:z.string().nullable(),items:z.array(z.object({id:z.uuid(),saleItemId:z.uuid(),name:z.string(),quantity:z.number().positive(),unit:z.string(),lineTotalMinor:money}))})),
});
const entry=z.object({id:z.uuid(),employeeId:z.uuid(),employeeName:z.string(),storeId:z.uuid(),storeName:z.string(),clockedInAt:z.string(),clockedOutAt:z.string().nullable().optional()});
export const stationSupportAttendanceResultSchema=z.union([
  z.object({ok:z.literal(true),message:z.string(),entry}),
  z.object({ok:z.literal(false),message:z.string(),code:z.string().optional(),openShift:z.object({id:z.uuid(),registerId:z.uuid(),registerName:z.string(),openedAt:z.string()}).optional()}),
]);
export const stationSupportTransferSchema=z.object({id:z.uuid(),transferNumber:money,stockRequestId:z.uuid().nullable(),sourceStoreId:z.uuid(),sourceStoreName:z.string(),destinationStoreId:z.uuid(),destinationStoreName:z.string(),status:z.enum(['dispatched','partially_received']),note:z.string().nullable(),lines:z.array(z.object({id:z.uuid(),label:z.string(),unit:z.string(),quantity:z.number().nonnegative(),receivedQuantity:z.number().nonnegative(),shortQuantity:z.number().nonnegative()}))});
const base=z.object({ok:z.literal(true),organizationId:z.uuid(),deviceId:z.uuid(),storeId:z.uuid(),registerId:z.uuid(),currentOperatorSessionId:z.uuid(),employeeId:z.uuid()});
export const stationSupportRefundSchema=base.extend({kind:z.literal('REFUND'),operationKey:z.uuid(),receiptId:z.uuid(),saleId:z.uuid(),refundId:z.uuid(),refundNumber:money,totalMinor:money,wasReplayed:z.boolean()});
export const stationSupportCashMovementSchema=base.extend({kind:z.literal('CASH_MOVEMENT'),operationKey:z.uuid(),shiftId:z.uuid(),movementType:z.enum(['PAY_IN','PAY_OUT']),amountMinor:money,reason:z.string(),movementId:z.uuid(),createdAt:z.string(),wasReplayed:z.boolean()});
export const stationSupportDeliverySchema=base.extend({kind:z.literal('DELIVERY'),operationKey:z.uuid(),receiptId:z.uuid(),recipient:z.string().email(),deliveryRequestId:z.uuid(),status:z.string(),wasReplayed:z.boolean()});
export const stationSupportTransferReceivedSchema=base.extend({kind:z.literal('TRANSFER_RECEIVED'),operationKey:z.uuid(),stockTransferId:z.uuid(),receiptId:z.uuid()});
export const stationSupportStockRequestReceivedSchema=base.extend({kind:z.literal('STOCK_REQUEST_RECEIVED'),operationKey:z.uuid(),stockRequestId:z.uuid()});
export const stationSupportOutcomeSchema=base.extend({kind:z.literal('SUPPORT_OUTCOME'),status:z.enum(['UNRESOLVED','COMPLETED','CANCELLED']),operationKind:z.enum(['refund','cash-movement','receipt-delivery','transfer-receive','stock-request-receive']),operationKey:z.uuid(),originalSessionId:z.uuid(),candidate:stationSupportRecoveryCandidateSchema,result:z.union([stationSupportRefundSchema,stationSupportCashMovementSchema,stationSupportDeliverySchema,stationSupportTransferReceivedSchema,stationSupportStockRequestReceivedSchema]).nullable()}).refine(value=>(value.status==='COMPLETED')===(value.result!==null),'Invalid financial outcome');
export const stationSupportResultSchema=z.union([
  stationSupportOutcomeSchema,
  base.extend({kind:z.literal('RECEIPTS'),receipts:z.array(stationSupportReceiptSummarySchema).max(25),hasMore:z.boolean()}),
  base.extend({kind:z.literal('RECEIPT_DETAIL'),detail:stationSupportReceiptDetailSchema}),
  stationSupportDeliverySchema,
  stationSupportRefundSchema,
  stationSupportCashMovementSchema,
  base.extend({kind:z.literal('TRANSFERS'),transfers:z.array(stationSupportTransferSchema)}),
  stationSupportTransferReceivedSchema,
  stationSupportStockRequestReceivedSchema,
  base.extend({kind:z.literal('ATTENDANCE_EMPLOYEES'),employees:z.array(z.object({id:z.uuid(),employeeNumber:z.string(),name:z.string(),pinIsSet:z.boolean(),entry:entry.nullable()}))}),
  base.extend({kind:z.literal('ATTENDANCE'),operationKey:z.uuid(),targetEmployeeId:z.uuid(),direction:z.enum(['IN','OUT']),result:stationSupportAttendanceResultSchema}),
  base.extend({kind:z.literal('SUPPORT_APPROVAL'),operationKey:z.uuid(),operationCode:z.enum(['sales.refund','cash.pay_out']),requestId:z.uuid().nullable(),expiresAt:z.string().nullable(),decision:z.enum(['ALLOWED','DENIED','APPROVAL_REQUIRED','APPROVED','REJECTED','EXPIRED','CONSUMED','CANCELLED']),amountMinor:money,verificationFailed:z.boolean().optional()}),
]);
export type StationSupportResult=z.infer<typeof stationSupportResultSchema>;
