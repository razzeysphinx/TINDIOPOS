import assert from 'node:assert/strict';import test from 'node:test';
import {isConfirmedAccountCheckout,checkoutSaleSchema} from '@tindio/contracts/checkout';
import {accountCheckoutResolutionMatches,accountCheckoutResolutionSchema,accountDiscountApprovalInputSchema,discountApprovalMatchesCheckout} from '@tindio/contracts/approval-control';
import {readAccountApprovedCheckout,saveAccountApprovedCheckout,releaseAccountApprovedCheckout,ACCOUNT_APPROVED_CHECKOUT_KEY} from '../src/features/checkout/account-discount-custody.ts';
const id=n=>'e1000000-0000-4000-8000-'+String(n).padStart(12,'0');
const checkout={storeId:id(1),registerId:id(2),idempotencyKey:id(3),customerId:null,loyaltyRedemptionPoints:0,discountId:id(4),taxRateId:null,diningOptionId:null,openTicketId:null,items:[{productId:id(5),variantId:null,quantity:1,modifierOptionIds:[]}],payments:[{paymentMethodId:id(6),tenderedAmount:'1.00',referenceNumber:'',note:''}],discountApproval:{version:1,requestId:id(7),expectedTotalMinor:90}};
const record={version:1,scope:'org:employee:register:shift:device',accountScope:'org:employee',organizationId:id(8),deviceId:id(9),checkout};
const storage=()=>{const map=new Map();return{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
test('browser refresh retains approved payload and original key without persisting a PIN',()=>{const db=storage();saveAccountApprovedCheckout(record,db);const restored=readAccountApprovedCheckout(db);assert.deepEqual(restored,record);assert.equal(restored.checkout.discountApproval.requestId,id(7));assert.equal(db.getItem(ACCOUNT_APPROVED_CHECKOUT_KEY).includes('pin'),false);});
test('an unresolved approved sale cannot be overwritten or released under another key',()=>{const db=storage();saveAccountApprovedCheckout(record,db);assert.throws(()=>saveAccountApprovedCheckout({...record,checkout:{...checkout,idempotencyKey:id(10)}},db));assert.throws(()=>releaseAccountApprovedCheckout(id(10),db));assert.deepEqual(readAccountApprovedCheckout(db),record);releaseAccountApprovedCheckout(id(3),db);assert.equal(readAccountApprovedCheckout(db),null);});
test('corrupt storage and failed writes block checkout rather than discard custody',()=>{const db=storage();db.setItem(ACCOUNT_APPROVED_CHECKOUT_KEY,'corrupt');assert.throws(()=>readAccountApprovedCheckout(db));assert.equal(db.getItem(ACCOUNT_APPROVED_CHECKOUT_KEY),'corrupt');const broken={...storage(),setItem:()=>{throw Error('Quota exceeded');}};assert.throws(()=>saveAccountApprovedCheckout(record,broken));});
test('approval envelope survives checkout validation and cannot be used as a fresh preparation',()=>{assert.equal(checkoutSaleSchema.parse(checkout).discountApproval.requestId,id(7));assert.equal(accountDiscountApprovalInputSchema.safeParse({accountDiscountAction:{action:'approval-prepare'},checkout}).success,false);const pending={...checkout,discountApproval:{...checkout.discountApproval,requestId:null}};assert.equal(accountDiscountApprovalInputSchema.safeParse({accountDiscountAction:{action:'approval-prepare'},checkout:pending}).success,true);assert.equal(discountApprovalMatchesCheckout({checkoutKey:id(3),quote:{totalMinor:90}},id(3),90),true);assert.equal(discountApprovalMatchesCheckout({checkoutKey:id(10),quote:{totalMinor:90}},id(3),90),false);});

test('only a validated matching canonical result can release approved custody',()=>{
 const success={ok:true,message:'Confirmed',data:{saleId:id(11),receiptNumber:12,totalMinor:90,changeMinor:10,wasReplayed:false,inventoryWarning:null,payments:[{paymentMethodId:id(6),name:'Cash',code:'CASH',type:'CASH',amountMinor:90,tenderedMinor:100,changeMinor:10,referenceNumber:null,note:null}]}};
 assert.equal(isConfirmedAccountCheckout(success,checkout),true);
 for(const result of [{ok:true},{...success,data:{...success.data,totalMinor:91}},{...success,data:{...success.data,payments:[]}},{...success,data:{...success.data,changeMinor:0}},{...success,data:{...success.data,payments:[{...success.data.payments[0],paymentMethodId:id(12)}]}}])assert.equal(isConfirmedAccountCheckout(result,checkout),false);
});

test('missing sale is unresolved, and only a bound canonical cancellation matches custody',()=>{
 const resolution={ok:true,organizationId:record.organizationId,employeeId:id(13),checkoutKey:checkout.idempotencyKey,storeId:checkout.storeId,registerId:checkout.registerId,approvalRequestId:checkout.discountApproval.requestId,expectedTotalMinor:90,decision:'UNRESOLVED'};
 assert.equal(accountCheckoutResolutionSchema.parse(resolution).decision,'UNRESOLVED');
 assert.equal(accountCheckoutResolutionMatches({...resolution,decision:'CANCELLED'},record.organizationId,checkout,id(13)),true);
 for(const patch of [{checkoutKey:id(14)},{employeeId:id(14)},{expectedTotalMinor:91},{approvalRequestId:null},{decision:'COMPLETED',checkoutResult:{ok:true}}])assert.equal(accountCheckoutResolutionMatches({...resolution,...patch},record.organizationId,checkout,id(13)),false);
});
