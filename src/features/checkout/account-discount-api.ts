'use client';
import {accountCheckoutResolutionInputSchema,accountCheckoutResolutionMatches,POS_APPROVAL_REQUEST_PATH,discountApprovalReviewSchema,type DiscountApprovalCommand} from '@tindio/contracts/approval-control';
import type {CheckoutSaleValues} from '@tindio/contracts/checkout';
import {fetchPosV2Command} from '@/features/pos/pos-v2-browser-api';
export async function accountDiscountApproval(organizationId:string,checkout:CheckoutSaleValues,command:DiscountApprovalCommand){
 const response=await fetchPosV2Command(POS_APPROVAL_REQUEST_PATH,{method:'POST',organizationId,headers:{'Content-Type':'application/json'},body:JSON.stringify({accountDiscountAction:command,checkout})});
 const result=discountApprovalReviewSchema.safeParse(await response.json());
 if(!response.ok||!result.success)throw Error('Discount approval is unavailable. Keep the original cart and try again.');
 return result.data;
}

export async function resolveAccountCheckout(organizationId:string,checkout:CheckoutSaleValues,action:'check'|'cancel'){
 const body=accountCheckoutResolutionInputSchema.parse({accountCheckoutResolution:action,checkout});
 const response=await fetchPosV2Command(POS_APPROVAL_REQUEST_PATH,{method:'POST',organizationId,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const result:unknown=await response.json();
 if(!response.ok||!accountCheckoutResolutionMatches(result,organizationId,checkout))throw Error('Original sale could not be resolved. Keep its saved recovery and retry.');
 return result;
}
