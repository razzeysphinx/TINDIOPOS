import {z} from 'zod';
import {checkoutSaleSchema,isConfirmedAccountCheckout,type CheckoutSaleValues} from '@tindio/contracts/checkout';
import {openTicketCartLineSchema} from '@tindio/contracts/open-ticket-save';
import {stationWorkspaceCustomerSchema,stationWorkspaceTicketSchema,stationWorkspaceCheckoutSchema,type StationWorkspaceResult} from '@tindio/contracts/station-workspace';
import {assertLegacyDeliveryResolved} from '@/features/offline/browser-custody';

import {stationSupportResultSchema,stationSupportOutcomeSchema,stationSupportRecoveryCandidateSchema,type StationSupportResult} from '@tindio/contracts/station-support';
import {refundSaleSchema} from '@tindio/contracts/refund';
import {cashMovementSchema} from '@tindio/contracts/shift-control';
import {receiptDeliverySchema} from '@tindio/contracts/receipt-delivery';
import {receiveStockTransferSchema} from '@tindio/contracts/transfer-receipt';
import {receiveStockRequestSchema} from '@tindio/contracts/stock-request-receipt';
import {clockInSchema,clockOutSchema} from '@tindio/contracts/attendance-mutation';


const actorSchema=z.strictObject({organizationId:z.uuid(),deviceId:z.uuid(),storeId:z.uuid(),registerId:z.uuid(),employeeId:z.uuid()});
export type WebWorkspaceActor=z.infer<typeof actorSchema>;
export const webWorkspaceDraftSchema=z.strictObject({cart:z.array(openTicketCartLineSchema.extend({imageUrl:z.string().nullable().default(null),hasModifiers:z.boolean().optional()})).max(100),customer:stationWorkspaceCustomerSchema.nullable(),discountId:z.uuid().nullable(),taxRateId:z.uuid().nullable(),diningOptionId:z.uuid().nullable(),ticket:stationWorkspaceTicketSchema.extend({cart:z.array(openTicketCartLineSchema.extend({imageUrl:z.string().nullable().default(null)}))}).nullable()});
export type WebWorkspaceDraft=z.infer<typeof webWorkspaceDraftSchema>;
export const emptyWebWorkspaceDraft=():WebWorkspaceDraft=>({cart:[],customer:null,discountId:null,taxRateId:null,diningOptionId:null,ticket:null});
export const savedSupportOperationSchema=z.discriminatedUnion('action',[
 z.strictObject({action:z.literal('refund'),receiptId:z.uuid(),refund:refundSaleSchema.strict()}),
 z.strictObject({action:z.literal('cash-movement'),movement:cashMovementSchema.strict()}),
 z.strictObject({action:z.literal('receipt-delivery'),delivery:receiptDeliverySchema.strict()}),
 z.strictObject({action:z.literal('transfer-receive'),receipt:receiveStockTransferSchema}),
 z.strictObject({action:z.literal('stock-request-receive'),receipt:receiveStockRequestSchema}),
 z.strictObject({action:z.literal('attendance-clock-in'),attendance:clockInSchema.omit({pin:true}).strict()}),
 z.strictObject({action:z.literal('attendance-clock-out'),attendance:clockOutSchema.omit({pin:true}).strict()}),
]);
export type SavedSupportOperation=z.infer<typeof savedSupportOperationSchema>;
const supportSchema=z.object({operation:savedSupportOperationSchema,originalSessionId:z.uuid(),approvalRequestId:z.uuid().nullable(),state:z.enum(['PREPARED','SUBMITTING','UNKNOWN','COMPLETED','REJECTED','CANCELLED']),result:stationSupportResultSchema.nullable()});
const stateSchema=z.strictObject({workspaceVersion:z.literal(1),scope:z.string(),actor:actorSchema,currencyCode:z.string().regex(/^[A-Z]{3}$/),draft:webWorkspaceDraftSchema,intent:z.strictObject({originalSessionId:z.uuid(),checkout:checkoutSaleSchema,state:z.enum(['PREPARED','SUBMITTING','UNKNOWN','COMPLETED','CANCELLED']),outcome:stationWorkspaceCheckoutSchema.nullable()}).nullable(),support:supportSchema.optional()});
export type WebWorkspaceState=z.infer<typeof stateSchema>;
export type WebWorkspaceOutcome=Extract<StationWorkspaceResult,{kind:'CHECKOUT'}>;
export const webWorkspaceKey=(actor:Pick<WebWorkspaceActor,'organizationId'|'deviceId'>)=>`${actor.organizationId}:${actor.deviceId}`;
const sameActor=(a:WebWorkspaceActor,b:WebWorkspaceActor)=>(Object.keys(actorSchema.shape) as (keyof WebWorkspaceActor)[]).every(key=>a[key]===b[key]);
export function webWorkspaceOutcomeMatches(saved:WebWorkspaceState,outcome:WebWorkspaceOutcome){const intent=saved.intent;return !!intent&&sameActor(saved.actor,outcome)&&outcome.originalSessionId===intent.originalSessionId&&outcome.checkoutKey===intent.checkout.idempotencyKey&&(outcome.status!=='COMPLETED'||!!outcome.result&&isConfirmedAccountCheckout(outcome.result,intent.checkout));}
function draftMatches(draft:WebWorkspaceDraft,checkout:CheckoutSaleValues){
 const lines=draft.cart.map(l=>[l.productId,l.variantId,l.quantity,l.manualPriceMinor??null,[...l.modifierOptionIds].sort(),l.itemNote??null]);
 const submitted=checkout.items.map(l=>[l.productId,l.variantId,l.quantity,l.unitPriceMinor??null,[...l.modifierOptionIds].sort(),l.itemNote??null]);
 return JSON.stringify(lines)===JSON.stringify(submitted)&&checkout.customerId===(draft.customer?.id??null)&&checkout.openTicketId===(draft.ticket?.id??null)&&checkout.discountId===draft.discountId&&checkout.taxRateId===draft.taxRateId&&checkout.diningOptionId===draft.diningOptionId;
}
export function decodeWebWorkspace(raw:unknown):WebWorkspaceState{
 const saved=stateSchema.parse(raw),intent=saved.intent;
 if(saved.scope!==webWorkspaceKey(saved.actor))throw Error('Saved workspace scope is inconsistent.');
 if(intent){
  if(intent.checkout.storeId!==saved.actor.storeId||intent.checkout.registerId!==saved.actor.registerId||!intent.checkout.discountApproval||!draftMatches(saved.draft,intent.checkout))throw Error('Saved checkout binding, cart or quote changed.');
  if(['COMPLETED','CANCELLED'].includes(intent.state)){if(!intent.outcome||intent.outcome.status!==intent.state||!webWorkspaceOutcomeMatches(saved,intent.outcome))throw Error('Saved outcome needs review.');}
  else if(intent.outcome)throw Error('An unresolved checkout contains a final outcome.');
 }
 return saved;
}
const stores=['pending-cash-sales','station-cash-drafts','station-cash-pay-ins'] as const;
async function database():Promise<IDBDatabase>{
 if(typeof indexedDB==='undefined')throw Error('Station storage is unavailable.');
 return new Promise((resolve,reject)=>{const request=indexedDB.open('tindio-station-sales',3);request.onupgradeneeded=()=>{for(const name of stores)if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name,{keyPath:'scope'});};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error??Error('Station storage failed.'));request.onblocked=()=>reject(Error('Close other station tabs and retry storage.'));});
}
// A tagged row in the existing draft store also blocks old cashier reservation paths.
async function transaction<T>(mode:IDBTransactionMode,work:(rows:unknown[][],drafts:IDBObjectStore)=>T):Promise<T>{
 const db=await database();try{return await new Promise<T>((resolve,reject)=>{
  const tx=db.transaction([...stores],mode);let result:T,remaining=stores.length;const rows:unknown[][]=[];
  tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(tx.error??Error('Station storage could not be updated.'));
  stores.forEach((name,index)=>{const request=tx.objectStore(name).getAll();request.onsuccess=()=>{rows[index]=request.result;if(--remaining===0)try{result=work(rows,tx.objectStore(stores[1]));}catch(error){tx.abort();reject(error);}};});
 });}finally{db.close();}
}
function inspect(rows:unknown[][],actor:Pick<WebWorkspaceActor,'organizationId'|'deviceId'>,fullActor?:WebWorkspaceActor){
 const all=rows.flat();if(!all.length)return {legacy:false,saved:null};
 if(all.some(value=>!value||typeof value!=='object'||!('scope' in value)||value.scope!==webWorkspaceKey(actor)))throw Error('Saved station work belongs to another terminal or organization. Restore its original context.');
 const drafts=rows[1],raw=drafts[0];
 if(raw&&typeof raw==='object'&&'workspaceVersion' in raw){
  if(rows[0].length||rows[2].length||drafts.length!==1)throw Error('Competing saved work needs original-path recovery.');
  const saved=decodeWebWorkspace(raw);if(fullActor&&!sameActor(saved.actor,fullActor))throw Error('Saved workspace belongs to another employee or station binding.');
  return {legacy:false,saved};
 }
 return {legacy:true,saved:null};
}
export async function inspectWebWorkspaceRoute(actor:Pick<WebWorkspaceActor,'organizationId'|'deviceId'>){return transaction('readonly',rows=>inspect(rows,actor).legacy?'legacy' as const:inspect(rows,actor).saved?'saved-workspace' as const:'workspace' as const);}
export async function readWebWorkspace(actor:WebWorkspaceActor){actorSchema.parse(actor);return transaction('readonly',rows=>{const result=inspect(rows,actor,actor);if(result.legacy)throw Error('Finish the original station cash workflow first.');return result.saved;});}
async function change(actor:WebWorkspaceActor,update:(saved:WebWorkspaceState|null)=>WebWorkspaceState|null){
 actorSchema.parse(actor);await assertLegacyDeliveryResolved();
 return transaction('readwrite',(rows,drafts)=>{const original=inspect(rows,actor,actor);if(original.legacy)throw Error('Finish the original station cash workflow first.');const next=update(original.saved);if(next){decodeWebWorkspace(next);drafts.put(next);}else drafts.delete(webWorkspaceKey(actor));return next;});
}
export async function saveWebWorkspaceDraft(actor:WebWorkspaceActor,draft:WebWorkspaceDraft,currencyCode:string,expectedDraft?:WebWorkspaceDraft){const parsed=webWorkspaceDraftSchema.parse(draft);return change(actor,saved=>{if(expectedDraft&&JSON.stringify(saved?.draft??emptyWebWorkspaceDraft())!==JSON.stringify(webWorkspaceDraftSchema.parse(expectedDraft)))throw Error('The saved cart changed in another tab. Reload before editing.');if(saved?.intent||saved?.support)throw Error('Recover and acknowledge the original action before changing this cart.');return parsed.cart.length||parsed.customer||parsed.ticket?{workspaceVersion:1,scope:webWorkspaceKey(actor),actor,currencyCode,draft:parsed,intent:null}:null;});}
export async function reserveWebWorkspaceCheckout(actor:WebWorkspaceActor,draft:WebWorkspaceDraft,checkout:CheckoutSaleValues,sessionId:string,currencyCode:string){
 const candidate=checkoutSaleSchema.parse(checkout),parsed=webWorkspaceDraftSchema.parse(draft);z.uuid().parse(sessionId);
 if(candidate.storeId!==actor.storeId||candidate.registerId!==actor.registerId||!candidate.discountApproval||!draftMatches(parsed,candidate))throw Error('Checkout does not match the saved cart and quote.');
 const saved=await change(actor,original=>{if(original?.intent||original?.support)throw Error('An original action is already frozen.');if(!original||JSON.stringify(original.draft)!==JSON.stringify(parsed)||original.currencyCode!==currencyCode)throw Error('Saved cart changed in another tab. Reload before payment.');return {...original,intent:{originalSessionId:sessionId,checkout:candidate,state:'PREPARED',outcome:null}};});
 if(!saved)throw Error('Checkout was not saved.');return saved;
}
async function changeIntent(original:WebWorkspaceState,update:(intent:NonNullable<WebWorkspaceState['intent']>)=>NonNullable<WebWorkspaceState['intent']>){return change(original.actor,saved=>{if(!original.intent||!saved?.intent||saved.intent.originalSessionId!==original.intent.originalSessionId||JSON.stringify(saved.intent.checkout)!==JSON.stringify(original.intent.checkout))throw Error('Original checkout custody changed.');return {...saved,intent:update(saved.intent)};});}
export async function saveWebWorkspaceApproval(original:WebWorkspaceState,requestId:string){z.uuid().parse(requestId);return changeIntent(original,intent=>{const approval=intent.checkout.discountApproval;if(intent.state!=='PREPARED'||!approval||approval.requestId&&approval.requestId!==requestId)throw Error('The original approval is frozen.');return {...intent,checkout:{...intent.checkout,discountApproval:{...approval,requestId}}};});}
export async function markWebWorkspaceSubmitting(original:WebWorkspaceState){return changeIntent(original,intent=>{if(!['PREPARED','UNKNOWN','SUBMITTING'].includes(intent.state))throw Error('Checkout is already resolved.');return {...intent,state:'SUBMITTING'};});}
export async function markWebWorkspaceUnknown(original:WebWorkspaceState){return changeIntent(original,intent=>intent.state==='SUBMITTING'?{...intent,state:'UNKNOWN'}:intent);}
export async function settleWebWorkspaceCheckout(original:WebWorkspaceState,outcome:WebWorkspaceOutcome){const parsed=stationWorkspaceCheckoutSchema.parse(outcome);if(!webWorkspaceOutcomeMatches(original,parsed)||parsed.status==='UNRESOLVED')throw Error('Original outcome is not confirmed.');return changeIntent(original,intent=>{if(['COMPLETED','CANCELLED'].includes(intent.state)&&JSON.stringify(intent.outcome)!==JSON.stringify(parsed))throw Error('Original checkout resolved differently. Keep its original outcome.');return {...intent,state:parsed.status as 'COMPLETED'|'CANCELLED',outcome:parsed};});}
export async function acknowledgeWebWorkspaceCheckout(original:WebWorkspaceState){return change(original.actor,saved=>{if(!saved?.intent||!original.intent||saved.intent.checkout.idempotencyKey!==original.intent.checkout.idempotencyKey||!['COMPLETED','CANCELLED'].includes(saved.intent.state)||!saved.intent.outcome||!webWorkspaceOutcomeMatches(saved,saved.intent.outcome))throw Error('Review the original confirmed outcome before continuing.');return saved.intent.state==='COMPLETED'?null:{...saved,intent:null};});}

