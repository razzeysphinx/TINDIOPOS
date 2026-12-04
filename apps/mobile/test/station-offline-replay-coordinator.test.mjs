import assert from "node:assert/strict";import test from "node:test";import {registerHooks} from "node:module";
const hook=registerHooks({resolve(s,c,next){
 if(c.parentURL?.endsWith("/outbox-sync.ts")){
 const stubs={
 "../../db/outbox":'export async function getOutboxSummary(){return {pending:globalThis.replayRows.filter(e=>e.state==="LOCAL_PENDING").length,syncing:0,synced:globalThis.replayRows.filter(e=>e.state==="SYNCED").length,conflict:globalThis.replayRows.filter(e=>e.state==="CONFLICT").length,failed:0,total:globalThis.replayRows.length};}export async function listUnresolvedOutboxEvents(){return globalThis.replayRows.filter(e=>e.state!=="SYNCED");}export async function markOutboxEventSynced(v){Object.assign(globalThis.replayRows.find(e=>e.eventId===v.eventId),{state:"SYNCED",serverSaleId:v.serverSaleId});}export async function recoverInterruptedOutboxEvents(){return {changes:0};}export async function updateOutboxEvent(org,id,v){Object.assign(globalThis.replayRows.find(e=>e.eventId===id),v);}',
 "../../db/device-sync-state":'export async function getDeviceSyncState(){return {serverCheckpoint:0};}export async function recordServerCheckpoint(){}',
 "../../lib/tindio-api":'export class TindioApiError extends Error{};export async function pushPosV2SyncBatch(){throw Error("Legacy account delivery must not run from prepared station");}',
 "../device/device-store":'export async function loadMobileDeviceIdentity(){return globalThis.replayIdentity;}',
 "../station/station-api":'export class StationApiError extends Error{constructor(reason,status){super(reason);this.reason=reason;this.status=status;}};export async function replayStationOfflineCashSale(identity,event){globalThis.replayed.push(structuredClone(event));if(globalThis.replayStatus)throw new StationApiError("DENIED",globalThis.replayStatus);return {saleId:"server-sale",receiptNumber:1,serverCheckpoint:event.deviceSequence};}export async function replayStationOutageCashSale(identity,event){globalThis.outageReplayCount++;return replayStationOfflineCashSale(identity,event);}',
 "../station/station-outage-store":'export async function assertSavedStationOutageEvent(){if(globalThis.outageEvidenceChanged)throw Error("OUTAGE_EVIDENCE_MISMATCH");}',
 "../performance/performance-metrics":'export function recordRecoveryRun(){}',
 "./checkpoint-sync":'export async function refreshDeviceCheckpoint(){return {ok:false};}',
 };
 if(stubs[s])return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(stubs[s])};
 if(s.startsWith("."))return {shortCircuit:true,url:new URL(s+".ts",c.parentURL).href};
 }
 return next(s,c);
}});
const {syncStationOfflineOutboxBatches}=await import("../src/features/outbox/outbox-sync.ts");hook.deregister();
const id=n=>"34000000-0000-4000-8000-"+String(n).padStart(12,"0");
function row(sequence,station=true){return {eventId:id(sequence+10),organizationId:id(1),storeId:id(2),registerId:id(3),deviceId:id(4),shiftId:id(5),deviceSequence:sequence,localReference:"OFF-A00000"+sequence,idempotencyKey:id(sequence+20),state:"LOCAL_PENDING",attempts:0,nextRetryAt:null,payload:{offline:{createdAt:"2026-11-30T00:00:00Z",...(station?{operatorManifest:{employeeId:id(6),manifestId:id(7),verifierId:id(8),trustedSequence:sequence}}:{})},checkout:{offlineExpectedTotalMinor:100,discountId:null,taxRateId:null,items:[{productId:id(9),variantId:null,quantity:1,unitPriceMinor:null,modifierOptionIds:[],itemNote:null}]}},snapshot:{version:2,totalMinor:100,currencyCode:"PHP",employeeId:id(6),shiftId:id(5),payment:{methodType:"CASH",methodId:id(9)},tenderedMinor:100}};}
function attach(rows){globalThis.replayRows=rows;globalThis.replayed=[];globalThis.replayStatus=0;globalThis.replayIdentity={organizationId:id(1),binding:{storeId:id(2),registerId:id(3)},credential:{deviceId:id(4)}};}
test("station recovery delivers only the contiguous station prefix with original keys and actors",async()=>{
 attach([row(1),row(2),row(3,false),row(4)]);const original=structuredClone(globalThis.replayRows);const report=await syncStationOfflineOutboxBatches(id(1),id(4));
 assert.equal(report.completed,2);assert.equal(report.stopped,true);assert.deepEqual(globalThis.replayed.map(e=>e.deviceSequence),[1,2]);
 for(let i=0;i<2;i++){assert.equal(globalThis.replayed[i].checkout.idempotencyKey,original[i].idempotencyKey);assert.equal(globalThis.replayed[i].operator.employeeId,original[i].snapshot.employeeId);}
 assert.deepEqual(globalThis.replayRows.slice(2),original.slice(2));
});
test("an earlier legacy event blocks station replay without reordering or modifying it",async()=>{
 attach([row(1,false),row(2)]);const original=structuredClone(globalThis.replayRows);await syncStationOfflineOutboxBatches(id(1),id(4));assert.deepEqual(globalThis.replayed,[]);assert.deepEqual(globalThis.replayRows,original);
});
test("replaced device credential cannot adopt the original station queue",async()=>{
 attach([row(1)]);globalThis.replayIdentity.credential.deviceId=id(99);const original=structuredClone(globalThis.replayRows);await syncStationOfflineOutboxBatches(id(1),id(4));assert.deepEqual(globalThis.replayed,[]);assert.deepEqual(globalThis.replayRows,original);
});
test("permanent denial stops in review and preserves the sale plus all later sequences",async()=>{
 attach([row(1),row(2)]);globalThis.replayStatus=403;const original=structuredClone(globalThis.replayRows);await syncStationOfflineOutboxBatches(id(1),id(4));assert.equal(globalThis.replayRows[0].state,"CONFLICT");assert.equal(globalThis.replayRows[0].idempotencyKey,original[0].idempotencyKey);assert.deepEqual(globalThis.replayRows[0].payload,original[0].payload);assert.deepEqual(globalThis.replayRows[1],original[1]);assert.equal(globalThis.replayed.length,1);
});
test("transient failure retains original retry identity and backs off before later delivery",async()=>{
 attach([row(1),row(2)]);globalThis.replayStatus=503;const original=structuredClone(globalThis.replayRows);await syncStationOfflineOutboxBatches(id(1),id(4));assert.equal(globalThis.replayRows[0].state,"LOCAL_PENDING");assert.ok(globalThis.replayRows[0].nextRetryAt);assert.deepEqual(globalThis.replayRows[0].payload,original[0].payload);assert.equal(globalThis.replayRows[0].idempotencyKey,original[0].idempotencyKey);assert.deepEqual(globalThis.replayRows[1],original[1]);
});
test("bounded recovery makes progress without changing queue capacity or discarding remaining rows",async()=>{
 attach([row(1),row(2),row(3),row(4)]);const report=await syncStationOfflineOutboxBatches(id(1),id(4));assert.equal(report.completed,3);assert.equal(globalThis.replayRows[3].state,"LOCAL_PENDING");assert.equal(globalThis.replayed.length,3);
});

