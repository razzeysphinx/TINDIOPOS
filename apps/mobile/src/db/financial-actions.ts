import {z} from 'zod';
import {refundSaleSchema} from '@tindio/contracts/refund';
import {cashMovementSchema} from '@tindio/contracts/shift-control';
import type {RequestManagerApprovalValues} from '@tindio/contracts/approval-control';
import {getTindioDatabase} from './database';

const scopeSchema=z.object({organizationId:z.uuid(),employeeId:z.uuid(),deviceId:z.uuid(),storeId:z.uuid(),registerId:z.uuid()}).strict();
const draftSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('REFUND'),receiptId:z.uuid(),receiptNumber:z.number().int().positive(),saleId:z.uuid(),values:refundSaleSchema.omit({saleId:true,approvalRequestId:true}).strict()}).strict(),
  z.object({kind:z.literal('PAY_OUT'),values:cashMovementSchema.omit({approvalRequestId:true}).extend({movementType:z.literal('PAY_OUT'),amount:cashMovementSchema.shape.amount.refine(value=>Number(value)>0,'Enter a positive pay-out amount.')}).strict()}).strict(),
]);
const resultSchema=z.object({ok:z.literal(true),message:z.string().min(1),data:z.object({refundId:z.uuid(),refundNumber:z.number().int().positive(),totalMinor:z.number().int().nonnegative(),wasReplayed:z.boolean()}).optional()});
export type FinancialScope=z.infer<typeof scopeSchema>;
export type FinancialActionDraft=z.infer<typeof draftSchema>;
export type FinancialAction={scope:FinancialScope;draft:FinancialActionDraft;approvalRequestId:string|null;state:'PREPARED'|'SUBMITTING'|'UNKNOWN'|'COMPLETED'|'CANCELLED';result:z.infer<typeof resultSchema>|null};
type Row={organization_id:string;employee_id:string;device_id:string;store_id:string;register_id:string;idempotency_key:string;draft_json:string;approval_request_id:string|null;state:FinancialAction['state'];result_json:string|null;acknowledged_at:string|null};
function decode(row:Row):FinancialAction{
  const scope=scopeSchema.parse({organizationId:row.organization_id,employeeId:row.employee_id,deviceId:row.device_id,storeId:row.store_id,registerId:row.register_id});
  const draft=draftSchema.parse(JSON.parse(row.draft_json));
  if(draft.values.idempotencyKey!==row.idempotency_key)throw Error('Saved financial action identity is inconsistent.');
  if(row.approval_request_id!==null)z.uuid().parse(row.approval_request_id);
  if(!['PREPARED','SUBMITTING','UNKNOWN','COMPLETED','CANCELLED'].includes(row.state))throw Error('Saved action state is invalid.');
  const result=row.result_json?resultSchema.parse(JSON.parse(row.result_json)):null;
  if(row.state==='COMPLETED'&&(!result||draft.kind==='REFUND'&&!result.data))throw Error('Saved financial result is incomplete.');
  return {scope,draft,approvalRequestId:row.approval_request_id,state:row.state,result};
}
function sameOriginal(a:Pick<FinancialAction,'scope'|'draft'>,b:Pick<FinancialAction,'scope'|'draft'>){return JSON.stringify(a.scope)===JSON.stringify(b.scope)&&JSON.stringify(a.draft)===JSON.stringify(b.draft);}
export async function loadFinancialAction(){
  const row=await (await getTindioDatabase()).getFirstAsync<Row>('SELECT * FROM account_financial_actions WHERE acknowledged_at IS NULL ORDER BY created_at LIMIT 1');
  return row?decode(row):null;
}
export async function prepareFinancialAction(scope:FinancialScope,draft:FinancialActionDraft){
  scope=scopeSchema.parse(scope);draft=draftSchema.parse(draft);
  const db=await getTindioDatabase();
  await db.withExclusiveTransactionAsync(async tx=>{
    const pending=await tx.getFirstAsync<Row>('SELECT * FROM account_financial_actions WHERE acknowledged_at IS NULL');
    if(pending){if(!sameOriginal(decode(pending),{scope,draft}))throw Error('Resolve the original saved action before starting another.');return;}
    const finalizing=await tx.getFirstAsync<{shift_id:string}>("SELECT shift_id FROM shift_finalization_guards WHERE organization_id=? AND store_id=? AND register_id=? AND state='FINALIZING'",scope.organizationId,scope.storeId,scope.registerId);
    if(finalizing)throw Error('Shift finalization is in progress.');
    await tx.runAsync("INSERT INTO account_financial_actions(idempotency_key,organization_id,employee_id,device_id,store_id,register_id,draft_json,state,created_at) VALUES(?,?,?,?,?,?,?,'PREPARED',?)",draft.values.idempotencyKey,scope.organizationId,scope.employeeId,scope.deviceId,scope.storeId,scope.registerId,JSON.stringify(draft),new Date().toISOString());
  });
  const saved=await loadFinancialAction();if(!saved||!sameOriginal(saved,{scope,draft}))throw Error('The original financial action was not saved.');return saved;
}
async function updateOriginal(action:FinancialAction,change:(tx:Awaited<ReturnType<typeof getTindioDatabase>>,row:Row)=>Promise<void>){
  const db=await getTindioDatabase();
  await db.withExclusiveTransactionAsync(async tx=>{
    const row=await tx.getFirstAsync<Row>('SELECT * FROM account_financial_actions WHERE idempotency_key=?',action.draft.values.idempotencyKey);
    if(!row||row.acknowledged_at||!sameOriginal(decode(row),action))throw Error('Original financial custody changed.');
    await change(tx,row);
  });
}
export async function saveFinancialApproval(action:FinancialAction,id:string){
  z.uuid().parse(id);
  await updateOriginal(action,async(tx,row)=>{
    if(row.state!=='PREPARED'||row.approval_request_id&&row.approval_request_id!==id)throw Error('Original approval is already frozen.');
    await tx.runAsync('UPDATE account_financial_actions SET approval_request_id=? WHERE idempotency_key=?',id,row.idempotency_key);
  });
}
export async function markFinancialSubmitting(action:FinancialAction,approvalRequestId:string|null){
  await updateOriginal(action,async(tx,row)=>{
    if(!['PREPARED','SUBMITTING','UNKNOWN'].includes(row.state)||row.approval_request_id!==approvalRequestId)throw Error('Original approval or submission changed.');
    await tx.runAsync("UPDATE account_financial_actions SET state='SUBMITTING' WHERE idempotency_key=?",row.idempotency_key);
  });
}
export async function markFinancialUnknown(action:FinancialAction){
  await updateOriginal(action,async(tx,row)=>{if(row.state==='SUBMITTING')await tx.runAsync("UPDATE account_financial_actions SET state='UNKNOWN' WHERE idempotency_key=?",row.idempotency_key);});
}
export async function completeFinancialAction(action:FinancialAction,response:unknown){
  const result=resultSchema.parse(response);
  if(action.draft.kind==='REFUND'&&!result.data)throw Error('Refund confirmation is incomplete.');
  await updateOriginal(action,async(tx,row)=>{
    if(!['SUBMITTING','UNKNOWN'].includes(row.state))throw Error('Original action cannot be completed in this state.');
    await tx.runAsync("UPDATE account_financial_actions SET state='COMPLETED',result_json=? WHERE idempotency_key=?",JSON.stringify(result),row.idempotency_key);
  });
}
export async function cancelFinancialAction(action:FinancialAction){
  await updateOriginal(action,async(tx,row)=>{
    if(row.state!=='PREPARED')throw Error('A sent financial action must be resolved with its original key.');
    await tx.runAsync("UPDATE account_financial_actions SET state='CANCELLED',acknowledged_at=? WHERE idempotency_key=?",new Date().toISOString(),row.idempotency_key);
  });
}
export async function acknowledgeFinancialAction(action:FinancialAction){
  await updateOriginal(action,async(tx,row)=>{
    if(row.state!=='COMPLETED')throw Error('Confirm the original result before continuing.');
    await tx.runAsync('UPDATE account_financial_actions SET acknowledged_at=? WHERE idempotency_key=?',new Date().toISOString(),row.idempotency_key);
  });
}
export function financialApprovalRequest(action:FinancialAction):RequestManagerApprovalValues{
  const draft=action.draft,v=draft.values;
  if(draft.kind==='REFUND')return {operationCode:'sales.refund',reason:v.reason,payload:{receipt_id:draft.receiptId,receipt_number:draft.receiptNumber,sale_id:draft.saleId,payment_method_id:draft.values.paymentMethodId,reason:v.reason,reference_number:draft.values.referenceNumber||null,items:draft.values.items.map(i=>({sale_item_id:i.saleItemId,quantity:i.quantity,return_to_stock:i.returnToStock}))}};
  const [whole,fraction='']=draft.values.amount.split('.');
  return {operationCode:'cash.pay_out',reason:v.reason,payload:{shift_id:draft.values.shiftId,movement_type:'PAY_OUT',amount_minor:Number(whole)*100+Number((fraction+'00').slice(0,2)),reason:v.reason}};
}
