import {z} from 'zod';
import type { SQLiteDatabase } from 'expo-sqlite';
import type {StationOutagePermit} from '@tindio/contracts/station-outage';
import {checkoutSaleSchema,isConfirmedAccountCheckout,type CheckoutSaleValues} from '@tindio/contracts/checkout';
import {openTicketCartLineSchema} from '@tindio/contracts/open-ticket-save';
import {stationWorkspaceCustomerSchema,stationWorkspaceTicketSchema,stationWorkspaceCheckoutSchema,type StationWorkspaceResult} from '@tindio/contracts/station-workspace';
import {getTindioDatabase} from '../../db/database';
import {stationSupportResultSchema,stationSupportRecoveryCandidateSchema,type StationSupportResult} from '@tindio/contracts/station-support';
import {refundSaleSchema} from '@tindio/contracts/refund';
import {cashMovementSchema} from '@tindio/contracts/shift-control';
import {receiptDeliverySchema} from '@tindio/contracts/receipt-delivery';
import {receiveStockTransferSchema} from '@tindio/contracts/transfer-receipt';
import {receiveStockRequestSchema} from '@tindio/contracts/stock-request-receipt';
import {clockInSchema,clockOutSchema} from '@tindio/contracts/attendance-mutation';

const scopeSchema=z.object({organizationId:z.uuid(),deviceId:z.uuid(),storeId:z.uuid(),registerId:z.uuid(),employeeId:z.uuid()}).strict();
export type WorkspaceScope=z.infer<typeof scopeSchema>;
export const workspaceDraftSchema=z.object({cart:z.array(openTicketCartLineSchema.extend({imageUrl:z.string().nullable().default(null),hasModifiers:z.boolean().optional()})).max(100),customer:stationWorkspaceCustomerSchema.nullable(),discountId:z.uuid().nullable(),taxRateId:z.uuid().nullable(),diningOptionId:z.uuid().nullable(),ticket:stationWorkspaceTicketSchema.nullable()}).strict();
export type WorkspaceDraft=z.infer<typeof workspaceDraftSchema>;
export const emptyWorkspaceDraft=():WorkspaceDraft=>({cart:[],customer:null,discountId:null,taxRateId:null,diningOptionId:null,ticket:null});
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
const stateSchema=z.object({scope:scopeSchema,draft:workspaceDraftSchema,intent:z.object({originalSessionId:z.uuid(),checkout:checkoutSaleSchema,state:z.enum(['PREPARED','SUBMITTING','UNKNOWN','COMPLETED','CANCELLED']),outcome:stationWorkspaceCheckoutSchema.nullable()}).nullable(),support:supportSchema.optional()});
export type WorkspaceState=z.infer<typeof stateSchema>;
export type WorkspaceOutcome=Extract<StationWorkspaceResult,{kind:'CHECKOUT'}>;
type Row={organization_id:string;device_id:string;store_id:string;register_id:string;employee_id:string;state_json:string};
const sameScope=(a:WorkspaceScope,b:WorkspaceScope)=>['organizationId','deviceId','storeId','registerId','employeeId'].every(key=>a[key as keyof WorkspaceScope]===b[key as keyof WorkspaceScope]);
function decode(row:Row){
  const state=stateSchema.parse(JSON.parse(row.state_json));
  if(state.scope.organizationId!==row.organization_id||state.scope.deviceId!==row.device_id||state.scope.storeId!==row.store_id||state.scope.registerId!==row.register_id||state.scope.employeeId!==row.employee_id)throw Error('Saved workspace scope is inconsistent.');
  if(state.intent){const i=state.intent;if(i.checkout.storeId!==state.scope.storeId||i.checkout.registerId!==state.scope.registerId)throw Error('Saved checkout binding changed.');if(['COMPLETED','CANCELLED'].includes(i.state)){if(!i.outcome||i.outcome.status!==i.state||!workspaceOutcomeMatches(state,i.outcome))throw Error('Saved financial result needs review.');}else if(i.outcome)throw Error('Unconfirmed checkout has a terminal result.');}
  if(state.intent&&state.support)throw Error('Competing saved transaction paths require review.');
  if(state.support){const s=state.support;if(['COMPLETED','REJECTED','CANCELLED'].includes(s.state)){if(!s.result||!supportResultMatches(state,s.result)||(s.state==='CANCELLED')!==(s.result.kind==='SUPPORT_OUTCOME'&&s.result.status==='CANCELLED'))throw Error('Saved supporting result needs review.');}else if(s.result)throw Error('Unconfirmed supporting action has a terminal result.');}
  return state;
}
export function workspaceOutcomeMatches(saved:WorkspaceState,outcome:WorkspaceOutcome){const i=saved.intent;return !!i&&sameScope(saved.scope,outcome)&&outcome.originalSessionId===i.originalSessionId&&outcome.checkoutKey===i.checkout.idempotencyKey&&(outcome.status!=='COMPLETED'||!!outcome.result&&isConfirmedAccountCheckout(outcome.result,i.checkout));}
export async function readWorkspaceState(scope:WorkspaceScope){
 const row=await (await getTindioDatabase()).getFirstAsync<Row>('SELECT * FROM station_workspace_states LIMIT 1');if(!row)return null;
 const saved=decode(row);if(!sameScope(saved.scope,scope))throw Error('Saved station work belongs to another operator or terminal. Restore its original context.');return saved;
}
async function assertLegacyClear(tx:Awaited<ReturnType<typeof getTindioDatabase>>,outage?:StationOutagePermit){
 const legacy=await tx.getFirstAsync<{count:number}>(`SELECT count(*) AS count FROM (
 SELECT 1 FROM station_cash_drafts UNION ALL SELECT 1 FROM station_cash_checkout_intents WHERE acknowledged_at IS NULL
 UNION ALL SELECT 1 FROM station_cash_pay_in_intents WHERE acknowledged_at IS NULL
 UNION ALL SELECT 1 FROM station_offline_checkout_intents WHERE acknowledged_at IS NULL
 UNION ALL SELECT 1 FROM checkout_intents WHERE state IN ('PREPARED','SUBMITTING','UNKNOWN')
 UNION ALL SELECT 1 FROM account_financial_actions WHERE acknowledged_at IS NULL)`);
 if(!legacy||legacy.count)throw Error('Resolve the original saved transaction path before opening this workspace.');
 const pending=await tx.getAllAsync<{event_id:string;organization_id:string;device_id:string;store_id:string;register_id:string;state:string;payload_json:string;snapshot_json:string}>("SELECT * FROM outbox_events WHERE state<>'SYNCED'");
 for(const row of pending){
  const payload=JSON.parse(row.payload_json),snapshot=JSON.parse(row.snapshot_json);
  if(!outage||row.organization_id!==outage.organizationId||row.device_id!==outage.deviceId||row.store_id!==outage.storeId||row.register_id!==outage.registerId
   ||row.state!=='LOCAL_PENDING'||payload.offline?.operatorManifest!==undefined||payload.offline?.outage?.permitId!==outage.permitId||snapshot.employeeId!==outage.employeeId||snapshot.shiftId!==outage.shiftId)throw Error('Resolve the original saved transaction path before opening this workspace.');
  const event=await tx.getFirstAsync('SELECT event_id FROM station_outage_events WHERE event_id=? AND permit_id=?',row.event_id,outage.permitId);if(!event)throw Error('Saved outage custody needs review.');
 }
}
async function writeState(tx:Awaited<ReturnType<typeof getTindioDatabase>>,state:WorkspaceState){const s=state.scope;await tx.runAsync('INSERT INTO station_workspace_states(organization_id,device_id,store_id,register_id,employee_id,state_json) VALUES(?,?,?,?,?,?) ON CONFLICT(organization_id,device_id) DO UPDATE SET state_json=excluded.state_json',s.organizationId,s.deviceId,s.storeId,s.registerId,s.employeeId,JSON.stringify(state));}
async function changeState(scope:WorkspaceScope,change:(saved:WorkspaceState|null)=>WorkspaceState|null,blockFinalizing=false,outage?:StationOutagePermit):Promise<WorkspaceState|null>{
 const db=await getTindioDatabase();let result:WorkspaceState|null=null;
 await db.withExclusiveTransactionAsync(async tx=>{
   const row=await tx.getFirstAsync<Row>('SELECT * FROM station_workspace_states LIMIT 1');const saved=row?decode(row):null;
   if(saved&&!sameScope(saved.scope,scope))throw Error('Another operator owns this saved workspace.');
   if(!saved||blockFinalizing||outage)await assertLegacyClear(tx,outage);
   if(blockFinalizing){const closing=await tx.getFirstAsync<{shift_id:string}>("SELECT shift_id FROM shift_finalization_guards WHERE organization_id=? AND store_id=? AND register_id=? AND state='FINALIZING'",scope.organizationId,scope.storeId,scope.registerId);if(closing)throw Error('Shift finalization is in progress.');}
   const next=change(saved);result=next;
   if(next)await writeState(tx,stateSchema.parse(next));else if(saved)await tx.runAsync('DELETE FROM station_workspace_states WHERE organization_id=? AND device_id=?',scope.organizationId,scope.deviceId);
 });return result;
}
export async function saveWorkspaceDraft(scope:WorkspaceScope,draft:WorkspaceDraft){
 const parsed=workspaceDraftSchema.parse(draft);return changeState(scope,saved=>{
  if(saved?.intent||saved?.support)throw Error('Recover the original action before changing its draft.');
  return parsed.cart.length||parsed.customer||parsed.ticket?{scope:scopeSchema.parse(scope),draft:parsed,intent:null}:null;
 });
}
export async function saveOutageWorkspaceDraft(scope:WorkspaceScope,draft:WorkspaceDraft,permit:StationOutagePermit){
 if(scope.organizationId!==permit.organizationId||scope.deviceId!==permit.deviceId||scope.storeId!==permit.storeId||scope.registerId!==permit.registerId||scope.employeeId!==permit.employeeId)throw Error('Outage scope changed.');
 const parsed=workspaceDraftSchema.parse(draft);
 return changeState(scope,saved=>{
  if(saved?.intent||saved?.support)throw Error('Recover the original action before changing its draft.');
  return parsed.cart.length?{scope:scopeSchema.parse(scope),draft:parsed,intent:null}:null;
 },false,permit);
}
export async function releaseWorkspaceForOutage(tx:SQLiteDatabase,scope:WorkspaceScope,draft:WorkspaceDraft){
 const row=await tx.getFirstAsync<Row>('SELECT * FROM station_workspace_states LIMIT 1');
 if(!row)throw Error('The original cart is no longer saved.');
 const saved=decode(row);
 if(!sameScope(saved.scope,scope)||saved.intent||saved.support||JSON.stringify(saved.draft)!==JSON.stringify(workspaceDraftSchema.parse(draft)))throw Error('Original cart custody changed.');
 const deleted=await tx.runAsync('DELETE FROM station_workspace_states WHERE organization_id=? AND device_id=?',scope.organizationId,scope.deviceId);
 if(deleted.changes!==1)throw Error('Original cart custody changed.');
}
export async function reserveWorkspaceCheckout(scope:WorkspaceScope,draft:WorkspaceDraft,checkout:CheckoutSaleValues,sessionId:string){
 const candidate=checkoutSaleSchema.parse(checkout),parsed=workspaceDraftSchema.parse(draft);z.uuid().parse(sessionId);
 if(candidate.storeId!==scope.storeId||candidate.registerId!==scope.registerId||candidate.customerId!==(parsed.customer?.id??null)||candidate.openTicketId!==(parsed.ticket?.id??null)||candidate.diningOptionId!==parsed.diningOptionId||candidate.discountId!==parsed.discountId||candidate.taxRateId!==parsed.taxRateId||!candidate.discountApproval)throw Error('Checkout context does not match the saved draft.');
 const lines=parsed.cart.map(line=>[line.productId,line.variantId,line.quantity,line.manualPriceMinor??null,[...line.modifierOptionIds].sort(),line.itemNote??null]);
 const submitted=candidate.items.map(line=>[line.productId,line.variantId,line.quantity,line.unitPriceMinor??null,[...line.modifierOptionIds].sort(),line.itemNote??null]);
 if(JSON.stringify(lines)!==JSON.stringify(submitted))throw Error('Checkout items do not match the saved draft.');
 const result=await changeState(scope,saved=>{
  if(saved?.intent){if(saved.intent.originalSessionId!==sessionId||JSON.stringify(saved.intent.checkout)!==JSON.stringify(candidate))throw Error('The original checkout identity is already frozen.');return saved;}
  if(saved?.support)throw Error('Resolve the saved supporting action before checkout.');
  return {scope:scopeSchema.parse(scope),draft:parsed,intent:{originalSessionId:sessionId,checkout:candidate,state:'PREPARED',outcome:null}};
 },true);if(!result)throw Error('Checkout was not saved.');return result;
}
async function changeIntent(original:WorkspaceState,change:(intent:NonNullable<WorkspaceState['intent']>)=>NonNullable<WorkspaceState['intent']>){
 return changeState(original.scope,saved=>{if(!original.intent||!saved?.intent||JSON.stringify(saved.intent.checkout)!==JSON.stringify(original.intent.checkout)||saved.intent.originalSessionId!==original.intent.originalSessionId)throw Error('Original checkout custody changed.');return {...saved,intent:change(saved.intent)};});
}
export async function saveWorkspaceApproval(original:WorkspaceState,requestId:string){z.uuid().parse(requestId);return changeIntent(original,intent=>{const approval=intent.checkout.discountApproval;if(intent.state!=='PREPARED'||!approval||approval.requestId&&approval.requestId!==requestId)throw Error('The original approval is frozen.');return {...intent,checkout:{...intent.checkout,discountApproval:{...approval,requestId}}};});}
export async function markWorkspaceSubmitting(original:WorkspaceState){return changeIntent(original,intent=>{if(!['PREPARED','UNKNOWN','SUBMITTING'].includes(intent.state))throw Error('Checkout is already resolved.');return {...intent,state:'SUBMITTING'};});}
export async function markWorkspaceUnknown(original:WorkspaceState){return changeIntent(original,intent=>intent.state==='SUBMITTING'?{...intent,state:'UNKNOWN'}:intent);}
export async function settleWorkspaceCheckout(original:WorkspaceState,outcome:WorkspaceOutcome){
 const parsed=stationWorkspaceCheckoutSchema.parse(outcome);if(!workspaceOutcomeMatches(original,parsed)||parsed.status==='UNRESOLVED')throw Error('Original outcome is not confirmed.');
 return changeIntent(original,intent=>{if(['COMPLETED','CANCELLED'].includes(intent.state)&&JSON.stringify(intent.outcome)!==JSON.stringify(parsed))throw Error('Original checkout already resolved differently.');return {...intent,state:parsed.status as 'COMPLETED'|'CANCELLED',outcome:parsed};});
}
export async function acknowledgeWorkspaceCheckout(original:WorkspaceState){
 return changeState(original.scope,saved=>{if(!saved?.intent||!original.intent||saved.intent.checkout.idempotencyKey!==original.intent.checkout.idempotencyKey||!['COMPLETED','CANCELLED'].includes(saved.intent.state)||!saved.intent.outcome||!workspaceOutcomeMatches(saved,saved.intent.outcome))throw Error('Review the original confirmed result before continuing.');return saved.intent.state==='COMPLETED'?null:{...saved,intent:null};});
}