function supportResultMatches(saved:WebWorkspaceState,result:StationSupportResult){
 const support=saved.support;if(!support||!sameActor(saved.actor,result))return false;if(result.kind==='SUPPORT_OUTCOME')return support.state==='CANCELLED'&&result.status==='CANCELLED'&&webSupportOutcomeMatches(saved,result);
 const op=support.operation;
 if(op.action==='refund')return result.kind==='REFUND'&&result.operationKey===op.refund.idempotencyKey&&result.receiptId===op.receiptId&&result.saleId===op.refund.saleId;
 if(op.action==='cash-movement'){const [whole,fraction='']=op.movement.amount.split('.');const amount=Number(whole)*100+Number((fraction+'00').slice(0,2));return result.kind==='CASH_MOVEMENT'&&result.operationKey===op.movement.idempotencyKey&&result.shiftId===op.movement.shiftId&&result.movementType===op.movement.movementType&&result.amountMinor===amount&&result.reason===op.movement.reason;}
 if(op.action==='receipt-delivery')return result.kind==='DELIVERY'&&result.operationKey===op.delivery.idempotencyKey&&result.receiptId===op.delivery.receiptId&&result.recipient===op.delivery.recipient.toLowerCase();
 if(op.action==='transfer-receive')return result.kind==='TRANSFER_RECEIVED'&&result.operationKey===op.receipt.operationId&&result.stockTransferId===op.receipt.stockTransferId;
 if(op.action==='stock-request-receive')return result.kind==='STOCK_REQUEST_RECEIVED'&&result.operationKey===op.receipt.operationId&&result.stockRequestId===op.receipt.stockRequestId;
 return result.kind==='ATTENDANCE'&&result.operationKey===op.attendance.requestId&&result.targetEmployeeId===op.attendance.employeeId&&result.direction===(op.action==='attendance-clock-in'?'IN':'OUT')&&(!result.result.ok||result.result.entry.employeeId===op.attendance.employeeId&&result.result.entry.storeId===saved.actor.storeId);
}
export async function reserveWebWorkspaceSupport(scope:WebWorkspaceActor,operation:SavedSupportOperation,sessionId:string,currencyCode:string){
 const candidate=savedSupportOperationSchema.parse(operation);z.uuid().parse(sessionId);
 return change(scope,saved=>{if(saved?.intent)throw Error('Resolve the original checkout first.');if(saved?.support){if(JSON.stringify(saved.support.operation)!==JSON.stringify(candidate))throw Error('A different original action is already saved.');return saved;}return {...(saved??{workspaceVersion:1 as const,scope:webWorkspaceKey(scope),actor:actorSchema.parse(scope),currencyCode,draft:emptyWebWorkspaceDraft(),intent:null}),support:{operation:candidate,originalSessionId:sessionId,approvalRequestId:null,state:'PREPARED',result:null}};});
}
async function changeSupport(original:WebWorkspaceState,update:(support:NonNullable<WebWorkspaceState['support']>)=>NonNullable<WebWorkspaceState['support']>|null){
 return change(original.actor,saved=>{if(!saved?.support||!original.support||JSON.stringify(saved.support.operation)!==JSON.stringify(original.support.operation)||saved.support.originalSessionId!==original.support.originalSessionId)throw Error('Original supporting-action custody changed.');const next=update(saved.support);if(next)return {...saved,support:next};const remaining={...saved};delete remaining.support;return remaining.draft.cart.length||remaining.draft.customer||remaining.draft.ticket?remaining:null;});
}
export async function saveWebWorkspaceSupportApproval(original:WebWorkspaceState,requestId:string){z.uuid().parse(requestId);return changeSupport(original,s=>{if(s.state!=='PREPARED'||s.approvalRequestId&&s.approvalRequestId!==requestId)throw Error('Original action approval is frozen.');return {...s,approvalRequestId:requestId};});}
export async function markWebWorkspaceSupportSubmitting(original:WebWorkspaceState){return changeSupport(original,s=>{if(!['PREPARED','SUBMITTING','UNKNOWN'].includes(s.state))throw Error('Original action already resolved.');return {...s,state:'SUBMITTING'};});}
export async function markWebWorkspaceSupportUnknown(original:WebWorkspaceState){return changeSupport(original,s=>s.state==='SUBMITTING'?{...s,state:'UNKNOWN'}:s);}
export async function settleWebWorkspaceSupport(original:WebWorkspaceState,result:StationSupportResult){
 const parsed=stationSupportResultSchema.parse(result);if(!supportResultMatches(original,parsed))throw Error('Supporting result does not match the original action.');
 return changeSupport(original,s=>{if(!['SUBMITTING','UNKNOWN'].includes(s.state))throw Error('Original action cannot be completed in this state.');return {...s,state:parsed.kind==='ATTENDANCE'&&!parsed.result.ok?'REJECTED':'COMPLETED',result:parsed};});
}
export async function acknowledgeWebWorkspaceSupport(original:WebWorkspaceState){return changeSupport(original,s=>{if(!['COMPLETED','REJECTED','CANCELLED'].includes(s.state)||!s.result||!supportResultMatches(original,s.result))throw Error('Review the original supporting result before continuing.');return null;});}
export async function cancelUnsentWebWorkspaceSupport(original:WebWorkspaceState){return changeSupport(original,s=>{if(s.state!=='PREPARED')throw Error('A sent action must retain its original identity until resolved.');return null;});}

