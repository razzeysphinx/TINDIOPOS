import assert from "node:assert/strict";import test from "node:test";import {registerHooks} from "node:module";import {DatabaseSync} from "node:sqlite";
const hook=registerHooks({resolve(s,c,next){
 if(c.parentURL?.endsWith("/station-offline-store.ts")&&s==="../../lib/secure-storage")return {shortCircuit:true,url:"data:text/javascript,export const secureStorage={getItem:k=>globalThis.offlineStore.getItem(k),setItem:(k,v)=>globalThis.offlineStore.setItem(k,v),removeItem:k=>globalThis.offlineStore.removeItem(k)}"};
 if(c.parentURL?.endsWith("/station-offline-reconnect.ts")){
  const source=s==="../../../modules/tindio-offline-verifier"?"export async function deleteOfflineVerifier(id){globalThis.offlineDeletes.push(id);if(globalThis.cleanupFails)throw Error('cleanup');}":
   s==="../offline/transaction-custody"?"export async function getTransactionCustodySummary(){if(globalThis.summaryFails)throw Error('storage');return structuredClone(globalThis.retainedFinancialWork);}":
   s==="./station-api"?"export class StationApiError extends Error{constructor(reason,status){super(reason);this.reason=reason;this.status=status;}};export async function revalidateStationOfflineManifest(){globalThis.revalidateCalls++;return globalThis.offlineRevalidate();}":null;
  if(source)return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(source)};
  if(s==="./station-offline-store")return {shortCircuit:true,url:new URL("./station-offline-store.ts",c.parentURL).href};
 }
 if(c.parentURL?.endsWith("/station-delivery-custody.ts")&&s==="../../db/database")return {shortCircuit:true,url:"data:text/javascript,export async function getTindioDatabase(){return globalThis.offlineRecoveryDatabase;}"};
 return next(s,c);
}});
const store=await import("../src/features/station/station-offline-store.ts"),reconnect=await import("../src/features/station/station-offline-reconnect.ts"),{assertStationDeliveryReady}=await import("../src/features/station/station-delivery-custody.ts");hook.deregister();
const id=n=>"33000000-0000-4000-8000-"+String(n).padStart(12,"0");
const identity={organizationId:id(1),credential:{deviceId:id(2)}},key="tindio.pos.offline-manifest."+id(2);
const prepared={version:1,manifest:"synthetic-signed-manifest",keyId:"test-key",preparedAt:"2026-11-30T00:00:00Z",scope:{manifestId:id(3),organizationId:id(1),storeId:id(4),registerId:id(5),deviceId:id(2),employeeId:id(6),verifierId:id(7),policyVersion:1,permissionVersion:2,revocationCheckpoint:3,trustedTimeAttestationId:"synthetic-attestation-1",trustedTimeMinimumSequence:1,expiresAtSec:1796010000,manifestSha256:"a".repeat(64)}};
const current={ok:true,state:"CURRENT",manifestId:id(3),verifierId:id(7),policyVersion:1,permissionVersion:2,revocationCheckpoint:3,expiresAt:new Date(prepared.scope.expiresAtSec*1000).toISOString()};
function attach(value=JSON.stringify(prepared)){
 const map=new Map(value===null?[]:[[key,value]]);globalThis.offlineDeletes=[];globalThis.cleanupFails=false;globalThis.summaryFails=false;globalThis.revalidateCalls=0;
 globalThis.retainedFinancialWork={unknownCheckout:"original-key",employeeId:id(6),outboxState:"LOCAL_PENDING",draft:[{quantity:2}]};
 globalThis.offlineStore={async getItem(k){return map.get(k)??null;},async setItem(k,v){map.set(k,v);},async removeItem(k){map.delete(k);}};
 globalThis.offlineRevalidate=async()=>current;return map;
}
test("missing manifest is distinct from corrupt metadata, which is retained and blocks recovery",async()=>{
 attach(null);assert.equal(await store.readPreparedStationOfflineManifest(id(2)),null);
 for(const value of ["broken",JSON.stringify({...prepared,scope:{...prepared.scope,employeeId:"wrong"}}),JSON.stringify({...prepared,scope:{...prepared.scope,deviceId:id(9)}})]){
  const map=attach(value);await assert.rejects(store.readPreparedStationOfflineManifest(id(2)));assert.equal(map.get(key),value);
 }
});
test("current revalidation retains exactly the original manifest and custody",async()=>{
 const map=attach(),before=map.get(key);const result=await reconnect.reconcilePreparedStationOfflineAccess(identity);assert.equal(result.state,"CURRENT");assert.equal(map.get(key),before);assert.deepEqual(globalThis.offlineDeletes,[]);
});
test("revocation and metadata mismatches remove authority without removing financial work",async()=>{
 for(const response of [{...current,state:"REVOKE",reason:"OPERATOR_UNAUTHORIZED"},{...current,policyVersion:9},{...current,revocationCheckpoint:4},{...current,manifestId:id(8)}]){
  const map=attach();globalThis.offlineRevalidate=async()=>response;const before=structuredClone(globalThis.retainedFinancialWork);const result=await reconnect.reconcilePreparedStationOfflineAccess(identity);
  assert.equal(result.state,"REVOKED");assert.equal(map.has(key),false);assert.deepEqual(globalThis.retainedFinancialWork,before);assert.deepEqual(result.custodyBefore,result.custodyAfter);assert.deepEqual(globalThis.offlineDeletes,[id(7)]);
 }
});
test("uncertain revalidation preserves metadata and never extends expiry",async()=>{
 const map=attach(),before=map.get(key);globalThis.offlineRevalidate=async()=>{throw Error("connection failed");};await assert.rejects(reconnect.reconcilePreparedStationOfflineAccess(identity));assert.equal(map.get(key),before);assert.deepEqual(globalThis.offlineDeletes,[]);
});
test("four-digit, shared, owner and disabled-offline policies retire prior authority without contacting server",async()=>{
 for(const policy of [{mode:"INDIVIDUAL_OPERATOR_PIN",pinMinLength:4,offlineUnlockEnabled:true},{mode:"SHARED_LOCATION_PIN",pinMinLength:8,offlineUnlockEnabled:true},{mode:"OWNER_QUICK_ACCESS",pinMinLength:8,offlineUnlockEnabled:true},{mode:"INDIVIDUAL_OPERATOR_PIN",pinMinLength:8,offlineUnlockEnabled:false}]){
  const map=attach();const result=await reconnect.reconcilePreparedStationOfflineAccess(identity,policy);assert.equal(result.state,"REVOKED");assert.equal(map.has(key),false);assert.equal(globalThis.revalidateCalls,0);
 }
});
test("failed native cleanup cannot leave revoked authority reachable",async()=>{
 const map=attach();globalThis.cleanupFails=true;await reconnect.invalidatePreparedStationOfflineAccess(identity,"POLICY_CHANGED");assert.equal(map.has(key),false);
});
test("unreadable secure storage fails closed instead of turning into new preparation",async()=>{
 attach();globalThis.offlineStore.getItem=async()=>{throw Error("locked storage");};await assert.rejects(store.readPreparedStationOfflineManifest(id(2)));
});
test("delivery guard blocks unresolved and unknown outbox states and preserves all SQLite bytes",async()=>{
 const db=new DatabaseSync(":memory:");db.exec("CREATE TABLE outbox_events(organization_id text,state text);CREATE TABLE checkout_intents(organization_id text,state text);CREATE TABLE station_offline_checkout_intents(organization_id text,acknowledged_at text)");
 globalThis.offlineRecoveryDatabase={async getFirstAsync(sql,...args){return db.prepare(sql).get(...args);}};
 try{
  await assertStationDeliveryReady(id(1));
  for(const state of ["LOCAL_PENDING","SYNCING","CONFLICT","FAILED","FUTURE_UNKNOWN"]){
   db.prepare("INSERT INTO outbox_events VALUES(?,?)").run(id(1),state);const before=db.prepare("SELECT * FROM outbox_events").all();
   await assert.rejects(assertStationDeliveryReady(id(1)));assert.deepEqual(db.prepare("SELECT * FROM outbox_events").all(),before);db.exec("DELETE FROM outbox_events");
  }
  db.prepare("INSERT INTO outbox_events VALUES(?,?)").run(id(1),"SYNCED");await assertStationDeliveryReady(id(1));
  db.prepare("INSERT INTO checkout_intents VALUES(?,?)").run(id(1),"UNKNOWN");await assert.rejects(assertStationDeliveryReady(id(1)));await assertStationDeliveryReady(id(9));
 }finally{db.close();delete globalThis.offlineRecoveryDatabase;}
});

test("known revocation still removes authority when financial storage cannot be inspected",async()=>{
 const map=attach(),before=structuredClone(globalThis.retainedFinancialWork);globalThis.summaryFails=true;
 const result=await reconnect.invalidatePreparedStationOfflineAccess(identity,"POLICY_CHANGED");
 assert.equal(result.state,"REVOKED");assert.equal(map.has(key),false);assert.equal(result.custodyBefore,null);assert.equal(result.custodyAfter,null);assert.deepEqual(globalThis.retainedFinancialWork,before);
});