export function workspaceSupportRecoveryCandidate(saved:WorkspaceState){
 const support=saved.support;if(!support)throw Error('Original supporting action is unavailable.');const op=support.operation;
 if(op.action==='refund')return stationSupportRecoveryCandidateSchema.parse({kind:op.action,receiptId:op.receiptId,refund:{...op.refund,approvalRequestId:support.approvalRequestId}});
 if(op.action==='cash-movement')return stationSupportRecoveryCandidateSchema.parse({kind:op.action,movement:{...op.movement,approvalRequestId:support.approvalRequestId}});
 if(op.action==='receipt-delivery')return stationSupportRecoveryCandidateSchema.parse({kind:op.action,delivery:op.delivery});
 if(op.action==='transfer-receive'||op.action==='stock-request-receive')return stationSupportRecoveryCandidateSchema.parse({kind:op.action,receipt:op.receipt});
 throw Error('Attendance recovery requires a fresh employee PIN and the original request.');
}
function supportResultMatches(saved:WorkspaceState,result:StationSupportResult):boolean{
 const support=saved.support;if(!support||!sameScope(saved.scope,result))return false;
 if(result.kind==='SUPPORT_OUTCOME'){
  if(result.status==='UNRESOLVED'||result.originalSessionId!==support.originalSessionId)return false;
  const candidate=workspaceSupportRecoveryCandidate(saved);
  const key=candidate.kind==='refund'?candidate.refund.idempotencyKey:candidate.kind==='cash-movement'?candidate.movement.idempotencyKey:candidate.kind==='receipt-delivery'?candidate.delivery.idempotencyKey:candidate.receipt.operationId;
  if(result.operationKind!==candidate.kind||result.operationKey!==key||JSON.stringify(result.candidate)!==JSON.stringify(candidate))return false;
  return result.status==='CANCELLED'?result.result===null:!!result.result&&result.result.currentOperatorSessionId===result.currentOperatorSessionId&&supportResultMatches(saved,result.result);
 }
 const op=support.operation;
 if(op.action==='refund')return result.kind==='REFUND'&&result.operationKey===op.refund.idempotencyKey&&result.receiptId===op.receiptId&&result.saleId===op.refund.saleId;
 if(op.action==='cash-movement'){const [whole,fraction='']=op.movement.amount.split('.');const amount=Number(whole)*100+Number((fraction+'00').slice(0,2));return result.kind==='CASH_MOVEMENT'&&result.operationKey===op.movement.idempotencyKey&&result.shiftId===op.movement.shiftId&&result.movementType===op.movement.movementType&&result.amountMinor===amount&&result.reason===op.movement.reason;}
 if(op.action==='receipt-delivery')return result.kind==='DELIVERY'&&result.operationKey===op.delivery.idempotencyKey&&result.receiptId===op.delivery.receiptId&&result.recipient===op.delivery.recipient.toLowerCase();
 if(op.action==='transfer-receive')return result.kind==='TRANSFER_RECEIVED'&&result.operationKey===op.receipt.operationId&&result.stockTransferId===op.receipt.stockTransferId;
 if(op.action==='stock-request-receive')return result.kind==='STOCK_REQUEST_RECEIVED'&&result.operationKey===op.receipt.operationId&&result.stockRequestId===op.receipt.stockRequestId;
 return result.kind==='ATTENDANCE'&&result.operationKey===op.attendance.requestId&&result.targetEmployeeId===op.attendance.employeeId&&result.direction===(op.action==='attendance-clock-in'?'IN':'OUT')&&(!result.result.ok||result.result.entry.employeeId===op.attendance.employeeId&&result.result.entry.storeId===saved.scope.storeId);
}
export async function reserveWorkspaceSupport(scope:WorkspaceScope,operation:SavedSupportOperation,sessionId:string){
 const candidate=savedSupportOperationSchema.parse(operation);z.uuid().parse(sessionId);
 return changeState(scope,saved=>{if(saved?.intent)throw Error('Resolve the original checkout first.');if(saved?.support){if(JSON.stringify(saved.support.operation)!==JSON.stringify(candidate))throw Error('A different original action is already saved.');return saved;}return {...(saved??{scope:scopeSchema.parse(scope),draft:emptyWorkspaceDraft(),intent:null}),support:{operation:candidate,originalSessionId:sessionId,approvalRequestId:null,state:'PREPARED',result:null}};});
}
async function changeSupport(original:WorkspaceState,change:(support:NonNullable<WorkspaceState['support']>)=>NonNullable<WorkspaceState['support']>|null){
 return changeState(original.scope,saved=>{if(!saved?.support||!original.support||JSON.stringify(saved.support.operation)!==JSON.stringify(original.support.operation)||saved.support.originalSessionId!==original.support.originalSessionId)throw Error('Original supporting-action custody changed.');const next=change(saved.support);if(next)return {...saved,support:next};const remaining={...saved};delete remaining.support;return remaining.draft.cart.length||remaining.draft.customer||remaining.draft.ticket?remaining:null;});
}
export async function saveWorkspaceSupportApproval(original:WorkspaceState,requestId:string){z.uuid().parse(requestId);return changeSupport(original,s=>{if(s.state!=='PREPARED'||s.approvalRequestId&&s.approvalRequestId!==requestId)throw Error('Original action approval is frozen.');return {...s,approvalRequestId:requestId};});}
export async function markWorkspaceSupportSubmitting(original:WorkspaceState){return changeSupport(original,s=>{if(!['PREPARED','SUBMITTING','UNKNOWN'].includes(s.state))throw Error('Original action already resolved.');return {...s,state:'SUBMITTING'};});}
export async function markWorkspaceSupportUnknown(original:WorkspaceState){return changeSupport(original,s=>s.state==='SUBMITTING'?{...s,state:'UNKNOWN'}:s);}
export async function settleWorkspaceSupport(original:WorkspaceState,result:StationSupportResult){
 const parsed=stationSupportResultSchema.parse(result);if(!supportResultMatches(original,parsed))throw Error('Supporting result does not match the original action.');
 return changeSupport(original,s=>{if(!['SUBMITTING','UNKNOWN',...(parsed.kind==='SUPPORT_OUTCOME'?['PREPARED']:[])].includes(s.state))throw Error('Original action cannot be completed in this state.');return {...s,state:parsed.kind==='SUPPORT_OUTCOME'&&parsed.status==='CANCELLED'?'CANCELLED':parsed.kind==='ATTENDANCE'&&!parsed.result.ok?'REJECTED':'COMPLETED',result:parsed};});
}
export async function acknowledgeWorkspaceSupport(original:WorkspaceState){return changeSupport(original,s=>{if(!['COMPLETED','REJECTED','CANCELLED'].includes(s.state)||!s.result||!supportResultMatches(original,s.result))throw Error('Review the original supporting result before continuing.');return null;});}
export async function cancelUnsentWorkspaceSupport(original:WorkspaceState){return changeSupport(original,s=>{if(s.state!=='PREPARED')throw Error('A sent action must retain its original identity until resolved.');return null;});}