function outageRow(sequence) {
 const e=row(sequence);delete e.payload.offline.operatorManifest;
 Object.assign(e.payload.offline,{outage:{version:1,mode:'ACTIVE_PROCESS_CASH_OUTAGE',permitId:id(30),processNonce:'a'.repeat(64),elapsedMs:2000},deviceId:e.deviceId,shiftId:e.shiftId,localReceiptReference:e.localReference});
 Object.assign(e.payload.checkout,{idempotencyKey:e.idempotencyKey,storeId:e.storeId,registerId:e.registerId,customerId:null,openTicketId:null,diningOptionId:null,loyaltyRedemptionPoints:0,payments:[{paymentMethodId:id(9),tenderedAmount:'1.00',referenceNumber:'',note:''}]});
 Object.assign(e.snapshot,{organizationId:e.organizationId,deviceId:e.deviceId,storeId:e.storeId,registerId:e.registerId,capturedAt:e.payload.offline.createdAt,localReceiptReference:e.localReference,subtotalMinor:100,discountMinor:0,taxMinor:0,changeMinor:0});
 return e;
}
test('new outage evidence uses only dedicated replay; corrupt immutable custody stops later sequences',async()=>{
 attach([outageRow(1),row(2)]);globalThis.outageReplayCount=0;globalThis.outageEvidenceChanged=false;
 await syncStationOfflineOutboxBatches(id(1),id(4));assert.equal(globalThis.outageReplayCount,1);assert.equal(globalThis.replayRows[0].state,'SYNCED');assert.equal(globalThis.replayed[0].permitId,id(30));assert.equal('operator' in globalThis.replayed[0],false);
 attach([outageRow(1),row(2)]);globalThis.outageEvidenceChanged=true;globalThis.outageReplayCount=0;
 await syncStationOfflineOutboxBatches(id(1),id(4));assert.equal(globalThis.outageReplayCount,0);assert.equal(globalThis.replayRows[0].state,'CONFLICT');assert.equal(globalThis.replayRows[1].state,'LOCAL_PENDING');globalThis.outageEvidenceChanged=false;
});
