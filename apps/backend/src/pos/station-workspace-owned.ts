import {isConfirmedAccountCheckout,toAccountCheckoutRpcArguments} from '@tindio/contracts/checkout';
import {stationWorkspaceRequestSchema,stationWorkspaceResultSchema,type StationWorkspaceOperation} from '@tindio/contracts/station-workspace';
import {posOperatorErrorCodeSchema} from '@tindio/contracts/station-operator';
import {authorizeStationOperator} from './station-authorize.js';
import type {StationDiscoveryDependencies} from './station-discovery-owned.js';
import {mapCheckoutRpcResult,type CheckoutRpcRow} from './checkout-compatibility.js';
import {toOpenTicketSaveRpcArguments} from './open-ticket-save-compatibility.js';
import {mapPosV2OpenTickets} from './live-mappers.js';
import {supportOperation,supportPermissions,supportPayload,mapSupportResponse,expectedSupportKind,supportResultMatchesOperation} from './station-support-owned.js';
import {stationSupportResultSchema} from '@tindio/contracts/station-support';

export type StationWorkspaceDependencies=StationDiscoveryDependencies & {
  signingKeyHex:string|undefined;enabled:boolean;nowMs?:()=>number;
  workspace:(args:Record<string,unknown>)=>Promise<unknown>;
};
function requiredPermissions(operation:StationWorkspaceOperation):string[]{
  const support=supportOperation(operation);if(support)return supportPermissions(support);
  const permissions=['sales.create'];
  if(operation.action==='customer-create')permissions.push('customers.manage');
  if(operation.action==='tickets'||operation.action.startsWith('ticket-'))permissions.push('tickets.manage');
  if('checkout' in operation){
    permissions.push('payments.accept');
    if(operation.checkout.discountId)permissions.push('discounts.apply');
    if(operation.checkout.openTicketId)permissions.push('tickets.manage');
  }
  return permissions;
}
function payloadFor(organizationId:string,operation:StationWorkspaceOperation){
  const support=supportOperation(operation);if(support)return supportPayload(organizationId,support);
  return {...operation,
    ...('checkout' in operation?{_checkout:toAccountCheckoutRpcArguments(organizationId,operation.checkout)}:{}),
    ...(operation.action==='ticket-save'?{_ticket:toOpenTicketSaveRpcArguments(organizationId,operation.ticket)}:
      'ticket' in operation&&'lines' in operation.ticket?{_ticket:{target_lines:operation.ticket.lines.map(line=>({ticket_line_id:line.ticketLineId,quantity:line.quantity}))}}:{}),
  };
}
export async function handleOwnedStationWorkspace(request:Request,dependencies:StationWorkspaceDependencies):Promise<Response>{
  const requestId=dependencies.createRequestId();
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-tindio-request-id':requestId}});
  const fail=(reason:string,status?:number)=>reply({ok:false,reason,requestId},status??(reason==='INVALID_REQUEST'?400:reason==='SERVICE_UNAVAILABLE'?503:reason==='OPERATOR_LOCKED'?423:403));
  if(request.method!=='POST')return fail('INVALID_REQUEST',405);
  let raw:unknown;try{raw=await request.json();}catch{return fail('INVALID_REQUEST');}
  const parsed=stationWorkspaceRequestSchema.safeParse(raw);if(!parsed.success)return fail('INVALID_REQUEST');
  const input=parsed.data,operation=input.operation;
  const auth=await authorizeStationOperator(input,requiredPermissions(operation),dependencies);
  if(!auth.ok)return fail(auth.reason);
  if(auth.principal.kind!=='INDIVIDUAL_OPERATOR')return fail('OPERATOR_UNAUTHORIZED');
  if(!dependencies.enabled)return fail('SERVICE_UNAVAILABLE');
  const p=auth.principal;
  const support=supportOperation(operation);
  if(support?.action==='attendance-clock-in'&&support.attendance.storeId!==p.storeId)return fail('STATION_BINDING_INVALID');
  if(support?.action==='refund'||support?.action==='cash-movement'){
    const permission=support.action==='refund'?'sales.refund':support.movement.movementType==='PAY_OUT'?'cash.pay_out':'cash.pay_in';
    const approval=support.action==='refund'?support.refund.approvalRequestId:support.movement.approvalRequestId;
    if(!p.permissions.includes(permission)&&!(approval&&p.permissions.includes('approvals.request')))return fail('OPERATOR_UNAUTHORIZED');
  }
  const scoped='checkout' in operation?operation.checkout:operation.action==='ticket-save'?operation.ticket:null;
  if(scoped&&(scoped.storeId!==p.storeId||scoped.registerId!==p.registerId))return fail('STATION_BINDING_INVALID');
  if(operation.action==='checkout'&&operation.originalSessionId!==p.sessionId)return fail('OPERATOR_UNAUTHORIZED');
  try{
    const result=await dependencies.workspace({target_organization_id:p.organizationId,target_device_id:p.deviceId,target_secret:input.device.secret,
      target_app_version:input.device.appVersion,target_session_id:p.sessionId,target_payload:payloadFor(p.organizationId,operation)});
    if(!result||typeof result!=='object'||Array.isArray(result))return fail('SERVICE_UNAVAILABLE');
    const value=result as Record<string,unknown>;
    if(value.ok!==true){const code=posOperatorErrorCodeSchema.safeParse(value.reason);return fail(code.success?code.data:'SERVICE_UNAVAILABLE');}
    if(support&&!mapSupportResponse(value,support))return fail('SERVICE_UNAVAILABLE');
    if(value.kind==='TICKETS'){
      const tickets=mapPosV2OpenTickets(value._tickets);
      if(!Array.isArray(value._tickets)||tickets.length!==value._tickets.length)return fail('SERVICE_UNAVAILABLE');
      value.tickets=tickets;delete value._tickets;
    }
    if(value.kind==='CHECKOUT'&&value.status==='COMPLETED'){
      value.result=mapCheckoutRpcResult(value._checkoutRow as CheckoutRpcRow,null);delete value._checkoutRow;
    }
    const validated=stationWorkspaceResultSchema.safeParse(value);if(!validated.success)return fail('SERVICE_UNAVAILABLE');
    const r=validated.data;
    if(r.organizationId!==p.organizationId||r.deviceId!==p.deviceId||r.storeId!==p.storeId||r.registerId!==p.registerId||r.currentOperatorSessionId!==p.sessionId||r.employeeId!==p.employeeId)return fail('SERVICE_UNAVAILABLE');
    const expected=support?expectedSupportKind(support):operation.action==='reference'?'REFERENCE':operation.action==='customers'?'CUSTOMERS':operation.action==='customer-create'?'CUSTOMER_CREATED':operation.action==='tickets'?'TICKETS':operation.action.startsWith('ticket-')?'TICKET_CHANGED':operation.action.startsWith('approval-')?'APPROVAL':'CHECKOUT';
    if(r.kind!==expected)return fail('SERVICE_UNAVAILABLE');
    if(support){const checked=stationSupportResultSchema.safeParse(r);if(!checked.success||!supportResultMatchesOperation(checked.data,support))return fail('SERVICE_UNAVAILABLE');}
    if(r.kind==='REFERENCE'&&r.permissions.some(code=>!p.permissions.includes(code)))return fail('SERVICE_UNAVAILABLE');
    if(r.kind==='CHECKOUT'){
      if(!('checkout' in operation)||!('originalSessionId' in operation)||r.originalSessionId!==operation.originalSessionId||r.checkoutKey!==operation.checkout.idempotencyKey)return fail('SERVICE_UNAVAILABLE');
      if(r.status==='COMPLETED'&&!isConfirmedAccountCheckout(r.result,operation.checkout))return fail('SERVICE_UNAVAILABLE');
    }
    if(r.kind==='APPROVAL'){
      if(!('checkout' in operation)||r.originalSessionId!==p.sessionId||r.checkoutKey!==operation.checkout.idempotencyKey||r.quote.totalMinor!==operation.checkout.discountApproval?.expectedTotalMinor||('requestId' in operation&&r.requestId!==operation.requestId))return fail('SERVICE_UNAVAILABLE');
    }
    if(r.kind==='TICKET_CHANGED'&&operation.action==='ticket-cancel'&&r.ticketId!==operation.ticketId)return fail('SERVICE_UNAVAILABLE');
    if(r.kind==='RECEIPTS'&&r.receipts.some(row=>row.store_id!==p.storeId||row.register_id!==p.registerId))return fail('SERVICE_UNAVAILABLE');
    if(r.kind==='RECEIPT_DETAIL'&&(support?.action!=='receipt-detail'||r.detail.receipt.id!==support.receiptId||r.detail.sale.storeId!==p.storeId||r.detail.sale.registerId!==p.registerId))return fail('SERVICE_UNAVAILABLE');
    if(r.kind==='TRANSFERS'&&r.transfers.some(row=>row.destinationStoreId!==p.storeId))return fail('SERVICE_UNAVAILABLE');
    if(r.kind==='SUPPORT_APPROVAL'&&(!support||!('candidate' in support)||r.operationCode!==(support.candidate.kind==='refund'?'sales.refund':'cash.pay_out')||('requestId' in support&&r.requestId!==support.requestId)))return fail('SERVICE_UNAVAILABLE');
    return reply(r);
  }catch{return fail('SERVICE_UNAVAILABLE');}
}
