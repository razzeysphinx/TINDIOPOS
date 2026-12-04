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
  const scope=w.webWorkspaceKey(actor),legacyActor={...actor,operatorKind:'INDIVIDUAL_OPERATOR'},legacyItem={productId:line.productId,variantId:null,name:'Coffee',sku:null,unit:'each',priceMinor:100,quantity:1};
  await w.saveWebWorkspaceDraft(actor,draft,'PHP');await rejects(()=>w.saveWebWorkspaceDraft(actor,{...draft,cart:[{...line,quantity:2}]},'PHP',w.emptyWebWorkspaceDraft()),'stale tab cannot overwrite a newer saved draft');check(await w.inspectWebWorkspaceRoute(actor)==='saved-workspace','tagged route selected before legacy parser');
  await rejects(()=>legacy.readStationCashDraft(scope),'legacy parser rejects tagged workspace');
  await rejects(()=>legacy.saveStationCashDraft(legacyActor,[legacyItem]),'legacy draft writer cannot overwrite workspace');
  await rejects(()=>legacy.saveStationCashDraft(legacyActor,[]),'legacy discard cannot clear workspace');
  await rejects(()=>legacy.reserveStationPendingSale({scope,...actor,operatorKind:'INDIVIDUAL_OPERATOR',originalSessionId:session,createdAt:new Date().toISOString(),checkout:{idempotencyKey:uuid(15),items:[{productId:line.productId,variantId:null,quantity:1}],cash:{paymentMethodId:uuid(9),tenderedMinor:200}},state:'PENDING',completion:null}),'legacy checkout cannot reserve workspace draft');
  await rejects(()=>w.readWebWorkspace({...actor,employeeId:uuid(20)}),'foreign employee cannot adopt draft');
  await rejects(()=>w.readWebWorkspace({...actor,storeId:uuid(20)}),'rebound store cannot adopt draft');
  const attempts=await Promise.allSettled([w.reserveWebWorkspaceCheckout(actor,draft,checkout,session,'PHP'),w.reserveWebWorkspaceCheckout(actor,draft,{...checkout,idempotencyKey:uuid(10)},session,'PHP')]);
  check(attempts.filter(r=>r.status==='fulfilled').length===1,'competing reservations freeze exactly one original key');
  let state=await w.readWebWorkspace(actor);check(state.intent.state==='PREPARED'&&state.intent.originalSessionId===session,'restore preserves prepared payload and original session');
  await rejects(()=>w.saveWebWorkspaceDraft(actor,{...draft,cart:[]},'PHP'),'pending checkout prevents draft change');
  await rejects(()=>w.acknowledgeWebWorkspaceCheckout(state),'unresolved checkout cannot be acknowledged');
  await w.markWebWorkspaceSubmitting(state);await w.markWebWorkspaceUnknown(state);state=await w.readWebWorkspace(actor);check(state.intent.state==='UNKNOWN'&&state.intent.checkout.idempotencyKey===checkout.idempotencyKey,'unknown preserves exact original payload and key');
  const base={ok:true,kind:'CHECKOUT',...actor,currentOperatorSessionId:uuid(30),originalSessionId:session,checkoutKey:checkout.idempotencyKey};
  await rejects(()=>w.settleWebWorkspaceCheckout(state,{...base,employeeId:uuid(21),status:'CANCELLED',result:null}),'crossed actor outcome rejected');
  await rejects(()=>w.settleWebWorkspaceCheckout(state,{...base,checkoutKey:uuid(21),status:'CANCELLED',result:null}),'crossed key outcome rejected');
  await w.settleWebWorkspaceCheckout(state,{...base,status:'CANCELLED',result:null});state=await w.readWebWorkspace(actor);check(state.intent.state==='CANCELLED','cancellation durably retained for acknowledgement');
  await w.acknowledgeWebWorkspaceCheckout(state);state=await w.readWebWorkspace(actor);check(state.intent===null&&state.draft.cart.length===1,'cancellation acknowledgement retains unsent draft');
  await w.saveWebWorkspaceDraft(actor,w.emptyWebWorkspaceDraft(),'PHP');await legacy.saveStationCashDraft(legacyActor,[legacyItem]);check(await w.inspectWebWorkspaceRoute(actor)==='legacy','legacy draft remains on original cash path');
  await rejects(()=>w.saveWebWorkspaceDraft(actor,draft,'PHP'),'workspace cannot overwrite legacy draft');await legacy.saveStationCashDraft(legacyActor,[]);
  await w.saveWebWorkspaceDraft(actor,draft,'PHP');state=await w.reserveWebWorkspaceCheckout(actor,draft,{...checkout,idempotencyKey:uuid(40)},session,'PHP');
  const outcome={...base,checkoutKey:uuid(40),status:'COMPLETED',result:{ok:true,message:'Sale completed',data:{saleId:uuid(41),receiptNumber:42,totalMinor:100,changeMinor:100,payments:[{paymentMethodId:uuid(9),name:'Cash',code:'CASH',type:'CASH',amountMinor:100,tenderedMinor:200,changeMinor:100,referenceNumber:null,note:null}],wasReplayed:false,inventoryWarning:null}}};
  await w.settleWebWorkspaceCheckout(state,outcome);state=await w.readWebWorkspace(actor);check(state.intent.state==='COMPLETED','verified completion durably retained');
  await rejects(()=>w.settleWebWorkspaceCheckout(state,{...outcome,status:'CANCELLED',result:null}),'conflicting terminal outcome cannot replace completion');
  await w.acknowledgeWebWorkspaceCheckout(state);check(await w.readWebWorkspace(actor)===null,'completed acknowledgement releases custody');
  return checks;
 });assert.ok(result.length>=20);for(const label of result)process.stdout.write('PASS '+label+'\n');
 await context.close();
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
