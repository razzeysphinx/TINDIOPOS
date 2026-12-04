import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {LOCAL_MIGRATIONS} from '../src/db/schema.ts';

// Production SQL/storage/total/authorization code; native cryptography and protected
// storage are the only authority substitutes. These tests do not certify hardware.
const hook=registerHooks({resolve(s,c,next){
 const stub=s==='expo-crypto'?`export const CryptoDigestAlgorithm={SHA256:'sha256'};export const randomUUID=()=>globalThis.crypto.randomUUID();export const digestStringAsync=async(a,s)=>globalThis.offlineTestDigest(s);`:
 s.endsWith('/db/database')||s==='./database'?`export async function getTindioDatabase(){return globalThis.offlineTestDb;}`:
 s.endsWith('/lib/secure-storage')?`export const secureStorage={getItem:async k=>globalThis.offlineTestSecure.get(k)??null,setItem:async(k,v)=>{if(globalThis.failSecureWrite)throw Error('secure store unavailable');globalThis.offlineTestSecure.set(k,v);}};`:
 s.endsWith('/modules/tindio-offline-verifier')?`export async function consumeOfflineTrustedTimeProof(){if(globalThis.failTrustedTime)throw Error('unavailable');return {attestationId:'test-attestation',trustedTimeSec:1796010001,trustedSequence:++globalThis.offlineTestSequence};}`:
 s==='./station-offline-store'?`export async function readPreparedStationOfflineManifest(){return globalThis.offlineTestManifest;}`:null;
 if(stub)return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stub)};
 if(s.startsWith('.')&&c.parentURL?.startsWith('file:')){
  for(const ext of ['.ts','/index.ts']){const u=new URL(s+ext,c.parentURL);if(existsSync(fileURLToPath(u)))return {shortCircuit:true,url:u.href};}
 }
 return next(s,c);
}});
const store=await import('../src/features/station/station-offline-checkout-store.ts');
const workspaceStore=await import('../src/features/station/station-offline-workspace-store.ts');
const outbox=await import('../src/db/outbox.ts');const custody=await import('../src/features/offline/transaction-custody.ts');hook.deregister();
const id=n=>'a1000000-0000-4000-8000-'+String(n).padStart(12,'0');
const workspace={version:1,organizationId:id(1),deviceId:id(2),storeId:id(3),registerId:id(4),employeeId:id(5),operatorSessionId:id(6),policyId:id(7),policyVersion:2,permissionVersion:3,organizationName:'Fixture',storeName:'Store',registerName:'Register',currencyCode:'PHP',shiftId:id(8),preparedAt:'2026-11-30T00:00:00Z',inventoryPolicy:'UNTRACKED_ITEMS_ONLY',items:[{productId:id(9),variantId:null,name:'Bread',sku:null,unit:'piece',priceMinor:125,categoryId:null,barcode:'BREAD',favoritePosition:1}],categories:[],cashPaymentMethods:[{id:id(10),name:'Cash'}],unsupportedCount:0};
const scope={manifestId:id(11),verifierId:id(12),organizationId:id(1),deviceId:id(2),storeId:id(3),registerId:id(4),employeeId:id(5),policyVersion:2,permissionVersion:3,revocationCheckpoint:1,expiresAtSec:1796013600,trustedTimeAttestationId:'test-attestation',trustedTimeMinimumSequence:1};
const session={kind:'OFFLINE_INDIVIDUAL_OPERATOR',...scope,displayName:'Fixture Operator',policyId:id(7),permissionCodes:['pos.access','sales.create','payments.accept'],operations:['CASH_SALE_CREATE'],trustedTimeSec:1796010000,trustedSequence:1};
const {categoryId,barcode,favoritePosition,...cashItem}=workspace.items[0];
const items=[{...cashItem,quantity:2}];
async function fixture(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 for(const m of LOCAL_MIGRATIONS){if(m.version===5)db.exec('ALTER TABLE outbox_events ADD COLUMN device_sequence INTEGER');db.exec(m.sql);}
 let chain=Promise.resolve();
 const api={async getFirstAsync(s,...p){return db.prepare(s).get(...p);},async getAllAsync(s,...p){return db.prepare(s).all(...p);},async runAsync(s,...p){if(globalThis.failOfflineCommit&&s.startsWith('UPDATE station_offline_checkout_intents SET state=\'ACCEPTED\''))throw Error('injected disk failure');return db.prepare(s).run(...p);},withExclusiveTransactionAsync(fn){const task=chain.then(async()=>{db.exec('BEGIN IMMEDIATE');try{const r=await fn(api);db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}});chain=task.catch(()=>{});return task;}};
 globalThis.offlineTestDb=api;globalThis.offlineTestDigest=s=>createHash('sha256').update(s).digest('hex');globalThis.offlineTestSecure=new Map();globalThis.offlineTestSequence=1;globalThis.failOfflineCommit=false;globalThis.failTrustedTime=false;globalThis.failSecureWrite=false;globalThis.offlineTestManifest={scope};
 const prepared=await workspaceStore.persistPreparedOfflineWorkspace(workspace,scope,6);
 return {db,context:{...prepared,session},close(){db.close();}};
}
test('atomic local sale survives reload, retries once, retains receipt and allows next sale',async()=>{
 const f=await fixture();try{
  await store.saveOfflineCart(workspace,items);
  const [a,b]=await Promise.all([store.prepareOfflineCheckout(f.context,items,500),store.prepareOfflineCheckout(f.context,items,500)]);assert.equal(a.payload.idempotencyKey,b.payload.idempotencyKey);
  const event=await store.acceptPreparedOfflineCheckout(f.context,a);
  assert.equal(event.snapshot.totalMinor,250);assert.equal(event.snapshot.changeMinor,250);assert.equal(event.deviceSequence,1);
  assert.equal(f.db.prepare('SELECT count(*) n FROM station_cash_drafts').get().n,0);
  assert.equal(f.db.prepare('SELECT count(*) n FROM local_receipts').get().n,1);
  const restored=await store.readOfflineCheckout(id(1),id(2));assert.equal(restored.state,'ACCEPTED');
  assert.equal((await outbox.readOutboxEventForKey(id(1),a.payload.idempotencyKey)).localReference,event.localReference);
  await assert.rejects(store.saveOfflineCart(workspace,items),/Recover/);
  assert.equal((await store.acceptPreparedOfflineCheckout(f.context,a)).eventId,event.eventId);
  assert.equal(f.db.prepare('SELECT count(*) n FROM outbox_events').get().n,1);
  await store.acknowledgeOfflineCheckout(f.context,restored);
  await store.saveOfflineCart(workspace,[{...cashItem,quantity:1}]);
  // A delayed retry must not erase the next cart or consume another sequence.
  await store.acceptPreparedOfflineCheckout(f.context,a);
  assert.equal((await store.readOfflineCart(workspace))[0].quantity,1);
  const next=await store.prepareOfflineCheckout(f.context,[{...cashItem,quantity:1}],200);const second=await store.acceptPreparedOfflineCheckout(f.context,next);
  assert.equal(second.deviceSequence,2);assert.notEqual(second.eventId,event.eventId);
  assert.equal(f.db.prepare('SELECT count(*) n FROM local_receipts').get().n,2);
 }finally{f.close();}
});
test('commit failure rolls back outbox, receipt, sequence, intent and cart together',async()=>{
 const f=await fixture();try{
  await store.saveOfflineCart(workspace,items);const intent=await store.prepareOfflineCheckout(f.context,items,500);
  globalThis.failOfflineCommit=true;await assert.rejects(store.acceptPreparedOfflineCheckout(f.context,intent),/DURABLE_ENQUEUE_FAILED/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM outbox_events').get().n,0);assert.equal(f.db.prepare('SELECT count(*) n FROM local_receipts').get().n,0);
  assert.equal((await store.readOfflineCheckout(id(1),id(2))).state,'PREPARED');assert.equal((await store.readOfflineCart(workspace))[0].quantity,2);
  assert.equal(f.db.prepare('SELECT state FROM station_cash_checkout_intents').get().state,'PREPARED');
  globalThis.failOfflineCommit=false;const event=await store.acceptPreparedOfflineCheckout(f.context,intent);assert.equal(event.deviceSequence,1);assert.equal(event.eventId,intent.payload.eventId);
 }finally{f.close();}
});
test('tampered price, amount, actor or manifest cannot produce a local payment',async()=>{
 const f=await fixture();try{
  await assert.rejects(store.saveOfflineCart(workspace,[{...items[0],priceMinor:1}]),/differs/);await assert.rejects(store.saveOfflineCart(workspace,[{...items[0],quantity:10000}]));
  await store.saveOfflineCart(workspace,items);const intent=await store.prepareOfflineCheckout(f.context,items,500);
  for(const patch of [{totalMinor:1},{currencyCode:'USD'},{employeeId:id(90)},{manifestId:id(90)}])await assert.rejects(store.acceptPreparedOfflineCheckout(f.context,{...intent,payload:{...intent.payload,...patch}}));
  globalThis.failTrustedTime=true;await assert.rejects(store.acceptPreparedOfflineCheckout(f.context,intent),/TRUSTED_TIME/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM outbox_events').get().n,0);assert.equal((await store.readOfflineCart(workspace)).length,1);
 }finally{f.close();}
});
test('protected workspace hash rejects changed or corrupt SQLite without deleting saved data',async()=>{
 const f=await fixture();try{
  assert.deepEqual((await workspaceStore.readPreparedOfflineWorkspace(id(2))).workspace,workspace);
  f.db.prepare('UPDATE station_offline_workspaces SET workspace_json=?').run(JSON.stringify({...workspace,currencyCode:'USD'}));
  await assert.rejects(workspaceStore.readPreparedOfflineWorkspace(id(2)),/verified/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM station_offline_workspaces').get().n,1);assert.equal(globalThis.offlineTestSecure.size,1);
 }finally{f.close();}
});
test('failed protected pointer write leaves no reachable authority and retains SQLite snapshot',async()=>{
 const f=await fixture();try{
  globalThis.offlineTestSecure.clear();globalThis.failSecureWrite=true;await assert.rejects(workspaceStore.persistPreparedOfflineWorkspace(workspace,scope,6),/secure store/);
  assert.equal(await workspaceStore.readPreparedOfflineWorkspace(id(2)),null);assert.equal(f.db.prepare('SELECT count(*) n FROM station_offline_workspaces').get().n,1);
 }finally{f.close();}
});

test('orphaned unacknowledged offline intent still blocks account and station release',async()=>{const f=await fixture();try{await store.saveOfflineCart(workspace,items);await store.prepareOfflineCheckout(f.context,items,500);f.db.exec('DELETE FROM station_cash_checkout_intents;DELETE FROM station_cash_drafts');const result=await custody.canReleaseTransactionCustody();assert.equal(result.ok,false);assert.equal(result.summary.stationCheckoutIntents,1);assert.equal(result.summary.organizationCount,1);}finally{f.close();}});

test('online financial cart cannot be changed or accepted through legacy offline storage',async()=>{
 const f=await fixture();try{
  await store.saveOfflineCart(workspace,items);
  const envelope=JSON.stringify({version:1,items,pricing:{discountId:id(70),taxRateId:id(71)}});
  f.db.prepare('UPDATE station_cash_drafts SET items_json=?').run(envelope);
  await assert.rejects(store.readOfflineCart(workspace),/online pricing context/);
  await assert.rejects(store.saveOfflineCart(workspace,items),/online pricing context/);
  assert.equal(f.db.prepare('SELECT items_json FROM station_cash_drafts').get().items_json,envelope);
  assert.equal(f.db.prepare('SELECT count(*) n FROM outbox_events').get().n,0);
 }finally{f.close();}
});
