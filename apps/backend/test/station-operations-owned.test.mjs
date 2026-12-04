import assert from "node:assert/strict";
import { test } from "node:test";

import { issueOperatorGrant } from "../dist/src/pos/station-grant.js";
import { handleOwnedStationCashPayIn } from "../dist/src/pos/station-cash-pay-in-owned.js";
import { createStationCashPayInDependencies } from "../dist/src/pos/station-discovery-runtime.js";
import {handleOwnedStationOperations} from "../dist/src/pos/station-operations-owned.js";

const key = "ab".repeat(32);
const nowMs = Math.floor(Date.now() / 1000) * 1000;
const ids = {
  organization: "11111111-1111-4111-8111-111111111111",
  store: "22222222-2222-4222-8222-222222222222",
  register: "33333333-3333-4333-8333-333333333333",
  device: "44444444-4444-4444-8444-444444444444",
  session: "55555555-5555-4555-8555-555555555555",
  employee: "66666666-6666-4666-8666-666666666666",
  policy: "77777777-7777-4777-8777-777777777777",
  shift: "88888888-8888-4888-8888-888888888888",
  movement: "99999999-9999-4999-8999-999999999999",
  key: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
};
const grantState = {
  sessionId: ids.session, organizationId: ids.organization,
  storeId: ids.store, registerId: ids.register, deviceId: ids.device,
  kind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee,
  policyId: ids.policy, policyVersion: 2, permissionVersion: 3,
  expiresAtMs: nowMs + 60_000, onlineOnly: true,
};
const device = { deviceId: ids.device, secret: "cd".repeat(32), appVersion: "1.0.0" };
const state = {
  ok: true,
  station: { organizationId: ids.organization, storeId: ids.store,
    registerId: ids.register, deviceId: ids.device, active: true },
  session: { sessionId: ids.session, organizationId: ids.organization,
    storeId: ids.store, registerId: ids.register, deviceId: ids.device,
    kind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee, policyId: ids.policy,
    policyVersion: 2, permissionVersion: 3,
    expiresAt: new Date(nowMs + 8 * 60 * 60_000).toISOString(),
    lastSeenAt: new Date(nowMs).toISOString(), lockedAt: null, revokedAt: null,
    verificationMethod: "ONLINE_PIN", employeeActive: true,
    employeeAssignedToStore: true,
    permissions: ["pos.access", "cash.pay_in"], displayName: "Alice" },
  policy: { id: ids.policy, organizationId: ids.organization, storeId: ids.store,
    mode: "INDIVIDUAL_OPERATOR_PIN", version: 2, permissionVersion: 3,
    autoLockSeconds: 300 },
};
const success = {
  ok: true, movementId: ids.movement, createdAt: new Date(nowMs).toISOString(),
  wasReplayed: false, organizationId: ids.organization, storeId: ids.store,
  registerId: ids.register, deviceId: ids.device, shiftId: ids.shift,
  operatorSessionId: ids.session, employeeId: ids.employee, amountMinor: 125,
};
const request = (grant, payIn = {}) => new Request("https://backend.test/api/pos/v2/station/shifts/pay-in", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ protocolVersion: 1, organizationId: ids.organization,
    device, grant, payIn: { shiftId: ids.shift, amountMinor: 125,
      reason: "Petty cash return", idempotencyKey: ids.key, ...payIn } }),
});
const deps = (rpc, payIn) => ({ createRequestId: () => "request-id",
  signingKeyHex: key, nowMs: () => nowMs, rpc, payIn });


