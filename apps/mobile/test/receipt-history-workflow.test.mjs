import assert from 'node:assert/strict';import test from 'node:test';import {registerHooks} from 'node:module';import {readFileSync} from 'node:fs';import {fileURLToPath} from 'node:url';import ts from 'typescript';
const ui=name=>`export const ${name}=p=>({type:'${name}',props:p});`;
const hook=registerHooks({resolve(specifier,ctx,next){if(ctx.parentURL?.endsWith('/receipts.tsx')||ctx.parentURL?.endsWith('/receipt/%5BreceiptId%5D.tsx')){
 let source;
 if(specifier==='react')source=`export const useState=v=>globalThis.receiptHarness.state(v),useRef=v=>globalThis.receiptHarness.ref(v),useEffect=(fn,deps)=>globalThis.receiptHarness.effect(fn,deps),useLayoutEffect=useEffect,useCallback=(fn,deps)=>globalThis.receiptHarness.memo(()=>fn,deps),useMemo=(fn,deps)=>globalThis.receiptHarness.memo(fn,deps);`;
 else if(specifier==='react/jsx-runtime')source=`export const jsx=(type,props)=>typeof type==='function'?type(props):({type,props});export const jsxs=jsx;export const Fragment='Fragment';`;
 else if(specifier==='expo-router')source=`export const router={push:(v)=>globalThis.receiptHarness.calls.push(['navigate',v]),back:()=>{},replace:()=>{},canGoBack:()=>true};export const useFocusEffect=fn=>globalThis.receiptHarness.effect(fn,[fn],true);export const useLocalSearchParams=()=>({receiptId:'receipt-30'});`;
 else if(specifier==='expo-crypto')source=`export const randomUUID=()=> 'original-key';`;
 else if(specifier==='react-native')source=`export const Text='Text',View='View';`;
 else if(specifier.endsWith('/use-business-context'))source=`export const useBusinessContext=()=>globalThis.receiptHarness.context;`;
 else if(specifier.endsWith('/receipt-cache'))source=`export const saveReceiptSummaries=(...a)=>globalThis.receiptHarness.services.save(...a),searchCachedReceiptSummaries=(...a)=>globalThis.receiptHarness.services.cached(...a);`;
 else if(specifier.endsWith('/local-receipts'))source=`export const searchLocalReceipts=(...a)=>globalThis.receiptHarness.services.local(...a);`;
 else if(specifier.endsWith('/tindio-api'))source=['fetchPosV2Receipts','fetchPosV2ReceiptDetail','fetchPosV2Reference','deliverPosV2Receipt','refundPosV2Receipt'].map(n=>`export const ${n}=(...a)=>globalThis.receiptHarness.services.${n}(...a);`).join('\n');
 else if(specifier.endsWith('/cashier-format'))source=`export const formatMoney=(n,c)=>c+' '+n;`;
 else if(specifier.endsWith('/financial-action-recovery'))source='export const useFinancialAction=()=>async()=>{};';
 else if(specifier.endsWith('/use-terminal-device'))source='export const useTerminalDevice=()=>({identity:null,loading:false});';
 else if(specifier.endsWith('/cashier-receipt-summary'))source=ui('CashierReceiptSummary');
 else if(specifier.endsWith('/tindio-workspace'))source=['TindioListItem','TindioWorkspaceHeader','TindioWorkspaceSection'].map(ui).join('\n');
 else{const name={'tindio-button':'TindioButton','tindio-card':'TindioCard','tindio-feedback':'TindioFeedback','tindio-input':'TindioInput','tindio-screen':'TindioScreen'}[specifier.split('/').at(-1)];if(name)source=ui(name);}
 if(source)return{shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(source)};
 }return next(specifier,ctx);},load(url,ctx,next){if(url.endsWith('/receipts.tsx')||url.endsWith('/receipt/%5BreceiptId%5D.tsx'))return{shortCircuit:true,format:'module',source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext}}).outputText};return next(url,ctx);}});
