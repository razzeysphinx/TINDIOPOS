import {z} from 'zod';
import {posOperatorGrantRequestSchema} from '@tindio/contracts/station-operator';
import {checkoutSaleSchema,confirmedAccountCheckoutSchema} from '@tindio/contracts/checkout';
import {createCustomerSchema} from '@tindio/contracts/customer-creation';
import {saveOpenTicketSchema,openTicketCartLineSchema} from '@tindio/contracts/open-ticket-save';
import {splitOpenTicketSchema} from '@tindio/contracts/open-ticket-split';
import {mergeOpenTicketsSchema} from '@tindio/contracts/open-ticket-merge';
import {moveOpenTicketLinesSchema} from '@tindio/contracts/open-ticket-move-lines';
import {stationSupportOperationSchema,stationSupportResultSchema} from '@tindio/contracts/station-support';

export const POS_STATION_WORKSPACE_PATH='/api/pos/v2/station/workspace';
// Store/register remain in canonical inputs and must exactly match the verified station.
const checkout=checkoutSaleSchema.refine(value=>value.discountApproval!==undefined,'Confirm the quoted total before payment.');
export const stationWorkspaceOperationSchema=z.discriminatedUnion('action',[
  ...stationSupportOperationSchema.options,
  z.strictObject({action:z.literal('reference')}),
  z.strictObject({action:z.literal('customers'),query:z.string().trim().max(100)}),
  z.strictObject({action:z.literal('customer-create'),customer:createCustomerSchema.strict()}),
  z.strictObject({action:z.literal('tickets')}),
  z.strictObject({action:z.literal('ticket-save'),ticket:saveOpenTicketSchema.omit({device:true}).strict()}),
  z.strictObject({action:z.literal('ticket-cancel'),ticketId:z.uuid()}),
  z.strictObject({action:z.literal('ticket-split'),ticket:splitOpenTicketSchema.omit({device:true}).strict()}),
  z.strictObject({action:z.literal('ticket-merge'),ticket:mergeOpenTicketsSchema.omit({device:true}).strict()}),
  z.strictObject({action:z.literal('ticket-move-lines'),ticket:moveOpenTicketLinesSchema.omit({device:true}).strict()}),
  ...(['checkout','checkout-outcome','checkout-cancel'] as const).map(action=>z.strictObject({action:z.literal(action),originalSessionId:z.uuid(),checkout})),
  z.strictObject({action:z.literal('approval-prepare'),checkout}),
  z.strictObject({action:z.literal('approval-status'),requestId:z.uuid(),checkout}),
  z.strictObject({action:z.literal('approval-manager'),requestId:z.uuid(),checkout,employeeNumber:z.string().trim().min(2).max(32).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),pin:z.string().regex(/^\d{6,12}$/)}),
]);
export type StationWorkspaceOperation=z.infer<typeof stationWorkspaceOperationSchema>;
export const stationWorkspaceRequestSchema=posOperatorGrantRequestSchema.extend({operation:stationWorkspaceOperationSchema}).strict();
export type StationWorkspaceRequest=z.infer<typeof stationWorkspaceRequestSchema>;
export const stationWorkspaceCustomerSchema=z.object({id:z.uuid(),customerNumber:z.number().int().nonnegative().safe(),loyaltyCardCode:z.string(),fullName:z.string(),phone:z.string().nullable(),email:z.string().nullable(),loyaltyPoints:z.number().int().safe()});
export const stationWorkspaceTicketSchema=z.object({id:z.uuid(),label:z.string(),note:z.string().nullable(),customer:stationWorkspaceCustomerSchema.nullable(),diningOptionId:z.uuid().nullable(),assignedEmployeeId:z.uuid().nullable(),cart:z.array(openTicketCartLineSchema).min(1).max(100),updatedAt:z.string()});
const base=z.object({ok:z.literal(true),organizationId:z.uuid(),deviceId:z.uuid(),storeId:z.uuid(),registerId:z.uuid(),currentOperatorSessionId:z.uuid(),employeeId:z.uuid()});
export const stationWorkspaceReferenceSchema=base.extend({kind:z.literal('REFERENCE'),permissions:z.array(z.string()),features:z.record(z.string(),z.boolean()),
  diningOptions:z.array(z.object({id:z.uuid(),name:z.string(),isDefault:z.boolean()})),
  ticketTemplates:z.array(z.object({id:z.uuid(),label:z.string(),note:z.string().nullable(),diningOptionId:z.uuid().nullable()})),
  ticketAssignees:z.array(z.object({id:z.uuid(),fullName:z.string()})),
  loyaltyProgram:z.object({isEnabled:z.boolean(),earnSpendMinor:z.number().int().positive(),earnPoints:z.number().int().positive(),redemptionValueMinor:z.number().int().positive(),minimumRedemptionPoints:z.number().int().nonnegative()}).nullable(),
  paymentMethods:z.array(z.object({id:z.uuid(),storeId:z.uuid(),offlinePolicy:z.enum(['disabled','cash','manual_external']),sortOrder:z.number().int(),name:z.string(),code:z.string(),type:z.enum(['CASH','CARD','E_WALLET','BANK_TRANSFER','VOUCHER','OTHER']),requiresReference:z.boolean()})),
});
export const stationWorkspaceCheckoutSchema=base.extend({kind:z.literal('CHECKOUT'),originalSessionId:z.uuid(),checkoutKey:z.uuid(),status:z.enum(['UNRESOLVED','COMPLETED','CANCELLED']),result:confirmedAccountCheckoutSchema.nullable()}).superRefine((value,ctx)=>{
  if((value.status==='COMPLETED')!==(value.result!==null))ctx.addIssue({code:'custom',message:'Invalid checkout outcome.'});
});
export const stationWorkspaceApprovalSchema=base.extend({kind:z.literal('APPROVAL'),originalSessionId:z.uuid(),checkoutKey:z.uuid(),requestId:z.uuid().nullable(),decision:z.enum(['ALLOWED','DENIED','APPROVAL_REQUIRED','APPROVED','REJECTED','EXPIRED','CONSUMED','CANCELLED']),verificationFailed:z.boolean().optional(),quote:z.object({subtotalMinor:z.number().int().nonnegative().safe(),discountMinor:z.number().int().nonnegative().safe(),taxMinor:z.number().int().nonnegative().safe(),totalMinor:z.number().int().positive().safe(),taxInclusive:z.boolean(),currencyCode:z.string()})});
export const stationWorkspaceResultSchema=z.union([
  stationSupportResultSchema,
  stationWorkspaceReferenceSchema,
  base.extend({kind:z.literal('CUSTOMERS'),customers:z.array(stationWorkspaceCustomerSchema).max(20)}),
  base.extend({kind:z.literal('CUSTOMER_CREATED'),customer:stationWorkspaceCustomerSchema}),
  base.extend({kind:z.literal('TICKETS'),tickets:z.array(stationWorkspaceTicketSchema)}),
  base.extend({kind:z.literal('TICKET_CHANGED'),ticketId:z.uuid().nullable()}),
  stationWorkspaceCheckoutSchema,stationWorkspaceApprovalSchema,
]);
export type StationWorkspaceResult=z.infer<typeof stationWorkspaceResultSchema>;
