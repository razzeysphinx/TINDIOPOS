import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stationWorkspaceRequestSchema,stationWorkspaceResultSchema} from '@tindio/contracts/station-workspace';
import {handleOwnedStationWorkspace} from '../dist/src/pos/station-workspace-owned.js';
import {issueOperatorGrant} from '../dist/src/pos/station-grant.js';

const ids=Object.fromEntries(['organization','store','register','device','session','employee','policy','product','payment','key','customer','ticket','sale'].map((name,i)=>[name,`${(i+1).toString(16).padStart(8,'0')}-1111-4111-8111-111111111111`]));
const now=Math.floor(Date.now()/1000)*1000,signingKey='ab'.repeat(32),device={deviceId:ids.device,secret:'cd'.repeat(32),appVersion:'proof'};
const permissions=['receipts.view','receipts.reprint','sales.refund','cash.pay_out','cash.pay_in','attendance.use','inventory.transfer.receive','pos.access','sales.create','payments.accept','customers.manage','tickets.manage','discounts.apply','approvals.request'];
const grantState={sessionId:ids.session,organizationId:ids.organization,storeId:ids.store,registerId:ids.register,deviceId:ids.device,kind:'INDIVIDUAL_OPERATOR',employeeId:ids.employee,policyId:ids.policy,policyVersion:1,permissionVersion:1,expiresAtMs:now+60000,onlineOnly:true};
const state={ok:true,station:{organizationId:ids.organization,storeId:ids.store,registerId:ids.register,deviceId:ids.device,active:true},session:{...grantState,expiresAt:new Date(now+3600000).toISOString(),lastSeenAt:new Date(now).toISOString(),lockedAt:null,revokedAt:null,verificationMethod:'ONLINE_PIN',employeeActive:true,employeeAssignedToStore:true,permissions,displayName:'Cashier'},policy:{id:ids.policy,organizationId:ids.organization,storeId:ids.store,mode:'INDIVIDUAL_OPERATOR_PIN',version:1,permissionVersion:1,autoLockSeconds:300}};
const envelope={ok:true,organizationId:ids.organization,storeId:ids.store,registerId:ids.register,deviceId:ids.device,currentOperatorSessionId:ids.session,employeeId:ids.employee};
const customer={id:ids.customer,customerNumber:1,loyaltyCardCode:'C001',fullName:'Ada',phone:null,email:null,loyaltyPoints:125};
const checkout={storeId:ids.store,registerId:ids.register,idempotencyKey:ids.key,customerId:ids.customer,loyaltyRedemptionPoints:0,discountId:null,taxRateId:null,diningOptionId:null,openTicketId:null,items:[{productId:ids.product,variantId:null,quantity:1,modifierOptionIds:[],itemNote:'No bag'}],payments:[{paymentMethodId:ids.payment,tenderedAmount:'2.00',referenceNumber:'',note:''}],discountApproval:{version:1,requestId:null,expectedTotalMinor:125}};
const checkoutRow={sale_id:ids.sale,receipt_number:1,total_minor:125,change_minor:75,was_replayed:false,payment_summary:[{payment_method_id:ids.payment,name:'Cash',code:'CASH',type:'CASH',amount_minor:125,amount_tendered_minor:200,change_given_minor:75,reference_number:null,note:null}]};
const completed={...envelope,kind:'CHECKOUT',status:'COMPLETED',originalSessionId:ids.session,checkoutKey:ids.key,result:null,_checkoutRow:checkoutRow};
async function invoke(operation,result={...envelope,kind:'CUSTOMERS',customers:[customer]},options={}){
 const grant=await issueOperatorGrant(grantState,signingKey,now),calls=[];
 const response=await handleOwnedStationWorkspace(new Request('https://backend.test/api/pos/v2/station/workspace',{method:'POST',body:JSON.stringify({protocolVersion:1,organizationId:ids.organization,device,grant,operation,...options.extra})}),{createRequestId:()=> 'proof',signingKeyHex:signingKey,nowMs:()=>now,enabled:true,rpc:async()=>state,workspace:async args=>{calls.push(args);return structuredClone(result);},...options.dependencies});
 return {response,body:await response.json(),calls};
}
test('workspace rejects account identity, unknown actions and incomplete checkout candidates',()=>{
  assert.equal(stationWorkspaceRequestSchema.safeParse({operation:{action:'impersonate',profileId:'account'}}).success,false);
  assert.equal(stationWorkspaceResultSchema.safeParse({ok:true,kind:'CHECKOUT',data:{saleId:'fake'}}).success,false);
});
test('workspace authorizes fresh named employee and normalizes customer search',async()=>{
 const r=await invoke({action:'customers',query:' Ada '});assert.equal(r.response.status,200);assert.equal(r.body.customers[0].id,ids.customer);assert.equal(r.calls[0].target_session_id,ids.session);assert.equal(r.calls[0].target_payload.query,'Ada');assert.equal(r.calls[0].target_employee_id,undefined);
});
test('request identity injection and unknown actions cannot reach SQL',async()=>{
 for(const operation of [{action:'customers',query:'',employeeId:ids.employee},{action:'checkout',originalSessionId:ids.session,checkout:{...checkout,discountApproval:undefined}},{action:'unknown'}]){const r=await invoke(operation);assert.equal(r.response.status,400);assert.equal(r.calls.length,0);}
 const r=await invoke({action:'customers',query:''},undefined,{extra:{profileId:ids.employee}});assert.equal(r.response.status,400);assert.equal(r.calls.length,0);
});
test('customer creation and ticket actions require actual current permissions',async()=>{
 for(const operation of [{action:'tickets'},{action:'customer-create',customer:{fullName:'Ada',email:'',phone:'',address:'',birthday:'',notes:'',loyaltyCardCode:''}}]){
 const r=await invoke(operation,undefined,{dependencies:{rpc:async()=>({...state,session:{...state.session,permissions:['pos.access','sales.create']}})}});assert.equal(r.response.status,403);assert.equal(r.calls.length,0);}
});
test('scope, lock, service gate and invalid grant fail before mutations',async()=>{
 for(const dependencies of [{enabled:false},{signingKeyHex:'bad'},{rpc:async()=>({...state,session:{...state.session,lockedAt:new Date(now).toISOString()}})}]){const r=await invoke({action:'customers',query:''},undefined,{dependencies});assert.notEqual(r.response.status,200);assert.equal(r.calls.length,0);}
 const r=await invoke({action:'checkout',originalSessionId:ids.session,checkout:{...checkout,storeId:ids.policy}},completed);assert.equal(r.response.status,403);assert.equal(r.calls.length,0);
});
test('database responses must match actual employee, station, action and checkout key',async()=>{
 for(const patch of [{employeeId:ids.policy},{organizationId:ids.policy},{storeId:ids.policy},{registerId:ids.policy},{deviceId:ids.policy},{currentOperatorSessionId:ids.policy},{kind:'TICKET_CHANGED',ticketId:ids.ticket}]){
 const r=await invoke({action:'customers',query:''},{...envelope,kind:'CUSTOMERS',customers:[customer],...patch});assert.equal(r.response.status,503);}
 for(const patch of [{checkoutKey:ids.policy},{originalSessionId:ids.policy},{_checkoutRow:{...checkoutRow,total_minor:126}},{_checkoutRow:{...checkoutRow,change_minor:0}}])assert.equal((await invoke({action:'checkout',originalSessionId:ids.session,checkout},{...completed,...patch})).response.status,503);
});
test('checkout uses canonical money/notes mapping and confirms actual payments',async()=>{
 const r=await invoke({action:'checkout',originalSessionId:ids.session,checkout},completed);assert.equal(r.response.status,200);assert.equal(r.body.result.data.saleId,ids.sale);assert.equal(r.calls[0].target_payload._checkout.target_payments[0].amount_tendered_minor,200);assert.equal(r.calls[0].target_payload._checkout.target_items[0].item_note,'No bag');assert.equal(r.calls[0].target_payload._checkout.target_customer_id,ids.customer);
});
test('full-loyalty candidates retain zero original payments',async()=>{
 const candidate={...checkout,loyaltyRedemptionPoints:125,payments:[]};const row={...checkoutRow,change_minor:0,payment_summary:[{...checkoutRow.payment_summary[0],name:'Points',code:'LOYALTY',type:'VOUCHER',amount_tendered_minor:null,change_given_minor:null}]};
 const r=await invoke({action:'checkout',originalSessionId:ids.session,checkout:candidate},{...completed,_checkoutRow:row});assert.equal(r.response.status,200);assert.deepEqual(r.calls[0].target_payload._checkout.target_payments,[]);assert.equal(r.calls[0].target_payload._checkout.target_loyalty_redemption_points,125);
});
test('uncertain checkout outcomes retain unconfirmed failure without fabricated success',async()=>{
 for(const workspace of [async()=>{throw Error('lost response');},async()=>({...completed,_checkoutRow:null})]){const r=await invoke({action:'checkout',originalSessionId:ids.session,checkout},undefined,{dependencies:{workspace}});assert.equal(r.response.status,503);assert.equal(r.body.ok,false);}
});
test('resolution retains immutable original session and closed-shift status is preserved',async()=>{
 const r=await invoke({action:'checkout-outcome',originalSessionId:ids.policy,checkout},{...envelope,kind:'CHECKOUT',status:'UNRESOLVED',originalSessionId:ids.policy,checkoutKey:ids.key,result:null});assert.equal(r.response.status,200);assert.equal(r.calls[0].target_payload.originalSessionId,ids.policy);
 const denied=await invoke({action:'checkout',originalSessionId:ids.session,checkout},{ok:false,reason:'SHIFT_CLOSED',debug:'secret'});assert.equal(denied.body.reason,'SHIFT_CLOSED');assert.equal(denied.body.debug,undefined);
});
test('station support receipt reads use canonical store-scoped shapes',async()=>{
 const r=await invoke({action:'receipt-search',query:'001',beforeReceiptNumber:null},{...envelope,kind:'RECEIPTS',_receipts:[]});assert.equal(r.response.status,200);assert.equal(r.calls[0].target_payload.action,'receipt-search');
});
test('support delivery confirmations bind original key, receipt and normalized recipient',async()=>{
 const operation={action:'receipt-delivery',delivery:{receiptId:ids.ticket,recipient:'Ada@example.test',idempotencyKey:ids.key}};
 const result={...envelope,kind:'DELIVERY',operationKey:ids.key,receiptId:ids.ticket,recipient:'ada@example.test',deliveryRequestId:ids.sale,status:'QUEUED',wasReplayed:false};
 assert.equal((await invoke(operation,result)).response.status,200);
 for(const patch of [{operationKey:ids.policy},{receiptId:ids.policy},{recipient:'else@example.test'},{operationKey:undefined}])assert.equal((await invoke(operation,{...result,...patch})).response.status,503);
});
test('support refund and cash confirmations bind canonical operation identity',async()=>{
 const refund={action:'refund',receiptId:ids.ticket,refund:{saleId:ids.sale,paymentMethodId:ids.payment,idempotencyKey:ids.key,reason:'Return item',referenceNumber:'',items:[{saleItemId:ids.product,quantity:1,returnToStock:true}]}};
 const result={...envelope,kind:'REFUND',operationKey:ids.key,receiptId:ids.ticket,saleId:ids.sale,refundId:ids.customer,refundNumber:1,totalMinor:125,wasReplayed:false};
 assert.equal((await invoke(refund,result)).response.status,200);
 for(const patch of [{operationKey:ids.policy},{saleId:ids.policy},{receiptId:ids.policy}])assert.equal((await invoke(refund,{...result,...patch})).response.status,503);
 const cash={action:'cash-movement',movement:{shiftId:ids.ticket,movementType:'PAY_OUT',amount:'1.25',reason:'Cash expense',idempotencyKey:ids.key}};
 const movement={...envelope,kind:'CASH_MOVEMENT',operationKey:ids.key,shiftId:ids.ticket,movementType:'PAY_OUT',amountMinor:125,reason:'Cash expense',movementId:ids.sale,createdAt:new Date(now).toISOString(),wasReplayed:false};
 const good=await invoke(cash,movement);assert.equal(good.response.status,200);assert.equal(good.calls[0].target_payload._values.target_amount_minor,125);
 for(const patch of [{operationKey:ids.policy},{shiftId:ids.policy},{amountMinor:126},{reason:'Changed'},{movementType:'PAY_IN'}])assert.equal((await invoke(cash,{...movement,...patch})).response.status,503);
});
test('known attendance rejection is typed and PIN never appears in returned outcome',async()=>{
 const operation={action:'attendance-clock-in',attendance:{storeId:ids.store,employeeId:ids.customer,pin:'123456',requestId:ids.key}};
 const result={...envelope,kind:'ATTENDANCE',operationKey:ids.key,targetEmployeeId:ids.customer,direction:'IN',_attendanceRow:{result_code:'INVALID_PIN',message:'Incorrect employee PIN.',employee_id:ids.customer}};
 const good=await invoke(operation,result);assert.equal(good.response.status,200);assert.equal(good.body.result.ok,false);assert.equal(good.body.result.code,'INVALID_PIN');assert.equal(JSON.stringify(good.body).includes('123456'),false);
 assert.equal((await invoke(operation,{...result,_attendanceRow:null})).response.status,503);
 for(const patch of [{operationKey:ids.policy},{targetEmployeeId:ids.policy},{direction:'OUT'}])assert.equal((await invoke(operation,{...result,...patch})).response.status,503);
});
test('support recovery retains original session and validates nested recorded operation',async()=>{
 const candidate={kind:'receipt-delivery',delivery:{receiptId:ids.ticket,recipient:'ada@example.test',idempotencyKey:ids.key}};
 const operation={action:'support-outcome',originalSessionId:ids.policy,candidate};
 const recorded={...envelope,kind:'DELIVERY',operationKey:ids.key,receiptId:ids.ticket,recipient:'ada@example.test',deliveryRequestId:ids.sale,status:'QUEUED',wasReplayed:true};
 const result={...envelope,kind:'SUPPORT_OUTCOME',operationKey:ids.key,operationKind:'receipt-delivery',originalSessionId:ids.policy,candidate,status:'COMPLETED',result:recorded};
 const good=await invoke(operation,result);assert.equal(good.response.status,200);assert.equal(good.calls[0].target_payload.originalSessionId,ids.policy);
 for(const patch of [{operationKey:ids.policy},{originalSessionId:ids.session},{candidate:{...candidate,delivery:{...candidate.delivery,recipient:'else@example.test'}}},{result:{...recorded,operationKey:ids.policy}},{result:{...recorded,employeeId:ids.policy}},{result:null}])assert.equal((await invoke(operation,{...result,...patch})).response.status,503);
});
test('unrecorded support cancellation is typed, matching, and cannot contain attendance secrets',async()=>{
 const candidate={kind:'cash-movement',movement:{shiftId:ids.ticket,movementType:'PAY_OUT',amount:'1.25',reason:'Cash expense',idempotencyKey:ids.key}};
 const result={...envelope,kind:'SUPPORT_OUTCOME',operationKey:ids.key,operationKind:'cash-movement',originalSessionId:ids.policy,candidate,status:'CANCELLED',result:null};
 const good=await invoke({action:'support-cancel',originalSessionId:ids.policy,candidate},result);assert.equal(good.response.status,200);assert.equal(good.calls[0].target_payload._candidate._values.target_amount_minor,125);
 assert.equal((await invoke({action:'support-cancel',originalSessionId:ids.policy,candidate:{kind:'attendance-clock-in',pin:'123456'}},result)).response.status,400);
});
