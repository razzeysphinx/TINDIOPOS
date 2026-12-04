import {stationSupportOperationSchema,type StationSupportOperation,type StationSupportResult,type StationSupportRecoveryCandidate} from '@tindio/contracts/station-support';
import {toRefundRpcArguments} from './refund-compatibility.js';
import {toCashMovementRpcArguments} from './shift-control-compatibility.js';
import {toTransferReceiptRpcArguments} from './transfer-receipt-compatibility.js';
import {toClockInRpcArguments,toClockOutRpcArguments,mapClockInRpcResult,mapClockOutRpcResult} from './attendance-mutation-compatibility.js';
import type {AttendanceMutationRow} from '@tindio/contracts/attendance-mutation';
import {mapPosV2IncomingTransfers} from './live-mappers.js';

export function supportOperation(value:unknown):StationSupportOperation|null{
  const parsed=stationSupportOperationSchema.safeParse(value);return parsed.success?parsed.data:null;
}
export function supportPermissions(operation:StationSupportOperation){
  switch(operation.action){
    case 'receipt-search':case 'receipt-detail':return ['sales.create','receipts.view'];
    case 'receipt-delivery':return ['receipts.reprint'];
    case 'transfers':case 'transfer-receive':case 'stock-request-receive':return ['inventory.transfer.receive'];
    case 'attendance-employees':case 'attendance-clock-in':case 'attendance-clock-out':return ['attendance.use'];
    case 'support-approval-prepare':case 'support-approval-status':case 'support-approval-manager':return ['approvals.request'];
    // Actual operation permission OR a verified per-action manager approval is checked after principal resolution.
    case 'refund':case 'cash-movement':return [];
    case 'support-outcome':case 'support-cancel':return [];
  }
}
function candidatePayload(org:string,candidate:Extract<StationSupportOperation,{action:'support-approval-prepare'}>['candidate']){
  return {...candidate,_values:candidate.kind==='refund'?toRefundRpcArguments(org,candidate.refund):toCashMovementRpcArguments(org,candidate.movement)};
}
export function supportPayload(org:string,operation:StationSupportOperation){
  if(operation.action==='support-outcome'||operation.action==='support-cancel'){
    const candidate=operation.candidate;
    if(candidate.kind==='refund'||candidate.kind==='cash-movement')return {...operation,_candidate:candidatePayload(org,candidate)};
    if(candidate.kind==='receipt-delivery')return {...operation,_candidate:candidate};
    const original=supportPayload(org,{action:candidate.kind,receipt:candidate.receipt} as StationSupportOperation) as Record<string,unknown>;
    return {...operation,_candidate:{...candidate,_values:original._values}};
  }
  if(operation.action.startsWith('support-approval-')&&'candidate' in operation)return {...operation,_candidate:candidatePayload(org,operation.candidate)};
  if(operation.action==='refund')return {...operation,_values:toRefundRpcArguments(org,operation.refund),_candidate:candidatePayload(org,{kind:'refund',receiptId:operation.receiptId,refund:operation.refund})};
  if(operation.action==='cash-movement')return {...operation,_values:toCashMovementRpcArguments(org,operation.movement),_candidate:candidatePayload(org,{kind:'cash-movement',movement:operation.movement})};
  if(operation.action==='transfer-receive')return {...operation,_values:toTransferReceiptRpcArguments(org,operation.receipt)};
  if(operation.action==='stock-request-receive')return {...operation,_values:{target_organization_id:org,target_stock_request_id:operation.receipt.stockRequestId,target_operation_id:operation.receipt.operationId,target_note:operation.receipt.note,target_lines:operation.receipt.lines.map(line=>({stock_transfer_line_id:line.stockTransferLineId,received_quantity:line.receivedQuantity,short_quantity:line.shortQuantity,discrepancy_note:line.discrepancyNote||null}))}};
  if(operation.action==='attendance-clock-in')return {...operation,_values:toClockInRpcArguments(org,operation.attendance)};
  if(operation.action==='attendance-clock-out')return {...operation,_values:toClockOutRpcArguments(org,operation.attendance)};
  return operation;
}
const expectedKinds:Record<StationSupportOperation['action'],string>={
  'support-outcome':'SUPPORT_OUTCOME','support-cancel':'SUPPORT_OUTCOME',
  'receipt-search':'RECEIPTS','receipt-detail':'RECEIPT_DETAIL','receipt-delivery':'DELIVERY',refund:'REFUND','cash-movement':'CASH_MOVEMENT',transfers:'TRANSFERS','transfer-receive':'TRANSFER_RECEIVED','stock-request-receive':'STOCK_REQUEST_RECEIVED','attendance-employees':'ATTENDANCE_EMPLOYEES','attendance-clock-in':'ATTENDANCE','attendance-clock-out':'ATTENDANCE','support-approval-prepare':'SUPPORT_APPROVAL','support-approval-status':'SUPPORT_APPROVAL','support-approval-manager':'SUPPORT_APPROVAL',
};
export function expectedSupportKind(operation:StationSupportOperation){return expectedKinds[operation.action];}
export function supportResultMatchesOperation(result:StationSupportResult,operation:StationSupportOperation):boolean{
  if(result.kind!==expectedSupportKind(operation))return false;
  if(result.kind==='REFUND'&&operation.action==='refund')return result.operationKey===operation.refund.idempotencyKey&&result.receiptId===operation.receiptId&&result.saleId===operation.refund.saleId;
  if(result.kind==='DELIVERY'&&operation.action==='receipt-delivery')return result.operationKey===operation.delivery.idempotencyKey&&result.receiptId===operation.delivery.receiptId&&result.recipient===operation.delivery.recipient.toLowerCase();
  if(result.kind==='CASH_MOVEMENT'&&operation.action==='cash-movement')return result.operationKey===operation.movement.idempotencyKey&&result.shiftId===operation.movement.shiftId&&result.movementType===operation.movement.movementType&&result.amountMinor===toCashMovementRpcArguments(result.organizationId,operation.movement).target_amount_minor&&result.reason===operation.movement.reason;
  if(result.kind==='TRANSFER_RECEIVED'&&operation.action==='transfer-receive')return result.operationKey===operation.receipt.operationId&&result.stockTransferId===operation.receipt.stockTransferId;
  if(result.kind==='STOCK_REQUEST_RECEIVED'&&operation.action==='stock-request-receive')return result.operationKey===operation.receipt.operationId&&result.stockRequestId===operation.receipt.stockRequestId;
  if(result.kind==='ATTENDANCE'&&(operation.action==='attendance-clock-in'||operation.action==='attendance-clock-out'))return result.operationKey===operation.attendance.requestId&&result.targetEmployeeId===operation.attendance.employeeId&&result.direction===(operation.action==='attendance-clock-in'?'IN':'OUT')&&(!result.result.ok||(result.result.entry.employeeId===operation.attendance.employeeId&&result.result.entry.storeId===result.storeId));
  if(result.kind==='SUPPORT_APPROVAL'&&'candidate' in operation)return (operation.candidate.kind==='refund'||operation.candidate.kind==='cash-movement')&&result.operationKey===(operation.candidate.kind==='refund'?operation.candidate.refund.idempotencyKey:operation.candidate.movement.idempotencyKey);
  if(result.kind==='SUPPORT_OUTCOME'&&(operation.action==='support-outcome'||operation.action==='support-cancel')){
    const candidate=operation.candidate;
    const key=candidate.kind==='refund'?candidate.refund.idempotencyKey:candidate.kind==='cash-movement'?candidate.movement.idempotencyKey:candidate.kind==='receipt-delivery'?candidate.delivery.idempotencyKey:candidate.receipt.operationId;
    if(result.originalSessionId!==operation.originalSessionId||result.operationKey!==key||result.operationKind!==candidate.kind||JSON.stringify(result.candidate)!==JSON.stringify(candidate))return false;
    if(result.result){
      const inner=result.result;
      if(inner.organizationId!==result.organizationId||inner.deviceId!==result.deviceId||inner.storeId!==result.storeId||inner.registerId!==result.registerId||inner.currentOperatorSessionId!==result.currentOperatorSessionId||inner.employeeId!==result.employeeId)return false;
      const {kind,...fields}=candidate;return supportResultMatchesOperation(inner,{...fields,action:kind} as StationSupportOperation);
    }
  }
  return true;
}
export function mapSupportResponse(value:Record<string,unknown>,operation:StationSupportOperation){
  if(value.kind==='RECEIPTS'){
    if(!Array.isArray(value._receipts))return false;value.hasMore=value._receipts.length>25;value.receipts=value._receipts.slice(0,25);delete value._receipts;
  }
  if(value.kind==='TRANSFERS'){
    if(!Array.isArray(value._transfers))return false;const transfers=mapPosV2IncomingTransfers(value._transfers);if(transfers.length!==value._transfers.length)return false;value.transfers=transfers;delete value._transfers;
  }
  if(value.kind==='ATTENDANCE_EMPLOYEES'){
    if(!Array.isArray(value._employees))return false;
    value.employees=value._employees.map((raw:Record<string,unknown>)=>({id:raw.employee_id,employeeNumber:raw.employee_number,name:raw.employee_name,pinIsSet:raw.pin_is_set,entry:raw.entry_id&&raw.entry_store_id?{id:raw.entry_id,employeeId:raw.employee_id,employeeName:raw.employee_name,storeId:raw.entry_store_id,storeName:raw.entry_store_name,clockedInAt:raw.clocked_in_at}:null}));delete value._employees;
  }
  if(value.kind==='ATTENDANCE'){
    const row=value._attendanceRow as AttendanceMutationRow|undefined;
    if(!row||!('attendance' in operation)||typeof row.message!=='string'||row.employee_id!==operation.attendance.employeeId||!['CLOCKED_IN','CLOCKED_OUT','ALREADY_CLOCKED_IN','NOT_CLOCKED_IN','INVALID_PIN','PIN_LOCKED','PIN_NOT_SET','EMPLOYEE_INACTIVE','STORE_NOT_ALLOWED','ATTENDANCE_NOT_ALLOWED','EMPLOYEE_UNAVAILABLE','EMPLOYEE_NOT_FOUND','OPEN_REGISTER_SHIFT'].includes(row.result_code))return false;
    value.result=operation.action==='attendance-clock-in'?mapClockInRpcResult(row,null):mapClockOutRpcResult(row,null);delete value._attendanceRow;
  }
  return true;
}
