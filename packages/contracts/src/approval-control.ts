import { z } from "zod";
import {checkoutSaleSchema,confirmedAccountCheckoutSchema,isConfirmedAccountCheckout,toAccountCheckoutRpcArguments,type CheckoutSaleValues} from "@tindio/contracts/checkout";

export const POS_APPROVAL_REQUEST_PATH = "/api/pos/v2/approvals/request" as const;
export const POS_APPROVAL_DETAIL_PATH_PATTERN = /^\/api\/pos\/v2\/approvals\/([^/]+)\/?$/;
export const POS_APPROVAL_APPROVE_PATH_PATTERN = /^\/api\/pos\/v2\/approvals\/([^/]+)\/approve\/?$/;
export const POS_APPROVAL_REQUEST_RPC = "request_manager_approval" as const;
export const POS_APPROVAL_APPROVE_RPC = "approve_manager_approval" as const;

export const POS_APPROVAL_REQUEST_INVALID_MESSAGE = "Check the operation details and reason." as const;
export const POS_APPROVAL_REQUEST_UNAVAILABLE_MESSAGE = "TINDIO could not evaluate the approval rule." as const;
export const POS_APPROVAL_DENIED_MESSAGE = "This operation is denied by the approval rule." as const;
export const POS_APPROVAL_APPROVE_INVALID_MESSAGE = "Enter a valid manager employee number and 6–12 digit PIN." as const;
export const POS_APPROVAL_APPROVE_UNAVAILABLE_MESSAGE = "TINDIO could not record this manager approval." as const;
export const POS_APPROVAL_MANAGER_VERIFICATION_MESSAGE = "Manager verification failed, is unavailable, or is temporarily locked." as const;
export const POS_APPROVAL_RECORDED_MESSAGE = "Manager approval recorded. Complete the operation now." as const;
export const POS_APPROVAL_STATUS_INVALID_MESSAGE = "This approval request is invalid." as const;
export const POS_APPROVAL_STATUS_UNAVAILABLE_MESSAGE = "This approval request is no longer available." as const;
export const POS_APPROVAL_ACTION_UNAUTHORIZED_MESSAGE = "You are not authorized to perform this approval action." as const;

export const approvalOperationSchema = z.enum(["sales.refund", "cash.pay_out", "inventory.adjust", "discounts.apply"]);
export const approvalPayloadSchema = z.object({}).catchall(z.unknown());
export const requestManagerApprovalSchema = z.object({
  operationCode: approvalOperationSchema,
  reason: z.string().trim().min(2, "Enter a reason.").max(500),
  payload: approvalPayloadSchema,
});
export const approveManagerApprovalSchema = z.object({
  approvalRequestId: z.uuid(),
  employeeNumber: z.string().trim().min(2).max(32)
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, "Enter a valid employee number.")
    .transform((value) => value.toUpperCase()),
  pin: z.string().regex(/^\d{6,12}$/, "Use a 6–12 digit PIN."),
});
export const approvalStatusSchema = approveManagerApprovalSchema.pick({ approvalRequestId: true });

export type ApprovalOperation = z.infer<typeof approvalOperationSchema>;
export type RequestManagerApprovalValues = z.infer<typeof requestManagerApprovalSchema>;
export type ApproveManagerApprovalValues = z.infer<typeof approveManagerApprovalSchema>;
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED" | "CONSUMED" | "CANCELLED";
export type ApprovalPreparationResult =
  | { ok: true; decision: "ALLOWED"; message: string; data: { approvalRequestId: null; expiresAt: null } }
  | { ok: true; decision: "APPROVAL_REQUIRED"; message: string; data: { approvalRequestId: string; expiresAt: string } }
  | { ok: false; decision: "DENIED"; message: string };
export type ApprovalActionResult = { ok: true; message: string } | { ok: false; message: string };
export type ApprovalStatusResult = { ok: true; status: ApprovalStatus; expiresAt: string } | { ok: false; message: string };

