import * as Crypto from "expo-crypto";
import {z} from "zod";
import type {SQLiteDatabase} from "expo-sqlite";
import type {StationOfflineWorkspace} from "@tindio/contracts/station-offline-workspace";
import {posStationCashDraftSchema} from "@tindio/contracts/station-cash-catalog";
import {getTindioDatabase} from "../../db/database";
import {readOutboxEventForKey} from "../../db/outbox";
import {calculateLocalCartTotals} from "../local-first/local-cart";
import type {PosCartLine} from "@tindio/contracts";
import type {OfflineStationSession} from "./station-offline-authority";
import {acceptStationOfflineCashSale} from "./station-offline-cash-custody";
import {readPreparedStationOfflineManifest} from "./station-offline-store";
import {readPreparedOfflineWorkspace,type PreparedOfflineWorkspace} from "./station-offline-workspace-store";
export type OfflineStationCartItem=Pick<StationOfflineWorkspace["items"][number],"productId"|"variantId"|"name"|"sku"|"unit"|"priceMinor">&{quantity:number};
type CartItem=OfflineStationCartItem;
const itemSchema=z.strictObject({productId:z.uuid(),variantId:z.uuid().nullable(),name:z.string(),sku:z.string().nullable(),unit:z.string(),priceMinor:z.number().int().positive().safe(),quantity:z.number().int().positive().max(9999)});
const intentSchema=z.strictObject({version:z.literal(1),organizationId:z.uuid(),deviceId:z.uuid(),storeId:z.uuid(),registerId:z.uuid(),employeeId:z.uuid(),manifestId:z.uuid(),verifierId:z.uuid(),workspaceSha256:z.string().regex(/^[a-f0-9]{64}$/),eventId:z.uuid(),idempotencyKey:z.uuid(),items:z.array(itemSchema).min(1).max(100),tenderedMinor:z.number().int().positive().max(9_999_999_999_999).safe(),totalMinor:z.number().int().positive().max(9_999_999_999_999).safe(),currencyCode:z.string().regex(/^[A-Z]{3}$/)});
export type OfflineCheckout={payload:z.infer<typeof intentSchema>;state:"PREPARED"|"ACCEPTED"|"CANCELLED"};
export type OfflineSellingContext=PreparedOfflineWorkspace&{session:OfflineStationSession};
type Row={payload_json:string;state:OfflineCheckout["state"];idempotency_key:string;event_id:string};
function legacyOfflineItems(raw:string):CartItem[]{const items=JSON.parse(raw);if(!Array.isArray(items))throw Error('This cart includes online pricing context. Reconnect to review its tax and discount before changing or accepting cash.');return items;}
const fingerprint=(items:CartItem[])=>JSON.stringify(items.map(i=>[i.productId,i.variantId,i.quantity,i.priceMinor]).sort((a,b)=>String(a[0])+String(a[1])>String(b[0])+String(b[1])?1:-1));
const actor=(w:StationOfflineWorkspace)=>({organizationId:w.organizationId,deviceId:w.deviceId,storeId:w.storeId,registerId:w.registerId,operatorKind:"INDIVIDUAL_OPERATOR" as const,employeeId:w.employeeId});
const lines=(items:CartItem[]):PosCartLine[]=>items.map(i=>({productId:i.productId,variantId:i.variantId,categoryId:null,productName:i.name,variantName:null,sku:i.sku,barcode:null,priceMinor:i.priceMinor,unit:i.unit,imageUrl:null,isVariablePrice:false,allowFractionalQuantity:false,hasModifiers:false,quantity:i.quantity,manualPriceMinor:null,modifierOptionIds:[],modifiers:[],itemNote:null}));
function validateItems(w:StationOfflineWorkspace,items:CartItem[]){
 const draft=posStationCashDraftSchema.parse({...actor(w),items});
 const seen=new Set<string>();
 for(const i of draft.items){
  const source=w.items.find(p=>p.productId===i.productId&&p.variantId===i.variantId),key=i.productId+":"+(i.variantId??"simple");
  if(i.quantity>9999||!source||seen.has(key)||source.priceMinor!==i.priceMinor||source.name!==i.name||source.unit!==i.unit)throw Error("The saved cart differs from the prepared items. Connect to review it.");
  seen.add(key);
 }
 return items;
}
export function assertOfflineCheckoutPayload(context:OfflineSellingContext,p:OfflineCheckout["payload"]){
 const {workspace:w,pointer,session}=context;
 if(p.organizationId!==w.organizationId||p.deviceId!==w.deviceId||p.storeId!==w.storeId||p.registerId!==w.registerId||p.employeeId!==session.employeeId||p.manifestId!==session.manifestId||p.verifierId!==pointer.verifierId||p.workspaceSha256!==pointer.sha256||p.currencyCode!==w.currencyCode)throw Error("The saved sale belongs to its original offline operator and register.");
 validateItems(w,p.items);
 if(calculateLocalCartTotals(lines(p.items),null,null).totalMinor!==p.totalMinor||p.tenderedMinor<p.totalMinor)throw Error("The saved cash amount needs review.");
}
async function assertQueueCompatible(db:SQLiteDatabase,w:StationOfflineWorkspace){
 const rows=await db.getAllAsync<{device_id:string;store_id:string;register_id:string;state:string;payload_json:string}>("SELECT device_id,store_id,register_id,state,payload_json FROM outbox_events WHERE organization_id=? AND state<>'SYNCED'",w.organizationId);
 for(const row of rows){
  const payload=JSON.parse(row.payload_json);
  if(row.device_id!==w.deviceId||row.store_id!==w.storeId||row.register_id!==w.registerId||row.state!=="LOCAL_PENDING"||payload.offline?.operatorManifest?.employeeId!==w.employeeId)throw Error("Earlier saved sales need synchronization or authorized review before another offline sale.");
 }
 const legacy=await db.getFirstAsync<{count:number}>("SELECT COUNT(*) AS count FROM checkout_intents WHERE organization_id=? AND state IN ('PREPARED','SUBMITTING','UNKNOWN')",w.organizationId);
 if(!legacy||legacy.count>0)throw Error("Resolve the earlier online checkout first.");
 const cash=await db.getFirstAsync("SELECT 1 FROM station_cash_pay_in_intents WHERE organization_id=? AND acknowledged_at IS NULL LIMIT 1",w.organizationId);
 if(cash)throw Error("Resolve the saved cash addition first.");
}
export async function readOfflineCheckout(organizationId:string,deviceId:string):Promise<OfflineCheckout|null>{
 const row=await(await getTindioDatabase()).getFirstAsync<Row>("SELECT payload_json,state,idempotency_key,event_id FROM station_offline_checkout_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL",organizationId,deviceId);
 if(!row)return null;
 const payload=intentSchema.parse(JSON.parse(row.payload_json));if(payload.idempotencyKey!==row.idempotency_key||payload.eventId!==row.event_id||payload.organizationId!==organizationId||payload.deviceId!==deviceId)throw Error("The saved offline sale needs review.");
 return {payload,state:row.state};
}
export async function readOfflineCart(w:StationOfflineWorkspace):Promise<CartItem[]>{
 const row=await(await getTindioDatabase()).getFirstAsync<{items_json:string;employee_id:string;store_id:string;register_id:string;operator_kind:string}>("SELECT items_json,employee_id,store_id,register_id,operator_kind FROM station_cash_drafts WHERE organization_id=? AND device_id=?",w.organizationId,w.deviceId);
 if(!row)return [];
 if(row.employee_id!==w.employeeId||row.store_id!==w.storeId||row.register_id!==w.registerId||row.operator_kind!=="INDIVIDUAL_OPERATOR")throw Error("The saved cart belongs to another operator or register.");
 return validateItems(w,legacyOfflineItems(row.items_json));
}
export async function saveOfflineCart(w:StationOfflineWorkspace,items:CartItem[]){
 validateItems(w,items);
 await(await getTindioDatabase()).withExclusiveTransactionAsync(async tx=>{
  await assertQueueCompatible(tx,w);
  const held=await tx.getFirstAsync("SELECT 1 FROM station_cash_checkout_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL",w.organizationId,w.deviceId);
  if(held)throw Error("Recover and acknowledge the saved sale before changing its cart.");
  const old=await tx.getFirstAsync<{employee_id:string;store_id:string;register_id:string;items_json:string}>("SELECT employee_id,store_id,register_id,items_json FROM station_cash_drafts WHERE organization_id=? AND device_id=?",w.organizationId,w.deviceId);
  if(old&&(old.employee_id!==w.employeeId||old.store_id!==w.storeId||old.register_id!==w.registerId))throw Error("The saved cart belongs to its original operator.");
  if(old)legacyOfflineItems(old.items_json);
  if(items.length)await tx.runAsync("INSERT INTO station_cash_drafts(organization_id,device_id,store_id,register_id,operator_kind,employee_id,items_json,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(organization_id,device_id) DO UPDATE SET items_json=excluded.items_json,updated_at=excluded.updated_at",w.organizationId,w.deviceId,w.storeId,w.registerId,"INDIVIDUAL_OPERATOR",w.employeeId,JSON.stringify(items),new Date().toISOString());
  else await tx.runAsync("DELETE FROM station_cash_drafts WHERE organization_id=? AND device_id=?",w.organizationId,w.deviceId);
 });
}
export async function prepareOfflineCheckout(context:OfflineSellingContext,items:CartItem[],tenderedMinor:number){
 const {workspace:w,pointer}=context;validateItems(w,items);
 const total=calculateLocalCartTotals(lines(items),null,null).totalMinor;
 const payload=intentSchema.parse({version:1,organizationId:w.organizationId,deviceId:w.deviceId,storeId:w.storeId,registerId:w.registerId,employeeId:w.employeeId,manifestId:context.session.manifestId,verifierId:pointer.verifierId,workspaceSha256:pointer.sha256,eventId:Crypto.randomUUID(),idempotencyKey:Crypto.randomUUID(),items,tenderedMinor,totalMinor:total,currencyCode:w.currencyCode});
 assertOfflineCheckoutPayload(context,payload);
 let resolved:OfflineCheckout={payload,state:"PREPARED"};
 await(await getTindioDatabase()).withExclusiveTransactionAsync(async tx=>{
  await assertQueueCompatible(tx,w);
  const existing=await tx.getFirstAsync<Row>("SELECT payload_json,state,idempotency_key,event_id FROM station_offline_checkout_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL",w.organizationId,w.deviceId);
  if(existing){const old=intentSchema.parse(JSON.parse(existing.payload_json));assertOfflineCheckoutPayload(context,old);if(fingerprint(old.items)!==fingerprint(items)||old.tenderedMinor!==tenderedMinor)throw Error("Recover the original saved sale first.");resolved={payload:old,state:existing.state};return;}
  const held=await tx.getFirstAsync("SELECT 1 FROM station_cash_checkout_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL",w.organizationId,w.deviceId);
  if(held)throw Error("Recover the earlier online checkout first.");
  const draft=await tx.getFirstAsync<{items_json:string;employee_id:string;store_id:string;register_id:string}>("SELECT items_json,employee_id,store_id,register_id FROM station_cash_drafts WHERE organization_id=? AND device_id=?",w.organizationId,w.deviceId);
  if(!draft||draft.employee_id!==w.employeeId||draft.store_id!==w.storeId||draft.register_id!==w.registerId||fingerprint(legacyOfflineItems(draft.items_json))!==fingerprint(items))throw Error("Review the saved cart before accepting cash.");
  const now=new Date().toISOString(),checkout={idempotencyKey:payload.idempotencyKey,items:items.map(i=>({productId:i.productId,variantId:i.variantId,quantity:i.quantity})),cash:{paymentMethodId:w.cashPaymentMethods[0].id,tenderedMinor}};
  await tx.runAsync("INSERT INTO station_offline_checkout_intents(organization_id,device_id,idempotency_key,event_id,verifier_id,payload_json,state,created_at) VALUES(?,?,?,?,?,?,?,?)",w.organizationId,w.deviceId,payload.idempotencyKey,payload.eventId,pointer.verifierId,JSON.stringify(payload),"PREPARED",now);
  // Existing clients retain this shadow request during a supported rollback.
  await tx.runAsync("INSERT INTO station_cash_checkout_intents(organization_id,device_id,idempotency_key,store_id,register_id,operator_kind,employee_id,operator_session_id,payload_json,state,created_at,updated_at,currency_code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",w.organizationId,w.deviceId,payload.idempotencyKey,w.storeId,w.registerId,"INDIVIDUAL_OPERATOR",w.employeeId,w.operatorSessionId,JSON.stringify(checkout),"PREPARED",now,now,w.currencyCode);
 });
 return resolved;
}
export async function acceptPreparedOfflineCheckout(context:OfflineSellingContext,current:OfflineCheckout){
 const w=context.workspace,p=current.payload;assertOfflineCheckoutPayload(context,p);
 const stored=await readPreparedOfflineWorkspace(w.deviceId);
 if(!stored||stored.pointer.sha256!==context.pointer.sha256||stored.pointer.verifierId!==context.pointer.verifierId)throw Error("Prepared offline items changed. Connect to TINDIO.");
 const prepared=await readPreparedStationOfflineManifest(w.deviceId);
 if(!prepared||prepared.scope.verifierId!==p.verifierId||prepared.scope.manifestId!==p.manifestId)throw Error("Offline authority changed. Keep this saved sale for review.");
 const result=await acceptStationOfflineCashSale({
  session:context.session,workspace:w,verifierScope:prepared.scope,acceptance:{eventId:p.eventId,idempotencyKey:p.idempotencyKey},
  shift:{state:"OPEN",shiftId:w.shiftId,organizationId:w.organizationId,storeId:w.storeId,registerId:w.registerId,custodianEmployeeId:w.employeeId,policyVersion:w.policyVersion,permissionVersion:w.permissionVersion,offlineValidUntilSec:context.session.expiresAtSec},
  inventory:{complete:true,organizationId:w.organizationId,storeId:w.storeId,policyValidated:w.inventoryPolicy==="UNTRACKED_ITEMS_ONLY",validUntilSec:context.session.expiresAtSec},
  cart:lines(p.items),totals:calculateLocalCartTotals(lines(p.items),null,null),discountId:null,taxRateId:null,tenderedMinor:p.tenderedMinor,
  onEnqueue:async tx=>{
   const active=await tx.getFirstAsync<Row>("SELECT payload_json,state,idempotency_key,event_id FROM station_offline_checkout_intents WHERE organization_id=? AND idempotency_key=? AND acknowledged_at IS NULL",w.organizationId,p.idempotencyKey);
   if(!active||active.state!=="PREPARED"||active.payload_json!==JSON.stringify(p))throw Error("Saved sale changed before commitment.");
   const draft=await tx.getFirstAsync<{items_json:string;employee_id:string}>("SELECT items_json,employee_id FROM station_cash_drafts WHERE organization_id=? AND device_id=?",w.organizationId,w.deviceId);
   if(!draft||draft.employee_id!==w.employeeId||fingerprint(legacyOfflineItems(draft.items_json))!==fingerprint(p.items))throw Error("The saved cart changed before commitment.");
   const changed=await tx.runAsync("UPDATE station_cash_checkout_intents SET state='UNKNOWN',updated_at=? WHERE organization_id=? AND device_id=? AND idempotency_key=? AND acknowledged_at IS NULL AND state IN ('PREPARED','UNKNOWN')",new Date().toISOString(),w.organizationId,w.deviceId,p.idempotencyKey);
   if(changed.changes!==1)throw Error("Original checkout custody is missing.");
   await tx.runAsync("UPDATE station_offline_checkout_intents SET state='ACCEPTED' WHERE organization_id=? AND idempotency_key=? AND state='PREPARED'",w.organizationId,p.idempotencyKey);
   await tx.runAsync("DELETE FROM station_cash_drafts WHERE organization_id=? AND device_id=?",w.organizationId,w.deviceId);
  },
 });
 if(!result.ok)throw Error("The offline sale was not confirmed: "+result.reason+". Its original request stays saved.");
 return result.event;
}
export async function acknowledgeOfflineCheckout(context:OfflineSellingContext,current:OfflineCheckout){
 const p=current.payload,w=context.workspace;assertOfflineCheckoutPayload(context,p);
 const event=await readOutboxEventForKey(w.organizationId,p.idempotencyKey);
 if(!event||event.eventId!==p.eventId||event.snapshot.employeeId!==w.employeeId||event.snapshot.totalMinor!==p.totalMinor||event.snapshot.currencyCode!==w.currencyCode)throw Error("The saved receipt could not be verified.");
 await(await getTindioDatabase()).withExclusiveTransactionAsync(async tx=>{
  const row=await tx.getFirstAsync<Row>("SELECT payload_json,state,idempotency_key,event_id FROM station_offline_checkout_intents WHERE organization_id=? AND idempotency_key=? AND acknowledged_at IS NULL",w.organizationId,p.idempotencyKey);
  if(!row||row.state!=="ACCEPTED"||row.payload_json!==JSON.stringify(p))throw Error("A confirmed local receipt is required.");
  const now=new Date().toISOString();
  await tx.runAsync("UPDATE station_offline_checkout_intents SET acknowledged_at=? WHERE organization_id=? AND idempotency_key=?",now,w.organizationId,p.idempotencyKey);
  await tx.runAsync("UPDATE station_cash_checkout_intents SET acknowledged_at=?,updated_at=? WHERE organization_id=? AND device_id=? AND idempotency_key=?",now,now,w.organizationId,w.deviceId,p.idempotencyKey);
 });
}
