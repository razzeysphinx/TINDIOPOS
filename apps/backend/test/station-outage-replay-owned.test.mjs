import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { handleOwnedStationOutageReplay } from '../dist/src/pos/station-outage-replay-owned.js';
import { createStationDiscoveryDependencies } from '../dist/src/pos/station-discovery-runtime.js';
import { issueOperatorGrant } from '../dist/src/pos/station-grant.js';
const id=n=>`d1000000-0000-4000-8000-${String(n).padStart(12,'0')}`,key='ab'.repeat(32),now=1800000000000;
const event={version:1,mode:'ACTIVE_PROCESS_CASH_OUTAGE',permitId:id(1),processNonce:'a'.repeat(64),elapsedMs:2000,eventId:id(2),deviceSequence:1,localReceiptReference:'OFF-1234567890',createdAt:new Date(now+2000).toISOString(),employeeId:id(3),shiftId:id(4),expectedTotalMinor:125,currencyCode:'PHP',checkout:{idempotencyKey:id(5),items:[{productId:id(6),variantId:null,quantity:1}],cash:{paymentMethodId:id(7),tenderedMinor:200}}};
const body={protocolVersion:1,organizationId:id(8),device:{deviceId:id(9),secret:'cd'.repeat(32),appVersion:'fixture'},event};
const success={ok:true,state:'SYNCED',permitId:id(1),eventId:id(2),deviceSequence:1,serverCheckpoint:1,saleId:id(10),receiptId:id(11),receiptNumber:1,wasReplayed:false,employeeId:id(3),totalMinor:125,currencyCode:'PHP',tenderedMinor:200,changeMinor:75};
const req=value=>new Request('https://fixture.test/outage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)});
async function call(value=body,result=success,options={}){
 const calls=[];const response=await handleOwnedStationOutageReplay(req(value),{enabled:true,signingKeyHex:key,createRequestId:()=> 'proof',rpc:async(name,args)=>{calls.push({name,args});return result;},...options});return {response,calls};
}
test('replay delivers exact original event through dedicated SQL; no current account/grant substitutes the employee',async()=>{
 const {response,calls}=await call();assert.equal(response.status,200);assert.deepEqual(await response.json(),success);
 assert.equal(calls[0].name,'replay_pos_station_outage_sale_v1');assert.deepEqual(calls[0].args.target_event,event);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
});
test('replay has a separate default-off gate and strict simple-cash protocol',async()=>{
 const off=await call(body,success,{enabled:false});assert.equal(off.response.status,503);assert.equal(off.calls.length,0);
 for(const patch of [{operator:{manifestId:id(1)}},{elapsedMs:900000},{checkout:{...event.checkout,configurationVersion:4}},
  {checkout:{...event.checkout,items:[{...event.checkout.items[0],quantity:0.5}]}},
  {checkout:{...event.checkout,cash:{...event.checkout.cash,tenderedMinor:100}}}]){
  const result=await call({...body,event:{...event,...patch}});assert.equal(result.response.status,400);assert.equal(result.calls.length,0);
 }
});
test('foreign or changed acknowledgement cannot mark a local receipt synchronized',async()=>{
 for(const patch of [{permitId:id(20)},{eventId:id(20)},{employeeId:id(20)},{deviceSequence:2},{serverCheckpoint:0},{totalMinor:126},{tenderedMinor:201},{changeMinor:76},{currencyCode:'USD'}]){
  assert.equal((await call(body,{...success,...patch})).response.status,503,JSON.stringify(patch));
 }
});
test('conflicts are retained for review; internal errors and thrown credentials remain hidden',async()=>{
 for(const reason of ['REVIEW_REQUIRED','OUTAGE_LIMIT_EXCEEDED','REPLAY_IDENTITY_CONFLICT','SEQUENCE_GAP']){
  const {response}=await call(body,{ok:false,reason});assert.equal(response.status,409);assert.equal((await response.json()).reason,reason);
 }
 assert.equal((await(await call(body,{ok:false,reason:'private SQL detail'})).response.json()).reason,'SERVICE_UNAVAILABLE');
 const {response}=await call(body,success,{rpc:async()=>{throw Error('secret');}});assert.equal((await response.json()).reason,'SERVICE_UNAVAILABLE');
});
test('dedicated replay runtime uses bound JSON and closure uses exact event inventory',async()=>{
 const calls=[],d=createStationDiscoveryDependencies({connectionString:'postgresql://tindio_station_api:fixture@fixture.invalid/db?sslmode=require',createRequestId:()=> 'proof',pool:{query:async(sql,values)=>{calls.push({sql,values});return {rows:[{result:success}]};}}});
 await d.rpc('replay_pos_station_outage_sale_v1',{target_organization_id:id(8),target_device_id:id(9),target_secret:'fixture',target_app_version:'fixture',target_event:event});
 assert.match(calls[0].sql,/\$5::jsonb/);assert.equal(calls[0].values[4],JSON.stringify(event));assert.equal(calls[0].sql.includes('fixture'),false);
 await d.rpc('close_pos_station_outage_permit_v1',{target_events:[{eventId:id(2),idempotencyKey:id(5)}],target_total_minor:125});
 assert.match(calls[1].sql,/close_pos_station_outage_permit_v1/);assert.equal(calls[1].values.length,8);
});
test('closure requires a current named operator and validates canonical counts/total',async()=>{
 const grantClaims={organizationId:id(8),deviceId:id(9),storeId:id(12),registerId:id(13),employeeId:id(3),sessionId:id(14),policyId:id(15),kind:'INDIVIDUAL_OPERATOR',policyVersion:2,permissionVersion:3,expiresAtMs:now+300000,onlineOnly:true};
 const grant=await issueOperatorGrant(grantClaims,key,now);
 const state={ok:true,station:{organizationId:id(8),deviceId:id(9),storeId:id(12),registerId:id(13),active:true},session:{sessionId:id(14),organizationId:id(8),deviceId:id(9),storeId:id(12),registerId:id(13),kind:'INDIVIDUAL_OPERATOR',employeeId:id(3),policyId:id(15),policyVersion:2,permissionVersion:3,expiresAt:new Date(now+300000).toISOString(),lastSeenAt:new Date(now).toISOString(),lockedAt:null,revokedAt:null,verificationMethod:'ONLINE_PIN',employeeActive:true,employeeAssignedToStore:true,permissions:['pos.access','sales.create','payments.accept'],displayName:'Original employee'},policy:{id:id(15),organizationId:id(8),storeId:id(12),mode:'INDIVIDUAL_OPERATOR_PIN',version:2,permissionVersion:3,autoLockSeconds:300}};
 const close={protocolVersion:1,organizationId:id(8),device:body.device,grant,permitId:id(1),acceptedEvents:[{eventId:id(2),idempotencyKey:id(5)}],acceptedTotalMinor:125};
 const result={ok:true,state:'CLOSED',permitId:id(1),acceptedSales:1,acceptedTotalMinor:125};
 for(const [token,patch,expected] of [[grant,{},200],['account-token',{},403],[grant,{acceptedSales:0},503],[grant,{acceptedTotalMinor:124},503]]){
  let closed=false;const response=await handleOwnedStationOutageReplay(req({...close,grant:token}),{enabled:true,signingKeyHex:key,nowMs:()=>now,createRequestId:()=> 'proof',rpc:async(name,args)=>{if(name==='validate_pos_operator_session_v1')return state;closed=true;assert.deepEqual(args.target_events,close.acceptedEvents);return {...result,...patch};}},'close');
  assert.equal(response.status,expected);if(expected===403)assert.equal(closed,false);
 }
});
test('migration serializes debit, saves immutable retries, isolates canonical rollback and checks exact closure',async()=>{
 const sql=await readFile(new URL('../../../database/migrations/0080_upx_short_outage_replay.sql',import.meta.url),'utf8');
 for(const token of ['pg_advisory_xact_lock','payload_sha256<>fingerprint','return existing.result_json','used_sales=used_sales+1','private.checkout_station_cash_v2','exception when others','actual is distinct from expected','state<>\'APPLIED\'','OUTAGE_STILL_ACTIVE','from public,anon,authenticated,service_role','for update of product','for share of a,g','product.allow_fractional_quantity','product.is_variable_price'])assert.ok(sql.includes(token),token);
 assert.ok(sql.indexOf('insert into private.pos_outage_sales')<sql.indexOf('private.checkout_station_cash_v2'));
 assert.equal(sql.includes('replay_pos_station_offline_cash_sale_v1('),false);
});