export function webSupportRecoveryCandidate(saved:WebWorkspaceState){const operation=saved.support?.operation;if(!operation||operation.action.startsWith('attendance-'))return null;const {action,...payload}=operation;const approvalRequestId=saved.support?.approvalRequestId??null;return stationSupportRecoveryCandidateSchema.parse(action==='refund'?{kind:action,receiptId:operation.receiptId,refund:{...operation.refund,approvalRequestId}}:action==='cash-movement'?{kind:action,movement:{...operation.movement,approvalRequestId}}:{kind:action,...payload});}
function webSupportOutcomeMatches(saved:WebWorkspaceState,outcome:ReturnType<typeof stationSupportOutcomeSchema.parse>){
 const support=saved.support,candidate=webSupportRecoveryCandidate(saved);if(!support||!candidate||!sameActor(saved.actor,outcome)||outcome.originalSessionId!==support.originalSessionId||outcome.operationKind!==candidate.kind)return false;
 const key=candidate.kind==='refund'?candidate.refund.idempotencyKey:candidate.kind==='cash-movement'?candidate.movement.idempotencyKey:candidate.kind==='receipt-delivery'?candidate.delivery.idempotencyKey:candidate.receipt.operationId;
 return outcome.operationKey===key&&JSON.stringify(outcome.candidate)===JSON.stringify(candidate);
}
export async function settleWebWorkspaceSupportOutcome(original:WebWorkspaceState,result:unknown){
 const outcome=stationSupportOutcomeSchema.parse(result);if(!webSupportOutcomeMatches(original,outcome))throw Error('Original supporting outcome does not match its saved request.');
 if(outcome.status==='COMPLETED'&&(!outcome.result||!supportResultMatches(original,outcome.result)))throw Error('Original supporting result is not confirmed.');
 return changeSupport(original,s=>{if(['COMPLETED','REJECTED','CANCELLED'].includes(s.state))throw Error('Review the saved terminal result before continuing.');return outcome.status==='UNRESOLVED'?s:outcome.status==='CANCELLED'?{...s,state:'CANCELLED',result:outcome}:{...s,state:'COMPLETED',result:outcome.result};});
}
