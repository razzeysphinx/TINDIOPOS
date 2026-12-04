import assert from 'node:assert/strict';import test from 'node:test';
import {posStationCashCheckoutRequestSchema} from '@tindio/contracts/station-checkout';
import {stationOperationSchema,stationDiscountApprovalSchema,stationApprovalMatchesCheckout} from '@tindio/contracts/station-operations';
const id=n=>'e1000000-0000-4000-8000-'+String(n).padStart(12,'0');
const checkout={configurationVersion:4,idempotencyKey:id(1),expectedTotalMinor:90,pricing:{discountId:id(2),taxRateId:null},items:[{productId:id(3),variantId:null,quantity:1}],cash:{paymentMethodId:id(4),tenderedMinor:100},approvalRequestId:id(5)};
test('approval identity is versioned and preserved with the immutable checkout',()=>{
 const schema=posStationCashCheckoutRequestSchema.shape.checkout;
 assert.equal(schema.parse(checkout).approvalRequestId,id(5));assert.equal(schema.safeParse({...checkout,configurationVersion:3}).success,false);
 assert.equal(stationOperationSchema.safeParse({action:'approval-manager',checkout,requestId:id(5),employeeNumber:'MANAGER',pin:'1234'}).success,false);
 assert.equal(stationOperationSchema.safeParse({action:'approval-manager',checkout,requestId:id(5),employeeNumber:'MANAGER',pin:'654321'}).success,true);
});
test('review response must match the original checkout key and amount',()=>{
 const result=stationDiscountApprovalSchema.parse({ok:true,kind:'DISCOUNT_APPROVAL',organizationId:id(6),deviceId:id(7),storeId:id(8),registerId:id(9),currentOperatorSessionId:id(10),originalSessionId:id(10),employeeId:id(11),checkoutKey:id(1),requestId:id(5),decision:'APPROVED',quote:{subtotalMinor:100,discountMinor:10,taxMinor:0,totalMinor:90,taxInclusive:false,currencyCode:'PHP'}});
 assert.equal(stationApprovalMatchesCheckout(result,checkout),true);assert.equal(stationApprovalMatchesCheckout({...result,checkoutKey:id(99)},checkout),false);assert.equal(stationApprovalMatchesCheckout({...result,quote:{...result.quote,totalMinor:91}},checkout),false);
});
