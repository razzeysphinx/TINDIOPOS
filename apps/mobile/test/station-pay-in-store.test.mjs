
import assert from "node:assert/strict";
import test from "node:test";
import {registerHooks} from "node:module";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {LOCAL_MIGRATIONS} from "../src/db/schema.ts";
import {stationPayInIntentSchema,assertStationPayInOwner,recoverStationPayIn} from "@tindio/contracts/station-operations";
const hook=registerHooks({resolve(specifier,context,next){
 if(specifier==="./station-delivery-custody"&&(context.parentURL?.endsWith("/station-cash-custody.ts")||context.parentURL?.endsWith("/station-pay-in-store.ts")))return {shortCircuit:true,url:new URL("./station-delivery-custody.ts",context.parentURL).href};
 if(specifier==="../../db/database"&&context.parentURL?.endsWith("/station-delivery-custody.ts"))return {shortCircuit:true,url:"data:text/javascript,export async function getTindioDatabase(){return globalThis.cashHistoryDatabase;}"};
if(context.parentURL?.endsWith('/station-pay-in-store.ts')&&specifier==="../../db/database")return {shortCircuit:true,url:"data:text/javascript,export async function getTindioDatabase(){return globalThis.cashHistoryDatabase;}"};return next(specifier,context);}});
const {stationPayInStore}=await import('../src/features/station/station-pay-in-store.ts');hook.deregister();
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const intent={organizationId:uuid(1),deviceId:uuid(2),storeId:uuid(3),registerId:uuid(4),employeeId:uuid(5),currencyCode:'PHP',payIn:{originalSessionId:uuid(6),shiftId:uuid(7),amountMinor:125,reason:'Cash return',idempotencyKey:uuid(8)},state:'PENDING',result:null};
const completed={ok:true,kind:'PAY_IN_OUTCOME',status:'COMPLETED',organizationId:uuid(1),deviceId:uuid(2),storeId:uuid(3),registerId:uuid(4),employeeId:uuid(5),currentOperatorSessionId:uuid(9),payIn:intent.payIn,movementId:uuid(10),createdAt:'2026-11-29T00:00:00Z'};
test('native cash custody survives upgrade/reopen and rejects duplicate, altered or unacknowledged work',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'tindio-cash-history-'));let db=new DatabaseSync(join(dir,'proof.db'));
  const attach=()=>{const adapter={async runAsync(sql,...args){return db.prepare(sql).run(...args);},async getFirstAsync(sql,...args){return db.prepare(sql).get(...args);},async withExclusiveTransactionAsync(work){db.exec('BEGIN IMMEDIATE');try{await work(adapter);db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}}};globalThis.cashHistoryDatabase=adapter;};
  try{
    for(const migration of LOCAL_MIGRATIONS.filter(m=>m.version<=16)){if(migration.version===5)db.exec('ALTER TABLE outbox_events ADD COLUMN device_sequence INTEGER');db.exec(migration.sql);}
    db.prepare('INSERT INTO station_cash_drafts VALUES(?,?,?,?,?,?,?,?)').run(uuid(1),uuid(2),uuid(3),uuid(4),'INDIVIDUAL_OPERATOR',uuid(5),'[]','before-upgrade');
    db.close();db=new DatabaseSync(join(dir,'proof.db'));db.exec(LOCAL_MIGRATIONS.find(m=>m.version===17).sql);db.exec(LOCAL_MIGRATIONS.find(m=>m.version===18).sql);attach();
    assert.equal(db.prepare('SELECT updated_at FROM station_cash_drafts').get().updated_at,'before-upgrade');
    const store=stationPayInStore(uuid(1),uuid(2));await assert.rejects(store.reserve(intent));
    db.exec('DELETE FROM station_cash_drafts');await store.reserve(intent);await assert.rejects(store.reserve(intent));
    db.close();db=new DatabaseSync(join(dir,'proof.db'));attach();assert.deepEqual(await store.read(),intent);
    assert.throws(()=>assertStationPayInOwner(intent,{...intent,employeeId:uuid(40)}));await assert.rejects(store.acknowledge(uuid(8),uuid(5)));
    await assert.rejects(store.settle(uuid(8),{...completed,payIn:{...intent.payIn,amountMinor:126}}));
    await recoverStationPayIn(store,async()=>completed,'pay-in-outcome');assert.equal((await store.read()).state,'COMPLETED');
    await assert.rejects(store.settle(uuid(8),{...completed,status:'CANCELLED',movementId:null,createdAt:null}));
    await assert.rejects(store.acknowledge(uuid(8),uuid(40)));await store.acknowledge(uuid(8),uuid(5));assert.equal(await store.read(),null);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM station_cash_pay_in_intents WHERE acknowledged_at IS NOT NULL').get().n,1);
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('saved terminal cash results reject partial or unrelated success',()=>{
  assert.equal(stationPayInIntentSchema.safeParse({...intent,state:'COMPLETED',result:{...completed,movementId:null}}).success,false);
  assert.equal(stationPayInIntentSchema.safeParse({...intent,state:'CANCELLED',result:{...completed,status:'CANCELLED',movementId:uuid(10),createdAt:null}}).success,false);
  assert.equal(stationPayInIntentSchema.safeParse({...intent,state:'COMPLETED',result:{...completed,deviceId:uuid(40)}}).success,false);
});
