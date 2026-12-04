import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LOCAL_MIGRATIONS } from '../src/db/schema.ts';

const hooks=registerHooks({resolve(s,c,next){
 const stub=s.endsWith('/db/database')||s==='./database'?`export async function getTindioDatabase(){return globalThis.outageDb;}`:
 s==='./station-offline-workspace-store'?`export const offlineWorkspaceDigest=async s=>globalThis.outageHash(s);`:
 s.endsWith('/modules/tindio-offline-verifier')?`export function invalidateStationOutagePermit(){globalThis.outageInvalid=true;}export async function readStationOutageAcceptance(id){globalThis.outageReads++;if(globalThis.outageInvalid||globalThis.outageReads===globalThis.outageInvalidateAt)throw Error('OUTAGE_AUTHORITY_UNAVAILABLE');return {permitId:id,processNonce:globalThis.outageClaims.processNonce,elapsedMs:1200+globalThis.outageReads,claimsJson:JSON.stringify(globalThis.outageClaims)};}`:
 c.parentURL?.endsWith('/station-outage-recovery.ts')&&s==='../../lib/env'?`export const mobileEnvironment={stationOutageEnabled:true};`:
 c.parentURL?.endsWith('/station-outage-recovery.ts')&&s==='../outbox/outbox-sync'?`export async function syncStationOfflineOutboxBatches(){await globalThis.outageSync?.();}`:
 c.parentURL?.endsWith('/station-outage-recovery.ts')&&s==='./station-api'?`export class StationApiError extends Error{constructor(reason){super(reason);this.reason=reason;}}export async function inspectStationOutageRecovery(i,g,p){return globalThis.outageRemote(p);}export async function closeStationOutagePermit(i,g,c){globalThis.outageClosures.push(c);if(globalThis.outageCloseWaiting)throw new StationApiError('OUTAGE_STILL_ACTIVE');return {ok:true,state:'CLOSED',permitId:c.permitId,acceptedSales:c.acceptedEvents.length,acceptedTotalMinor:c.acceptedTotalMinor};}`:null;
 if(stub)return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stub)};
 if(s.startsWith('.')&&c.parentURL?.startsWith('file:'))for(const ext of ['.ts','/index.ts']){const url=new URL(s+ext,c.parentURL);if(existsSync(fileURLToPath(url)))return {shortCircuit:true,url:url.href};}
 return next(s,c);
}});
const store=await import('../src/features/station/station-outage-store.ts');
const outbox=await import('../src/db/outbox.ts');
const { stationOutageReplayEvent }=await import('../src/features/station/station-outage-event.ts');
const { isStationOfflineOperatorEvent }=await import('../src/features/outbox/outbox-types.ts');
const workspace=await import('../src/features/station/station-workspace-store.ts');
const bridge=await import('../src/features/station/station-outage-cashier-custody.ts');
const {recoverStationOutagePermits}=await import('../src/features/station/station-outage-recovery.ts');
hooks.deregister();
const id=n=>`c1000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const w={version:1,organizationId:id(1),deviceId:id(2),storeId:id(3),registerId:id(4),employeeId:id(5),operatorSessionId:id(6),policyId:id(7),policyVersion:2,permissionVersion:3,organizationName:'Fixture',storeName:'Store',registerName:'Register',currencyCode:'PHP',shiftId:id(8),preparedAt:'2026-12-02T00:00:00Z',inventoryPolicy:'UNTRACKED_ITEMS_ONLY',items:[{productId:id(9),variantId:null,name:'Bread',sku:null,unit:'piece',priceMinor:125,categoryId:null,barcode:'BREAD',favoritePosition:null}],categories:[],cashPaymentMethods:[{id:id(10),name:'Cash'}],unsupportedCount:0};
const hash=s=>createHash('sha256').update(s).digest('hex');
const claims={version:1,mode:'ACTIVE_PROCESS_CASH_OUTAGE',permitId:id(11),organizationId:w.organizationId,deviceId:w.deviceId,storeId:w.storeId,registerId:w.registerId,employeeId:w.employeeId,operatorSessionId:w.operatorSessionId,operatorKind:'INDIVIDUAL_OPERATOR',policyId:w.policyId,policyVersion:2,permissionVersion:3,permissionCodes:['pos.access','sales.create','payments.accept'],shiftId:w.shiftId,processNonce:'a'.repeat(64),workspaceSha256:hash(JSON.stringify(w)),currencyCode:'PHP',inventoryPolicy:w.inventoryPolicy,paymentKind:'CASH',issuedAtSec:1796169600,expiresAtSec:1796169900,operatorGrantExpiresAtSec:1796170200,maxSales:2,maxSaleMinor:375,maxTotalMinor:375};
const input=(n=20,quantity=2)=>({eventId:id(n),idempotencyKey:id(n+100),items:[{productId:id(9),variantId:null,quantity}],tenderedMinor:500});
async function fixture(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 for(const m of LOCAL_MIGRATIONS){if(m.version===5)db.exec('ALTER TABLE outbox_events ADD COLUMN device_sequence INTEGER');db.exec(m.sql);}
 let chain=Promise.resolve();
 const api={async getFirstAsync(s,...p){return db.prepare(s).get(...p);},async getAllAsync(s,...p){return db.prepare(s).all(...p);},async runAsync(s,...p){return db.prepare(s).run(...p);},withExclusiveTransactionAsync(fn){const task=chain.then(async()=>{db.exec('BEGIN IMMEDIATE');try{const value=await fn(api);if(globalThis.outageCommitBarrier)await globalThis.outageCommitBarrier();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}});chain=task.catch(()=>{});return task;}};
 globalThis.outageDb=api;globalThis.outageClaims=structuredClone(claims);globalThis.outageHash=hash;globalThis.outageReads=0;globalThis.outageInvalid=false;globalThis.outageInvalidateAt=-1;globalThis.outageCommitBarrier=null;
 globalThis.outageClosures=[];globalThis.outageCloseWaiting=false;globalThis.outageSync=null;
 globalThis.outageRemote=()=>({ok:true,permit:structuredClone(claims),state:'OPEN',usedSales:0,usedTotalMinor:0,events:[]});
 const context={permit:structuredClone(claims),workspace:structuredClone(w),workspaceJson:JSON.stringify(w),signedPermit:'native-verified-fixture',employeeName:'Original employee'};
 await store.persistStationOutagePermit(context);
 return {db,context,close:()=>db.close(),count:table=>db.prepare(`SELECT count(*) n FROM ${table}`).get().n};
}
const noop=async()=>{};

test('one atomic acceptance preserves original actor, receipt, device FIFO and allowance; retry survives lost authority',async()=>{
 const f=await fixture();try{
  let callbacks=0;const event=await store.acceptStationOutageCashSale(f.context,input(),async()=>{callbacks++;});
  assert.equal(event.snapshot.employeeId,id(5));assert.equal(event.snapshot.totalMinor,250);assert.equal(event.deviceSequence,1);
  assert.equal(f.count('local_receipts'),1);assert.equal(f.count('station_outage_events'),1);
  assert.equal(f.db.prepare('SELECT used_total_minor FROM station_outage_permits').get().used_total_minor,250);
  const replay=stationOutageReplayEvent(event);assert.ok(replay);assert.equal(isStationOfflineOperatorEvent(event),true);
  assert.equal(event.payload.offline.operatorManifest,undefined);await store.assertSavedStationOutageEvent(replay);
  globalThis.outageInvalid=true;
  assert.equal((await store.acceptStationOutageCashSale(f.context,input(),noop)).eventId,event.eventId);
  assert.equal(callbacks,1);assert.equal(f.count('outbox_events'),1);
  await assert.rejects(store.acceptStationOutageCashSale(f.context,input(21,1),noop),/AUTHORITY/);
 }finally{f.close();}
});

test('concurrent distinct sales serialize the total allowance and commit only the affordable one',async()=>{
 const f=await fixture();try{
  const results=await Promise.allSettled([store.acceptStationOutageCashSale(f.context,input(20),noop),store.acceptStationOutageCashSale(f.context,input(21),noop)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.count('outbox_events'),1);
  assert.equal(f.count('local_receipts'),1);assert.equal(f.count('station_outage_events'),1);
  assert.equal(f.db.prepare('SELECT next_sequence FROM device_sync_state').get().next_sequence,2);
 }finally{f.close();}
});

test('same-key concurrent changed cash cannot masquerade as an accepted retry',async()=>{
 const f=await fixture();try{
  const results=await Promise.allSettled([store.acceptStationOutageCashSale(f.context,input(),noop),store.acceptStationOutageCashSale(f.context,{...input(),tenderedMinor:600},noop)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.count('outbox_events'),1);
  assert.match(results.find(r=>r.status==='rejected').reason.message,/IDENTITY/);
 }finally{f.close();}
});

test('disk/cart handoff failure and lifecycle loss during acceptance roll back receipt, budget and sequence',async()=>{
 for(const lifecycle of [false,true]){
  const f=await fixture();try{
   if(lifecycle)globalThis.outageInvalidateAt=2;
   await assert.rejects(store.acceptStationOutageCashSale(f.context,input(),async()=>{if(!lifecycle)throw Error('disk write failed');}));
   assert.equal(f.count('outbox_events'),0);assert.equal(f.count('local_receipts'),0);assert.equal(f.count('station_outage_events'),0);
   assert.equal(f.db.prepare('SELECT used_sales,used_total_minor FROM station_outage_permits').get().used_sales,0);
  }finally{f.close();}
 }
});

test('signed-claim/workspace tampering, foreign actor, modifiers, fractional quantities and over-limit amounts fail closed',async()=>{
 const f=await fixture();try{
  for(const [context,draft] of [[{...f.context,permit:{...claims,maxSales:99}},input()],
    [{...f.context,workspaceJson:JSON.stringify({...w,employeeId:id(50)})},input()],
    [f.context,input(20,0.5)],[f.context,input(20,5)],
    [f.context,{...input(),items:[{...input().items[0],modifierOptionIds:[id(90)]}]}],
    [{...f.context,workspace:{...w,items:[{...w.items[0],isVariablePrice:true}]}},input()]]){
   await assert.rejects(store.acceptStationOutageCashSale(context,draft,noop));
  }
  assert.equal(f.count('outbox_events'),0);
 }finally{f.close();}
});

test('event evidence corruption or cross-protocol markers cannot enter account/legacy replay',async()=>{
 const f=await fixture();try{
  const event=await store.acceptStationOutageCashSale(f.context,input(),noop);
  assert.equal(stationOutageReplayEvent({...event,payload:{...event.payload,offline:{...event.payload.offline,operatorManifest:{}}}}),null);
  const replay=stationOutageReplayEvent(event);
  await assert.rejects(store.assertSavedStationOutageEvent({...replay,expectedTotalMinor:251}),/EVIDENCE/);
  for(const patch of [{customerId:id(90)},{loyaltyRedemptionPoints:1},{taxRateId:id(90)}])assert.equal(stationOutageReplayEvent({...event,payload:{...event.payload,checkout:{...event.payload.checkout,...patch}}}),null);
 }finally{f.close();}
});

test('closure inventory requires every original event officially acknowledged and preserves debit',async()=>{
 const f=await fixture();try{
  const event=await store.acceptStationOutageCashSale(f.context,input(),noop);
  await assert.rejects(store.readStationOutageClosure(claims),/UNRESOLVED/);
  await outbox.markOutboxEventSynced({organizationId:id(1),eventId:event.eventId,serverSaleId:id(500),officialReceiptNumber:1,syncedAt:'2026-12-02T01:00:00.000Z'});
  assert.deepEqual(await store.readStationOutageClosure(claims),{permitId:id(11),acceptedEvents:[{eventId:input().eventId,idempotencyKey:input().idempotencyKey}],acceptedTotalMinor:250});
  assert.equal(f.db.prepare('SELECT used_sales FROM station_outage_permits').get().used_sales,1);
 }finally{f.close();}
});

test('closure waits for an acceptance already finishing commit and cannot close a stale empty inventory',async()=>{
 const f=await fixture();let release;
 const barrier=new Promise(resolve=>{release=resolve;});let entered;
 const reached=new Promise(resolve=>{entered=resolve;});
 try{
  globalThis.outageCommitBarrier=async()=>{entered();await barrier;};
  const accepting=store.acceptStationOutageCashSale(f.context,input(),noop);
  await reached;globalThis.outageCommitBarrier=null;globalThis.outageInvalid=true;
  let settled=false;
  const closing=store.readStationOutageClosure(claims).then(value=>({value}),error=>({error})).finally(()=>{settled=true;});
  await new Promise(resolve=>setImmediate(resolve));
  const waited=!settled;release();await accepting;const result=await closing;
  assert.equal(waited,true,'Closure must wait behind the accepted sale commit');
  assert.match(result.error?.message??'',/OUTAGE_UNRESOLVED/);assert.equal(f.count('station_outage_events'),1);
 }finally{release?.();globalThis.outageCommitBarrier=null;f.close();}
});

const scope={organizationId:id(1),deviceId:id(2),storeId:id(3),registerId:id(4),employeeId:id(5)};
const draftFor=(quantity=2)=>({...workspace.emptyWorkspaceDraft(),cart:[{productId:id(9),variantId:null,categoryId:null,productName:'Bread',variantName:null,sku:null,barcode:'BREAD',unit:'piece',priceMinor:125,imageUrl:null,isVariablePrice:false,allowFractionalQuantity:false,hasModifiers:false,quantity,manualPriceMinor:null,modifierOptionIds:[],modifiers:[],itemNote:null}]});
test('main workspace cart transfers atomically and same-permit subsequent drafts coexist with saved receipts',async()=>{
 const f=await fixture();try{
  const draft=draftFor();await workspace.saveWorkspaceDraft(scope,draft);
  const sale=await bridge.acceptOutageCashierDraft(f.context,scope,draft,{eventId:id(80),idempotencyKey:id(81),tenderedMinor:500});
  assert.equal(sale.snapshot.totalMinor,250);assert.equal(f.count('station_workspace_states'),0);assert.equal(f.count('local_receipts'),1);
  await bridge.saveOutageCashierDraft(f.context,scope,draftFor(2));
  await assert.rejects(bridge.acceptOutageCashierDraft(f.context,scope,draftFor(2),{eventId:id(82),idempotencyKey:id(83),tenderedMinor:500}),/LIMIT/);
  assert.equal((await workspace.readWorkspaceState(scope)).draft.cart[0].quantity,2);
  assert.equal(f.count('local_receipts'),1);assert.equal(f.count('station_outage_events'),1);
  await assert.rejects(bridge.saveOutageCashierDraft({...f.context,permit:{...claims,permitId:id(99)}},scope,draftFor(1)),/original saved/);
 }finally{f.close();}
});
test('lost authority after cart handoff rolls back to the exact main POS draft',async()=>{
 const f=await fixture();try{
  const draft=draftFor();await workspace.saveWorkspaceDraft(scope,draft);const original=await workspace.readWorkspaceState(scope);
  globalThis.outageInvalidateAt=2;
  await assert.rejects(bridge.acceptOutageCashierDraft(f.context,scope,draft,{eventId:id(80),idempotencyKey:id(81),tenderedMinor:500}),/AUTHORITY/);
  assert.deepEqual(await workspace.readWorkspaceState(scope),original);assert.equal(f.count('local_receipts'),0);
  assert.equal(f.db.prepare('SELECT used_sales FROM station_outage_permits').get().used_sales,0);
 }finally{f.close();}
});
test('a prepared online checkout cannot fall through to a new offline sale',async()=>{
 const f=await fixture();try{
  const draft=draftFor();await workspace.saveWorkspaceDraft(scope,draft);
  const checkout={storeId:id(3),registerId:id(4),idempotencyKey:id(150),customerId:null,loyaltyRedemptionPoints:0,discountId:null,taxRateId:null,diningOptionId:null,openTicketId:null,discountApproval:{version:1,requestId:null,expectedTotalMinor:250},items:draft.cart.map(l=>({productId:l.productId,variantId:l.variantId,quantity:l.quantity,unitPriceMinor:null,modifierOptionIds:[],itemNote:null})),payments:[{paymentMethodId:id(10),tenderedAmount:'5.00',referenceNumber:'',note:''}]};
  const original=await workspace.reserveWorkspaceCheckout(scope,draft,checkout,id(6));
  await assert.rejects(bridge.acceptOutageCashierDraft(f.context,scope,draft,{eventId:id(80),idempotencyKey:id(81),tenderedMinor:500}),/custody changed/);
  assert.deepEqual(await workspace.readWorkspaceState(scope),original);assert.equal(f.count('local_receipts'),0);
 }finally{f.close();}
});
test('unsupported pricing, fractional quantity and options never transfer the cart',async()=>{
 const f=await fixture();try{
  for(const draft of [{...draftFor(),taxRateId:id(100)},{...draftFor(),discountId:id(100)},draftFor(.5),{...draftFor(),cart:[{...draftFor().cart[0],itemNote:'note'}]}])assert.throws(()=>bridge.outageDraftItems(f.context,draft));
  const page=bridge.browseOutageCatalog(f.context,{categoryId:null,favoritesOnly:false,barcode:'BREAD',offset:0,pageSize:12},'');assert.equal(page.items.length,1);assert.equal(page.browse.total,1);
 }finally{f.close();}
});
const identity={organizationId:id(1),credential:{deviceId:id(2)},binding:{storeId:id(3),registerId:id(4)}},grant={operator:{kind:'INDIVIDUAL_OPERATOR',employeeId:id(5)}};
test('lost issuance response discovers and closes only an unused expired permit without installing authority',async()=>{
 const f=await fixture();try{
  f.db.prepare('DELETE FROM station_outage_permits').run();
  assert.equal((await recoverStationOutagePermits(identity,grant)).ready,true);
  assert.deepEqual(globalThis.outageClosures,[{permitId:id(11),acceptedEvents:[],acceptedTotalMinor:0}]);assert.equal(globalThis.outageInvalid,true);assert.equal(f.count('local_receipts'),0);
 }finally{f.close();}
});
test('active or missing-evidence permits cannot silently reset cash exposure',async()=>{
 const f=await fixture();try{
  globalThis.outageCloseWaiting=true;assert.equal((await recoverStationOutagePermits(identity,grant)).waiting,true);
  assert.equal(f.db.prepare('SELECT state FROM station_outage_permits').get().state,'OPEN');
  f.db.prepare('DELETE FROM station_outage_permits').run();globalThis.outageRemote=()=>({permit:claims,state:'OPEN',usedSales:1,usedTotalMinor:125,events:[{eventId:id(90),idempotencyKey:id(91),totalMinor:125,state:'APPLIED'}]});
  await assert.rejects(recoverStationOutagePermits(identity,grant),/Missing original/);
 }finally{f.close();}
});
test('recovery synchronizes original events and repairs a lost closure acknowledgement without another debit',async()=>{
 const f=await fixture();try{
  const event=await store.acceptStationOutageCashSale(f.context,input(),noop);
  globalThis.outageSync=()=>outbox.markOutboxEventSynced({organizationId:id(1),eventId:event.eventId,serverSaleId:id(500),officialReceiptNumber:1,syncedAt:'2026-12-02T01:00:00.000Z'});
  globalThis.outageRemote=()=>({permit:claims,state:'CLOSED',usedSales:1,usedTotalMinor:250,events:[{eventId:event.eventId,idempotencyKey:event.idempotencyKey,totalMinor:250,state:'APPLIED'}]});
  assert.equal((await recoverStationOutagePermits(identity,grant)).ready,true);assert.equal(globalThis.outageClosures.length,0);
  assert.equal(f.db.prepare('SELECT state,used_sales FROM station_outage_permits').get().state,'CLOSED');assert.equal(f.count('local_receipts'),1);
 }finally{f.close();}
});