export const discountApprovalReviewSchema=z.object({ok:z.literal(true),checkoutKey:z.uuid(),requestId:z.uuid().nullable(),decision:z.enum(['ALLOWED','DENIED','APPROVAL_REQUIRED','APPROVED','REJECTED','EXPIRED','CONSUMED','CANCELLED']),verificationFailed:z.boolean().optional(),quote:z.object({subtotalMinor:z.number().int().nonnegative(),discountMinor:z.number().int().nonnegative(),taxMinor:z.number().int().nonnegative(),totalMinor:z.number().int().positive(),taxInclusive:z.boolean(),currencyCode:z.string().length(3)})}).passthrough();
export type DiscountApprovalReview=z.infer<typeof discountApprovalReviewSchema>;
export const discountApprovalCommandSchema=z.discriminatedUnion('action',[
 z.strictObject({action:z.literal('approval-prepare')}),
 z.strictObject({action:z.literal('approval-status'),requestId:z.uuid()}),
 z.strictObject({action:z.literal('approval-manager'),requestId:z.uuid(),employeeNumber:z.string().trim().min(2).max(32).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),pin:z.string().regex(/^\d{6,12}$/)})
]);
export type DiscountApprovalCommand=z.infer<typeof discountApprovalCommandSchema>;
export const accountDiscountApprovalInputSchema=z.strictObject({accountDiscountAction:discountApprovalCommandSchema,checkout:checkoutSaleSchema}).superRefine((value,ctx)=>{if(!value.checkout.discountId||!value.checkout.discountApproval||value.checkout.discountApproval.requestId!==null)ctx.addIssue({code:'custom',message:'An unapproved discounted checkout candidate is required.'});});
export function discountApprovalMatchesCheckout(review:DiscountApprovalReview,key:string,total:number){return review.checkoutKey===key&&review.quote.totalMinor===total;}

export const accountCheckoutResolutionInputSchema=z.strictObject({accountCheckoutResolution:z.enum(['check','cancel']),checkout:checkoutSaleSchema}).refine(v=>!!v.checkout.discountApproval&&!!v.checkout.discountId,'A saved discounted checkout is required.');
const resolutionScope={ok:z.literal(true),organizationId:z.uuid(),employeeId:z.uuid(),checkoutKey:z.uuid(),storeId:z.uuid(),registerId:z.uuid(),expectedTotalMinor:z.number().int().positive(),approvalRequestId:z.uuid().nullable()};
export const accountCheckoutResolutionSchema=z.discriminatedUnion('decision',[
 z.object({...resolutionScope,decision:z.literal('COMPLETED'),checkoutResult:confirmedAccountCheckoutSchema}),
 z.object({...resolutionScope,decision:z.literal('CANCELLED')}),
 z.object({...resolutionScope,decision:z.literal('UNRESOLVED')})
]);
export type AccountCheckoutResolution=z.infer<typeof accountCheckoutResolutionSchema>;
export function accountCheckoutResolutionMatches(value:unknown,organizationId:string,checkout:CheckoutSaleValues,employeeId?:string):value is AccountCheckoutResolution{
 const parsed=accountCheckoutResolutionSchema.safeParse(value);if(!parsed.success||!checkout.discountApproval)return false;const r=parsed.data;
 return r.organizationId===organizationId&&(!employeeId||r.employeeId===employeeId)&&r.checkoutKey===checkout.idempotencyKey&&r.storeId===checkout.storeId&&r.registerId===checkout.registerId&&r.expectedTotalMinor===checkout.discountApproval.expectedTotalMinor&&r.approvalRequestId===checkout.discountApproval.requestId&&(r.decision!=='COMPLETED'||isConfirmedAccountCheckout(r.checkoutResult,checkout));
}
export function toAccountCheckoutResolutionRpcArguments(organizationId:string,input:z.infer<typeof accountCheckoutResolutionInputSchema>){
 return{target_organization_id:organizationId,input:{action:input.accountCheckoutResolution,checkout:toAccountCheckoutRpcArguments(organizationId,input.checkout),approvalRequestId:input.checkout.discountApproval!.requestId,expectedTotalMinor:input.checkout.discountApproval!.expectedTotalMinor}};
}

export const approvalPreparationResultSchema=z.discriminatedUnion('ok',[
 z.object({ok:z.literal(true),decision:z.enum(['ALLOWED','APPROVAL_REQUIRED']),message:z.string(),data:z.object({approvalRequestId:z.uuid().nullable(),expiresAt:z.string().nullable()})}).superRefine((v,c)=>{if(v.decision==='APPROVAL_REQUIRED'&&(!v.data.approvalRequestId||!v.data.expiresAt))c.addIssue({code:'custom',message:'Missing approval identity.'});if(v.decision==='ALLOWED'&&v.data.approvalRequestId!==null)c.addIssue({code:'custom',message:'Unexpected approval identity.'});}),
 z.object({ok:z.literal(false),decision:z.literal('DENIED'),message:z.string()})
]);
export const approvalActionResultSchema=z.discriminatedUnion('ok',[z.object({ok:z.literal(true),message:z.string()}),z.object({ok:z.literal(false),message:z.string()})]);
export const approvalStatusResultSchema=z.discriminatedUnion('ok',[z.object({ok:z.literal(true),status:z.enum(['PENDING','APPROVED','REJECTED','EXPIRED','CONSUMED','CANCELLED']),expiresAt:z.string()}),z.object({ok:z.literal(false),message:z.string()})]);
