import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {registerHooks} from 'node:module';
import {mkdtempSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {LOCAL_MIGRATIONS} from '../src/db/schema.ts';
const hook=registerHooks({resolve(specifier,context,next){
 if((specifier==='../../db/database'&&context.parentURL?.endsWith('/transaction-custody.ts'))||(specifier==='./database'&&context.parentURL?.endsWith('/checkout-intents.ts')))
 return {shortCircuit:true,url:'data:text/javascript,export async function getTindioDatabase(){return globalThis.accountResumeDatabase;}'};
 return next(specifier,context);
}});
const {canResumeAccountPosCustody,canReleaseTransactionCustody}=await import('../src/features/offline/transaction-custody.ts');
const {applyAccountCheckoutResolution,prepareOnlineCheckoutIntent,markOnlineCheckoutIntentSubmitting,recoverInterruptedOnlineCheckoutIntents,getUnresolvedOnlineCheckoutIntent}=await import('../src/db/checkout-intents.ts');hook.deregister();
const org='org',employee='employee',device='device';
function attach(db){const adapter={getAllAsync:async(sql,...args)=>db.prepare(sql).all(...args),getFirstAsync:async(sql,...args)=>db.prepare(sql).get(...args)??null,runAsync:async(sql,...args)=>db.prepare(sql).run(...args)};adapter.withExclusiveTransactionAsync=async fn=>{db.exec('BEGIN');try{await fn(adapter);db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}};globalThis.accountResumeDatabase=adapter;}
function open(path=':memory:',initialize=true){const db=new DatabaseSync(path);if(initialize)for(const migration of LOCAL_MIGRATIONS){if(migration.version===5)db.exec('ALTER TABLE outbox_events ADD COLUMN device_sequence INTEGER');db.exec(migration.sql);}attach(db);return db;}
async function prepare(){return prepareOnlineCheckoutIntent({organizationId:org,deviceId:device,employeeId:employee,shiftId:'shift',payload:{idempotencyKey:'original-key',storeId:'store',registerId:'register',items:[],payments:[]}});}
test('interrupted PIN-off account checkout reopens with its original employee and retry key',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'tindio-account-resume-')),path=join(directory,'resume.db');let db=open(path);
 try{
  const intent=await prepare();await markOnlineCheckoutIntentSubmitting(org,intent.intentId);db.close();db=open(path,false);
  assert.equal((await canReleaseTransactionCustody()).ok,false);
  assert.equal((await canResumeAccountPosCustody(org,employee,device)).ok,true);
  await recoverInterruptedOnlineCheckoutIntents(org,device);
  const recovered=await getUnresolvedOnlineCheckoutIntent(org,device);
  assert.equal(recovered.state,'UNKNOWN');assert.equal(recovered.idempotencyKey,'original-key');assert.equal(recovered.employeeId,employee);
  assert.deepEqual(recovered.payload,intent.payload);assert.equal(db.prepare('select count(*) as n from checkout_intents').get().n,1);
 }finally{db.close();unlinkSync(path);rmdirSync(directory);delete globalThis.accountResumeDatabase;}
});
test('another employee or organization cannot adopt an account checkout',async()=>{
 const db=open();try{await prepare();assert.equal((await canResumeAccountPosCustody(org,'other',device)).ok,false);assert.equal((await canResumeAccountPosCustody('other',employee,device)).ok,false);assert.equal((await canResumeAccountPosCustody(org,employee,device)).ok,true);}finally{db.close();}
});
test('station drafts still prevent account POS entry',async()=>{
 const db=open();try{db.prepare("insert into station_cash_drafts(organization_id,device_id,store_id,register_id,operator_kind,employee_id,items_json,updated_at) values(?,?,?,?,?,?,?,?)").run(org,device,'store','register','INDIVIDUAL_OPERATOR',employee,'[]','now');assert.equal((await canResumeAccountPosCustody(org,employee,device)).ok,false);}finally{db.close();}
});
test('empty account workspace entry passes without releasing transactions',async()=>{
 const db=open();try{assert.equal((await canResumeAccountPosCustody(org,employee,device)).ok,true);}finally{db.close();}
});
test('account recovery cannot adopt another device checkout',async()=>{
 const db=open();try{await prepare();assert.equal((await canResumeAccountPosCustody(org,employee,'other-device')).ok,false);}finally{db.close();}
});
test('account outbox recovery retains actor and device and rejects station or malformed records',async()=>{
 const db=open();try{
  const snapshot={organizationId:org,employeeId:employee,deviceId:device};
  db.prepare("insert into outbox_events(event_id,organization_id,store_id,register_id,device_id,shift_id,operation_type,idempotency_key,local_reference,payload_json,snapshot_json,state,created_at,updated_at,device_sequence) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run('event',org,'store','register',device,'shift','SALE_COMPLETED','outbox-key','local',JSON.stringify({offline:{}}),JSON.stringify(snapshot),'LOCAL_PENDING','now','now',1);
  assert.equal((await canResumeAccountPosCustody(org,employee,device)).ok,true);
  assert.equal((await canResumeAccountPosCustody(org,'other',device)).ok,false);
  assert.equal((await canResumeAccountPosCustody('other',employee,device)).ok,false);
  db.prepare('update outbox_events set payload_json=?').run(JSON.stringify({offline:{operatorManifest:{}}}));
  assert.equal((await canResumeAccountPosCustody(org,employee,device)).ok,false);
  db.prepare('update outbox_events set payload_json=?').run('corrupt');
  assert.equal((await canResumeAccountPosCustody(org,employee,device)).ok,false);
  assert.equal(db.prepare('select idempotency_key from outbox_events').get().idempotency_key,'outbox-key');
 }finally{db.close();}
});

const rid=n=>'e2000000-0000-4000-8000-'+String(n).padStart(12,'0');
async function approvedIntent(){return prepareOnlineCheckoutIntent({organizationId:rid(1),deviceId:rid(2),employeeId:rid(3),shiftId:rid(4),payload:{storeId:rid(5),registerId:rid(6),idempotencyKey:rid(7),customerId:null,loyaltyRedemptionPoints:0,discountId:rid(8),taxRateId:null,diningOptionId:null,openTicketId:null,items:[{productId:rid(9),variantId:null,quantity:1,modifierOptionIds:[]}],payments:[{paymentMethodId:rid(10),tenderedAmount:'1.00',referenceNumber:'',note:''}],discountApproval:{version:1,requestId:rid(11),expectedTotalMinor:90}}});}
const resolution=(intent,decision='CANCELLED')=>({ok:true,organizationId:intent.organizationId,employeeId:intent.employeeId,checkoutKey:intent.idempotencyKey,storeId:intent.storeId,registerId:intent.registerId,approvalRequestId:intent.payload.discountApproval.requestId,expectedTotalMinor:90,decision});
const completed=intent=>({...resolution(intent,'COMPLETED'),checkoutResult:{ok:true,message:'Original receipt',data:{saleId:rid(12),receiptNumber:17,totalMinor:90,changeMinor:10,wasReplayed:true,inventoryWarning:null,payments:[{paymentMethodId:rid(10),name:'Cash',code:'CASH',type:'CASH',amountMinor:90,tenderedMinor:100,changeMinor:10,referenceNumber:null,note:null}]}}});
test('confirmed cancellation terminalizes only the matching native original intent and repeats safely',async()=>{
 const db=open();try{const intent=await approvedIntent();await applyAccountCheckoutResolution(intent,resolution(intent));await applyAccountCheckoutResolution(intent,resolution(intent));assert.equal(db.prepare('select state from checkout_intents').get().state,'REJECTED');assert.equal(await getUnresolvedOnlineCheckoutIntent(intent.organizationId,intent.deviceId),null);}finally{db.close();}
});
test('unknown, malformed, wrong actor or changed local payload cannot release native custody',async()=>{
 const db=open();try{const intent=await approvedIntent();for(const result of [resolution(intent,'UNRESOLVED'),{...resolution(intent),employeeId:rid(20)},{...completed(intent),checkoutResult:{ok:true}}])await assert.rejects(()=>applyAccountCheckoutResolution(intent,result));assert.equal(db.prepare('select state from checkout_intents').get().state,'PREPARED');db.prepare('update checkout_intents set employee_id=?').run(rid(20));await assert.rejects(()=>applyAccountCheckoutResolution(intent,resolution(intent)));}finally{db.close();}
});
test('confirmed original receipt acknowledges durable custody and conflicting terminal outcomes cannot overwrite it',async()=>{
 const db=open();try{const intent=await approvedIntent();await applyAccountCheckoutResolution(intent,completed(intent));await applyAccountCheckoutResolution(intent,completed(intent));const row=db.prepare('select state,server_sale_id,official_receipt_number from checkout_intents').get();assert.equal(row.state,'ACKNOWLEDGED');assert.equal(row.server_sale_id,rid(12));assert.equal(row.official_receipt_number,17);await assert.rejects(()=>applyAccountCheckoutResolution(intent,resolution(intent)));}finally{db.close();}
});