const {default:History}=await import('../app/(app)/receipts.tsx');const {default:Detail}=await import('../app/(app)/receipt/[receiptId].tsx');hook.deregister();
const flush=()=>new Promise(resolve=>setImmediate(resolve));const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return{promise,resolve};};
const row=n=>({receipt_id:'receipt-'+n,sale_id:'sale-'+n,receipt_number:n,store_id:'store',register_id:'register',store_name:'Store',cashier_name:'Cashier',issued_at:'2026-12-01T00:00:00Z',total_minor:100,currency_code:'PHP',refund_count:0,payment_methods:[]});
const detail={receipt:{id:'receipt-30',number:30,issuedAt:'now',layout:null},customerEmail:null,sale:{id:'sale-30',storeId:'store',registerId:'register',currencyCode:'PHP',organizationName:'Business',storeName:'Store',registerName:'Register',cashierName:'Cashier',subtotalMinor:100,discountMinor:0,taxMinor:0,totalMinor:100},items:[],payments:[],refunds:[]};
function harness(component=History){let index=0;const slots=[],effects=[],memos=[],pending=[];const h={component,calls:[],context:{mode:'online',data:{core:{organization:{id:'org'},employee:{id:'employee'},permissions:['receipts.view'],storeIds:['store']}}},services:{fetchPosV2Receipts:async()=>({receipts:[row(30),row(20)],hasMore:true}),fetchPosV2ReceiptDetail:async()=>detail,fetchPosV2Reference:async()=>({reference:{paymentMethods:[]}}),save:async()=>{},local:async()=>[],cached:async()=>[]},state(v){const n=index++;if(!(n in slots))slots[n]=typeof v==='function'?v():v;return[slots[n],value=>{slots[n]=typeof value==='function'?value(slots[n]):value;}];},ref(v){const n=index++;if(!(n in slots))slots[n]={current:v};return slots[n];},memo(fn,deps){const n=index++;if(!memos[n]||deps.some((v,i)=>v!==memos[n].deps[i]))memos[n]={deps,value:fn()};return memos[n].value;},effect(fn,deps,focus=false){const n=index++,old=effects[n];if(!old||deps.some((v,i)=>v!==old.deps[i]))pending.push(()=>{old?.cleanup?.();effects[n]={deps,fn,focus,cleanup:fn()};});},render(){globalThis.receiptHarness=h;index=0;const tree=h.component();for(const fn of pending.splice(0))fn();return tree;},blur(){for(const e of effects)if(e?.focus)e.cleanup?.();},focus(){for(const e of effects)if(e?.focus)e.cleanup=e.fn();},close(){for(const e of effects)e?.cleanup?.();delete globalThis.receiptHarness;}};return h;}
function nodes(tree,fn){if(Array.isArray(tree))return tree.flatMap(n=>nodes(n,fn));if(!tree?.props)return[];return[...(fn(tree)?[tree]:[]),...nodes(tree.props.children,fn)];}
const button=(tree,label)=>{const result=nodes(tree,n=>n.type==='TindioButton'&&n.props.children===label)[0];assert.ok(result,'Missing '+label);return result.props;};
test('online history starts with official receipts rather than scrolling past device sections',async()=>{const h=harness();try{h.render();await flush();const tree=h.render();assert.equal(nodes(tree,n=>n.type==='TindioListItem').length,2);assert.equal(nodes(tree,n=>n.props.title==='Saved device records').length,0);}finally{h.close();}});
test('older and newer history use the existing original before cursor',async()=>{const h=harness();const seen=[];h.services.fetchPosV2Receipts=async(org,input)=>{seen.push(input.before);return{receipts:[row(input.before?10:30),row(input.before?5:20)],hasMore:true};};try{h.render();await flush();button(h.render(),'Older receipts').onPress();await flush();button(h.render(),'Newer receipts').onPress();await flush();assert.deepEqual(seen,[undefined,20,undefined]);}finally{h.close();}});
test('offline history uses authorized device/cache readers without a server request',async()=>{const h=harness();h.context.mode='offline';let server=0,cached=0;h.services.fetchPosV2Receipts=async()=>{server++;throw Error('offline');};h.services.cached=async(org,stores)=>{cached++;assert.equal(org,'org');assert.deepEqual(stores,['store']);return[row(30)];};try{h.render();await flush();const tree=h.render();assert.equal(server,0);assert.equal(cached,1);assert.equal(button(tree,'Official receipts').disabled,true);assert.equal(nodes(tree,n=>n.type==='TindioListItem')[0].props.disabled,true);}finally{h.close();}});
test('stale requests cannot replace a newer receipt search',async()=>{const h=harness(),first=deferred();let call=0;h.services.fetchPosV2Receipts=async()=>++call===1?first.promise:{receipts:[row(7)],hasMore:false};try{h.render();button(h.render(),'Refresh history').onPress();await flush();first.resolve({receipts:[row(99)],hasMore:false});await flush();const items=nodes(h.render(),n=>n.type==='TindioListItem');assert.equal(items[0].props.title,'Receipt #7');}finally{h.close();}});
test('permission loss immediately hides loaded receipts and starts no new read',async()=>{const h=harness();try{h.render();await flush();h.context={...h.context,data:{core:{...h.context.data.core,permissions:[]}}};const tree=h.render();assert.equal(nodes(tree,n=>n.type==='TindioListItem').length,0);assert.equal(nodes(tree,n=>n.props.title==='Receipt access unavailable').length,1);}finally{h.close();}});
test('cache write failure preserves authorized official history',async()=>{const h=harness();h.services.save=async()=>{throw Error('Storage unavailable');};try{h.render();await flush();const tree=h.render();assert.equal(nodes(tree,n=>n.type==='TindioListItem').length,2);assert.ok(nodes(tree,n=>n.type==='TindioFeedback'&&n.props.title==='Receipt update').length);}finally{h.close();}});
test('read-only receipt detail does not depend on loading refund payment methods',async()=>{const h=harness(Detail);let referenceCalls=0;h.services.fetchPosV2Reference=async()=>{referenceCalls++;throw Error('No reference permission');};try{h.render();await flush();const tree=h.render();assert.equal(referenceCalls,0);assert.equal(nodes(tree,n=>n.type==='CashierReceiptSummary').length,1);assert.equal(nodes(tree,n=>n.type==='TindioInput').length,0);}finally{h.close();}});
test('refund and email forms are requested explicitly, with receipt read available if reference loading fails',async()=>{const h=harness(Detail);h.context.data.core.permissions=['receipts.view','sales.refund','receipts.reprint'];h.services.fetchPosV2Reference=async()=>{throw Error('Reference unavailable');};try{h.render();await flush();let tree=h.render();assert.equal(nodes(tree,n=>n.type==='CashierReceiptSummary').length,1);assert.equal(nodes(tree,n=>n.type==='TindioInput').length,0);button(tree,'Refund items').onPress();tree=h.render();assert.ok(nodes(tree,n=>n.type==='TindioInput'&&n.props.label==='Refund reason').length);button(tree,'Receipt').onPress();assert.equal(nodes(h.render(),n=>n.type==='TindioInput').length,0);}finally{h.close();}});