const operationPayIn={originalSessionId:ids.session,shiftId:ids.shift,amountMinor:125,reason:"Petty cash return",idempotencyKey:ids.key};
const envelope={ok:true,organizationId:ids.organization,deviceId:ids.device,storeId:ids.store,registerId:ids.register,currentOperatorSessionId:ids.session};
const outcome={...envelope,kind:"PAY_IN_OUTCOME",status:"COMPLETED",payIn:operationPayIn,employeeId:ids.employee,movementId:ids.movement,createdAt:new Date(nowMs).toISOString()};
async function invoke(operation={action:"pay-in",payIn:operationPayIn},result=outcome,options={}){
  const grant=await issueOperatorGrant(grantState,key,nowMs);const calls=[];
  const response=await handleOwnedStationOperations(new Request("https://backend.test/api/pos/v2/station/operations",{method:"POST",body:JSON.stringify({protocolVersion:1,organizationId:ids.organization,device,grant,operation})}),
    {createRequestId:()=>"proof",signingKeyHex:key,nowMs:()=>nowMs,enabled:true,rpc:async()=>({...state,session:{...state.session,permissions:["pos.access","cash.pay_in","receipts.view"]}}),operations:async args=>{calls.push(args);return result;},...options});
  return {response,body:await response.json(),calls};
}
test("station operations remains disabled until explicitly enabled",async()=>{const r=await invoke(undefined,undefined,{enabled:false});assert.equal(r.response.status,503);assert.equal(r.calls.length,0);});
test("pay-in uses a verified session and preserves original intent",async()=>{const r=await invoke();assert.equal(r.response.status,200);assert.equal(r.body.payIn.idempotencyKey,ids.key);assert.equal(r.calls[0].target_session_id,ids.session);assert.deepEqual(r.calls[0].target_payload.payIn,operationPayIn);});
test("operation rejects unknown request fields before a write",async()=>{const r=await invoke({action:"pay-in",payIn:{...operationPayIn,employeeId:ids.employee}});assert.equal(r.response.status,400);assert.equal(r.calls.length,0);});
test("cash permission is required before lookup or cancellation",async()=>{for(const action of ["pay-in-outcome","pay-in-cancel"]){const r=await invoke({action,payIn:operationPayIn},outcome,{rpc:async()=>({...state,session:{...state.session,permissions:["pos.access"]}})});assert.equal(r.response.status,403);assert.equal(r.calls.length,0);}});
test("cash outcome scope and immutable payload mismatches fail closed",async()=>{for(const field of ["organizationId","deviceId","storeId","registerId","currentOperatorSessionId","employeeId"]){const r=await invoke(undefined,{...outcome,[field]:"abcdefab-cdef-4abc-8def-abcdefabcdef"});assert.equal(r.response.status,503,field);}for(const [field,value] of [["amountMinor",126],["reason","Changed reason"],["originalSessionId","abcdefab-cdef-4abc-8def-abcdefabcdef"]]){const r=await invoke(undefined,{...outcome,payIn:{...operationPayIn,[field]:value}});assert.equal(r.response.status,503,field);}});
test("partial or conflicting terminal result is never accepted",async()=>{for(const result of [{...outcome,status:"CANCELLED",createdAt:null},{...outcome,movementId:null},{...envelope,kind:"CAPABILITIES",cashPayIn:true,receiptHistory:true}]){const r=await invoke(undefined,result);assert.equal(r.response.status,503);}});
test("history cannot expose another employee or register",async()=>{const item={receiptId:ids.movement,saleId:ids.key,receiptNumber:1,totalMinor:125,currencyCode:"PHP",issuedAt:new Date(nowMs).toISOString(),originalSessionId:ids.session,operatorKind:"INDIVIDUAL_OPERATOR",employeeId:ids.employee,storeId:ids.store,registerId:ids.register};for(const field of ["employeeId","registerId"]){const r=await invoke({action:"receipt-history",search:"",cursor:null},{...envelope,kind:"RECEIPT_HISTORY",items:[{...item,[field]:ids.device}],nextCursor:null});assert.equal(r.response.status,503);}});
test("database denial is preserved without returning internal data",async()=>{const r=await invoke(undefined,{ok:false,reason:"SHIFT_CLOSED",debug:"private"});assert.equal(r.body.reason,"SHIFT_CLOSED");assert.equal(r.body.debug,undefined);});

test('discount approval binds exact candidate and current employee/session before returning review',async()=>{
 const checkout={configurationVersion:4,idempotencyKey:ids.key,expectedTotalMinor:90,pricing:{discountId:ids.policy,taxRateId:null},items:[{productId:ids.shift,variantId:null,quantity:1}],cash:{paymentMethodId:ids.movement,tenderedMinor:100}};
 const review={...envelope,kind:'DISCOUNT_APPROVAL',employeeId:ids.employee,originalSessionId:ids.session,checkoutKey:ids.key,requestId:ids.movement,decision:'APPROVAL_REQUIRED',quote:{subtotalMinor:100,discountMinor:10,taxMinor:0,totalMinor:90,taxInclusive:false,currencyCode:'PHP'}};
 const auth=async()=>({...state,session:{...state.session,permissions:['pos.access','sales.create','payments.accept','discounts.apply','approvals.request']}});
 const good=await invoke({action:'approval-prepare',checkout},review,{rpc:auth});assert.equal(good.response.status,200);assert.equal(good.calls[0].target_session_id,ids.session);
 for(const patch of [{checkoutKey:ids.shift},{employeeId:ids.shift},{originalSessionId:ids.shift},{quote:{...review.quote,totalMinor:91}}])assert.equal((await invoke({action:'approval-prepare',checkout},{...review,...patch},{rpc:auth})).response.status,503);
 assert.equal((await invoke({action:'approval-prepare',checkout},review)).response.status,403);
});
