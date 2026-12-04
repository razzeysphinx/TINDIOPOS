import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {resolve,dirname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {chromium} from '@playwright/test';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const server=createServer((request,response)=>{try{
 const url=new URL(request.url,'http://localhost');
 if(url.pathname==='/'){response.setHeader('content-type','text/html');response.end('<!doctype html><title>Workspace custody regression fixture</title>');return;}
 const path=resolve(root,decodeURIComponent(url.pathname.slice('/files/'.length)));if(!url.pathname.startsWith('/files/')||!path.startsWith(root+sep))throw Error('Invalid module path');
 let source=readFileSync(path,'utf8');if(/\.tsx?$/.test(path))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 source=source.replace(/(from\s*|import\s*)(['"])([^'"]+)\2/g,(match,prefix,quote,specifier)=>{
  let target=specifier;if(specifier==='@/features/offline/browser-custody')target='data:text/javascript,export async function assertLegacyDeliveryResolved(){}';
  else if(specifier.startsWith('@tindio/contracts/'))target='/files/packages/contracts/src/'+specifier.slice('@tindio/contracts/'.length)+'.ts';
  else if(specifier==='zod')target='/files/node_modules/zod/index.js';
  return prefix+quote+target+quote;
 });response.setHeader('content-type','text/javascript');response.end(source);
 }catch(error){response.statusCode=500;response.end(String(error));}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext(),page=await context.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/`);
 const result=await page.evaluate(async()=>{
  const w=await import('/files/src/features/pos/web-station-workspace-store.ts'),legacy=await import('/files/src/features/pos/station-pending-sale.ts');
  const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,actor={organizationId:uuid(1),deviceId:uuid(2),storeId:uuid(3),registerId:uuid(4),employeeId:uuid(5)},session=uuid(6);
  const line={productId:uuid(7),variantId:null,quantity:1,modifierOptionIds:[],productName:'Coffee',variantName:null,sku:null,barcode:null,categoryId:null,priceMinor:100,unit:'each',imageUrl:null,isVariablePrice:false,allowFractionalQuantity:false,manualPriceMinor:null,modifiers:[]};
  const draft={...w.emptyWebWorkspaceDraft(),cart:[line]},checkout={storeId:actor.storeId,registerId:actor.registerId,idempotencyKey:uuid(8),customerId:null,loyaltyRedemptionPoints:0,discountId:null,taxRateId:null,diningOptionId:null,openTicketId:null,discountApproval:{version:1,requestId:null,expectedTotalMinor:100},items:[{productId:line.productId,variantId:null,quantity:1,unitPriceMinor:null,modifierOptionIds:[],itemNote:null}],payments:[{paymentMethodId:uuid(9),tenderedAmount:'2.00',referenceNumber:'',note:''}]};
  const checks=[];function check(value,label){if(!value)throw Error(label);checks.push(label);}async function rejects(fn,label){try{await fn();}catch{checks.push(label);return;}throw Error('Expected rejection: '+label);}
  const operation={action:'cash-movement',movement:{shiftId:uuid(50),movementType:'PAY_OUT',amount:'2.00',reason:'Supplies',idempotencyKey:uuid(51)}};
  await w.saveWebWorkspaceDraft(actor,draft,'PHP');
  let state=await w.reserveWebWorkspaceSupport(actor,operation,session,'PHP');check(JSON.stringify(state.draft)===JSON.stringify(draft),'support preserves current cart');
  await rejects(()=>w.saveWebWorkspaceDraft(actor,{...draft,cart:[]},'PHP'),'support blocks cart edits');
  await rejects(()=>w.reserveWebWorkspaceCheckout(actor,draft,checkout,session,'PHP'),'support blocks checkout reservation');
  await rejects(()=>w.reserveWebWorkspaceSupport(actor,{...operation,movement:{...operation.movement,idempotencyKey:uuid(52)}},session,'PHP'),'support blocks competing request keys');
  await w.saveWebWorkspaceSupportApproval(state,uuid(53));state=await w.readWebWorkspace(actor);check(state.support.approvalRequestId===uuid(53),'approval ID survives IndexedDB restoration');
  check(w.webSupportRecoveryCandidate(state).movement.approvalRequestId===uuid(53),'outcome candidate carries actual approved request identity');
  await rejects(()=>w.saveWebWorkspaceSupportApproval(state,uuid(54)),'approval ID cannot be replaced');
  await w.markWebWorkspaceSupportSubmitting(state);state=await w.readWebWorkspace(actor);await w.markWebWorkspaceSupportUnknown(state);state=await w.readWebWorkspace(actor);
  await rejects(()=>w.cancelUnsentWebWorkspaceSupport(state),'unknown cannot locally cancel');await rejects(()=>w.acknowledgeWebWorkspaceSupport(state),'unknown cannot acknowledge');
  const base={ok:true,...actor,currentOperatorSessionId:uuid(90)};
  const result={...base,kind:'CASH_MOVEMENT',operationKey:operation.movement.idempotencyKey,shiftId:operation.movement.shiftId,movementType:'PAY_OUT',amountMinor:200,reason:'Supplies',movementId:uuid(55),createdAt:'2026-12-02T00:00:00Z',wasReplayed:false};
  await rejects(()=>w.settleWebWorkspaceSupport(state,{...result,employeeId:uuid(90)}),'support rejects foreign result actor');await rejects(()=>w.settleWebWorkspaceSupport(state,{...result,operationKey:uuid(90)}),'support rejects another operation key');
  await w.settleWebWorkspaceSupport(state,result);state=await w.readWebWorkspace(actor);check(state.support.state==='COMPLETED','success remains durably saved before acknowledgement');
  await rejects(()=>w.saveWebWorkspaceDraft(actor,draft,'PHP'),'completed support still blocks draft changes');await w.acknowledgeWebWorkspaceSupport(state);state=await w.readWebWorkspace(actor);check(!state.support&&state.draft.cart.length===1,'acknowledgement retains original draft');
  const attendance={action:'attendance-clock-in',attendance:{storeId:actor.storeId,employeeId:actor.employeeId,requestId:uuid(60)}};
  await rejects(()=>w.reserveWebWorkspaceSupport(actor,{...attendance,attendance:{...attendance.attendance,pin:'654321'}},session,'PHP'),'attendance PIN rejected by persistence schema');
  state=await w.reserveWebWorkspaceSupport(actor,attendance,session,'PHP');check(!JSON.stringify(state).includes('654321')&&!JSON.stringify(state).includes('"pin"'),'attendance stores no PIN');await w.cancelUnsentWebWorkspaceSupport(state);
  const operations=[operation,
   {action:'refund',receiptId:uuid(61),refund:{saleId:uuid(62),paymentMethodId:uuid(9),idempotencyKey:uuid(63),reason:'Returned',referenceNumber:'',items:[{saleItemId:uuid(64),quantity:1,returnToStock:true}]}},
   {action:'receipt-delivery',delivery:{receiptId:uuid(61),recipient:'Customer@Example.com',idempotencyKey:uuid(65)}},
   {action:'transfer-receive',receipt:{operationId:uuid(66),stockTransferId:uuid(67),note:'',lines:[{stockTransferLineId:uuid(68),receivedQuantity:'1',shortQuantity:'0',discrepancyNote:''}]}},
   {action:'stock-request-receive',receipt:{operationId:uuid(69),stockRequestId:uuid(70),note:'',lines:[{stockTransferLineId:uuid(68),receivedQuantity:'1',shortQuantity:'0',discrepancyNote:''}]}},
  ];
  for(const op of operations){state=await w.reserveWebWorkspaceSupport(actor,op,session,'PHP');if(op.action==='cash-movement'||op.action==='refund'){await w.saveWebWorkspaceSupportApproval(state,uuid(53));state=await w.readWebWorkspace(actor);}await w.markWebWorkspaceSupportSubmitting(state);state=await w.readWebWorkspace(actor);await w.markWebWorkspaceSupportUnknown(state);state=await w.readWebWorkspace(actor);const candidate=w.webSupportRecoveryCandidate(state),operationKey=candidate.kind==='refund'?candidate.refund.idempotencyKey:candidate.kind==='cash-movement'?candidate.movement.idempotencyKey:candidate.kind==='receipt-delivery'?candidate.delivery.idempotencyKey:candidate.receipt.operationId;const outcome={...base,kind:'SUPPORT_OUTCOME',status:'CANCELLED',operationKind:candidate.kind,operationKey,originalSessionId:session,candidate,result:null};await rejects(()=>w.settleWebWorkspaceSupportOutcome(state,{...outcome,originalSessionId:uuid(90)}),op.action+' crossed-session outcome rejected');await rejects(()=>w.settleWebWorkspaceSupportOutcome(state,{...outcome,operationKey:uuid(90)}),op.action+' crossed-key outcome rejected');await w.settleWebWorkspaceSupportOutcome(state,outcome);state=await w.readWebWorkspace(actor);check(state.support.state==='CANCELLED',op.action+' canonical cancellation persists');await w.acknowledgeWebWorkspaceSupport(state);}
  const delivery=operations[2];state=await w.reserveWebWorkspaceSupport(actor,delivery,session,'PHP');await w.markWebWorkspaceSupportSubmitting(state);state=await w.readWebWorkspace(actor);await w.settleWebWorkspaceSupport(state,{...base,kind:'DELIVERY',operationKey:delivery.delivery.idempotencyKey,receiptId:delivery.delivery.receiptId,recipient:'customer@example.com',deliveryRequestId:uuid(71),status:'queued',wasReplayed:false});state=await w.readWebWorkspace(actor);check(state.support.operation.delivery.recipient==='Customer@Example.com','canonical lowercase recipient matches without changing frozen input');await w.acknowledgeWebWorkspaceSupport(state);
  await w.saveWebWorkspaceDraft(actor,{...w.emptyWebWorkspaceDraft(),diningOptionId:uuid(72)},'PHP');state=await w.reserveWebWorkspaceSupport(actor,attendance,session,'PHP');await w.cancelUnsentWebWorkspaceSupport(state);check(await w.readWebWorkspace(actor)===null,'configuration-only selection does not retain custody after support cancellation');
  return checks;

 });assert.ok(result.length>=20);for(const label of result)process.stdout.write('PASS '+label+'\n');
 await context.close();
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
