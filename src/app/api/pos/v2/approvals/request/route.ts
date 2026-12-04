import {accountCheckoutResolutionInputSchema,accountCheckoutResolutionMatches,toAccountCheckoutResolutionRpcArguments,accountDiscountApprovalInputSchema,discountApprovalReviewSchema} from "@tindio/contracts/approval-control";
import {createBusinessContextClient} from "@/lib/database/context-client";
import {toCheckoutRpcArguments} from "@/features/checkout/account-discount-arguments";
import { requestManagerApproval } from "@/features/approvals/service";
import { posApiJson, readPosApiJson } from "@/features/pos/pos-api-response";
import { getPosV2BusinessContext } from "@/lib/auth/pos-v2-business-context";

export async function POST(request: Request) {
  const resolved = await getPosV2BusinessContext(request);
  if (!resolved.ok) return resolved.response;
  const context = resolved.context;
  const body = await readPosApiJson(request);
  if (!body.ok) return body.response;
  if(body.input&&typeof body.input==='object'&&'accountCheckoutResolution' in body.input){
    const parsed=accountCheckoutResolutionInputSchema.safeParse(body.input);
    if(!parsed.success)return posApiJson({ok:false,reason:'INVALID_REQUEST'});
    const db=await createBusinessContextClient(context);
    const result=await (db as unknown as {rpc:(name:string,args:unknown)=>Promise<{data:unknown;error:unknown}>}).rpc('account_checkout_resolution_v1',toAccountCheckoutResolutionRpcArguments(context.organization.id,parsed.data));
    return posApiJson(!result.error&&accountCheckoutResolutionMatches(result.data,context.organization.id,parsed.data.checkout,context.employee.id)?result.data:{ok:false,reason:'RESOLUTION_UNAVAILABLE'});
  }
  if(body.input&&typeof body.input==='object'&&'accountDiscountAction' in body.input){
    const parsed=accountDiscountApprovalInputSchema.safeParse(body.input);
    if(!parsed.success)return posApiJson({ok:false,reason:'INVALID_REQUEST'});
    const c=parsed.data.checkout,db=await createBusinessContextClient(context);
    const result=await (db as unknown as {rpc:(name:string,args:unknown)=>Promise<{data:unknown;error:unknown}>}).rpc('account_discount_approval_v1',{target_organization_id:context.organization.id,input:{...parsed.data.accountDiscountAction,checkout:toCheckoutRpcArguments(context.organization.id,c),expectedTotalMinor:c.discountApproval!.expectedTotalMinor}});
    const review=discountApprovalReviewSchema.safeParse(result.data);
    return posApiJson(!result.error&&review.success&&review.data.checkoutKey===c.idempotencyKey&&review.data.quote.totalMinor===c.discountApproval!.expectedTotalMinor?review.data:{ok:false,reason:'APPROVAL_UNAVAILABLE'});
  }
  return posApiJson(await requestManagerApproval(context, body.input));
}