// Device records must stay reachable independently of official history availability.
for (const pending of [false,true]) test('saved device records remain accessible when official history '+(pending?'hangs':'fails'),async()=>{
 const h=harness(),response=deferred();
 h.services.fetchPosV2Receipts=()=>pending?response.promise:Promise.reject(Error('Server unavailable'));
 h.services.local=async(org,stores)=>{assert.equal(org,'org');assert.deepEqual(stores,['store']);return[{eventId:'saved-event',localReference:'local-1',officialReceiptNumber:null,snapshot:{version:2,storeName:'Store',totalMinor:100,currencyCode:'PHP'}}];};
 try{
  h.render();await flush();button(h.render(),'On this device').onPress();h.render();await flush();
  assert.equal(nodes(h.render(),n=>n.type==='TindioListItem'&&n.props.title==='Provisional local-1').length,1);
  if(pending){response.resolve({receipts:[row(99)],hasMore:false});await flush();assert.equal(nodes(h.render(),n=>n.type==='TindioListItem'&&n.props.title==='Provisional local-1').length,1);}
 }finally{h.close();}
});

test('receipt refocus reloads saved records and blur invalidates an outstanding read',async()=>{
 const h=harness(),late=deferred();h.context.mode='offline';let call=0;
 const record=reference=>({eventId:reference,localReference:reference,officialReceiptNumber:null,snapshot:{version:2,storeName:'Store',totalMinor:100,currencyCode:'PHP'}});
 h.services.local=async()=>++call===1?late.promise:[record('after-return')];
 try{
  h.render();h.blur();late.resolve([record('stale-before-return')]);await flush();
  assert.equal(nodes(h.render(),n=>n.type==='TindioListItem').length,0);
  h.focus();await flush();
  assert.equal(call,2);
  assert.equal(nodes(h.render(),n=>n.type==='TindioListItem')[0].props.title,'Provisional after-return');
 }finally{h.close();}
});
