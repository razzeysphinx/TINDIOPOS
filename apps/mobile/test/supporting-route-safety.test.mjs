import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const apiNames = ['fetchPosV2Live', 'fetchPosV2AttendanceEmployees', 'cancelPosV2Ticket', 'splitPosV2Ticket', 'mergePosV2Ticket', 'movePosV2TicketLines', 'clockInPosV2Employee', 'clockOutPosV2Employee', 'receivePosV2Transfer', 'receivePosV2StockRequest'];
const mock = {
  react: `export const useState=v=>globalThis.supportingHarness.state(v),useRef=v=>globalThis.supportingHarness.ref(v),useMemo=(fn,deps)=>globalThis.supportingHarness.memo(fn,deps),useCallback=(fn,deps)=>useMemo(()=>fn,deps),useLayoutEffect=(fn,deps)=>globalThis.supportingHarness.effect(fn,deps,'layout');`,
  'expo-router': `export const useFocusEffect=fn=>globalThis.supportingHarness.effect(fn,[fn],'focus');`,
  'expo-crypto': `export const randomUUID=()=>globalThis.supportingHarness.uuid();`,
  'react/jsx-runtime': `export const jsx=(type,props,key)=>({type,props,key}); export const jsxs=jsx;`,
};
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes('/apps/mobile/')) {
      let source = mock[specifier];
      if (specifier.endsWith('/use-business-context')) source = `export const useBusinessContext=()=>globalThis.supportingHarness.business;`;
      if (specifier.endsWith('/use-terminal-device')) source = `export const useTerminalDevice=()=>globalThis.supportingHarness.terminal;`;
      if (specifier.endsWith('/tindio-api')) source = apiNames.map(name => `export const ${name}=(...args)=>globalThis.supportingHarness.api('${name}',args);`).join('\n');
      if (specifier.includes('/ui/')) source = ['TindioButton','TindioCard','TindioFeedback','TindioInput','TindioScreen','TindioStatusBadge','TindioListItem','TindioWorkspaceHeader','TindioWorkspaceSection'].map(name => `export const ${name}='${name}';`).join('\n');
      if (source) return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(source) };
      if (specifier.endsWith('/supporting-route-guard') || specifier.endsWith('/cashier-feature-gates')) return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.includes('/apps/mobile/') && /\.(tsx|ts)$/.test(url)) return { shortCircuit: true, format: 'module', source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext } }).outputText };
    return next(url, context);
  },
});
const routes = Object.fromEntries(await Promise.all(['tickets','time-clock','transfers'].map(async name => [name, (await import(`../app/(app)/${name}.tsx`)).default])));
hook.deregister();
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => {resolve=a;reject=b;}); return {promise,resolve,reject}; };
const ticket = { id:'ticket', label:'Table 1', cart:[{ticketLineId:'line',quantity:1,productName:'Coffee'}] };
const transfer = {id:'transfer',transferNumber:1,sourceStoreName:'A',destinationStoreName:'B',lines:[{id:'line',quantity:3,receivedQuantity:0,label:'Coffee',unit:'pcs'}]};
const live = {live:{openTickets:[ticket],incomingTransfers:[transfer]}};
function harness(route) {
  let index=0, slots=[], effects=[], queue=[], key;
  const h={ calls:[], handlers:{}, business:{mode:'online',data:{core:{organization:{id:'org'},employee:{id:'employee'},storeIds:['store'],permissions:['pos.access','sales.create','tickets.manage','attendance.use','inventory.transfer.receive'],features:{open_tickets:true,time_clock:true,inventory:true,transfers:true}}}}, terminal:{identity:{organizationId:'org',credential:{deviceId:'device'},binding:{storeId:'store',registerId:'register'}}},
    uuid:()=>`key-${++h.serial}`,serial:0,
    api(name,args){h.calls.push({name,args});return h.handlers[name]?.(...args)??Promise.resolve(name==='fetchPosV2AttendanceEmployees'?{ok:true,employees:[{id:'worker',name:'Worker',employeeNumber:1,pinIsSet:true,entry:null}]}:name==='fetchPosV2Live'?live:{ok:false,message:'Retry'});},
    state(initial){const n=index++;if(!(n in slots))slots[n]=typeof initial==='function'?initial():initial;return [slots[n],v=>{slots[n]=typeof v==='function'?v(slots[n]):v;}];},
    ref(value){const n=index++;if(!(n in slots))slots[n]={current:value};return slots[n];},
    memo(fn,deps){const n=index++,old=slots[n];if(!old||deps.some((v,i)=>!Object.is(v,old.deps[i])))slots[n]={deps,value:fn()};return slots[n].value;},
    effect(fn,deps,kind){const n=index++,old=effects[n];if(!old||deps.some((v,i)=>!Object.is(v,old.deps[i])))queue.push(()=>{old?.cleanup?.();effects[n]={deps,fn,kind,cleanup:fn()};});},
    render(){globalThis.supportingHarness=h;const element=routes[route]();if(element.key!==key){h.close();key=element.key;slots=[];effects=[];queue=[];}index=0;const tree=element.type(element.props);for(const fn of queue.splice(0))fn();return tree;},
    blur(){for(const effect of effects)if(effect?.kind==='focus'){effect.cleanup?.();effect.cleanup=null;}},
    focus(){for(const effect of effects)if(effect?.kind==='focus')effect.cleanup=effect.fn();},
    close(){for(const effect of effects)effect?.cleanup?.();},
  };return h;
}
function nodes(tree,predicate){if(Array.isArray(tree))return tree.flatMap(n=>nodes(n,predicate));if(!tree?.props)return [];return [...(predicate(tree)?[tree]:[]),...nodes(tree.props.children,predicate)];}
function find(tree,type,label){const node=nodes(tree,n=>n.type===type&&(n.props.children===label||n.props.title===label||n.props.label===label)).at(-1);assert.ok(node,`Missing ${type}: ${label}`);return node.props;}
const button=(h,label)=>find(h.render(),'TindioButton',label);
const input=(h,label)=>find(h.render(),'TindioInput',label);
async function ready(name){const h=harness(name);h.render();await tick();h.render();return h;}
function select(h,name){find(h.render(),'TindioListItem',name==='tickets'?'Table 1':name==='transfers'?'Transfer #1':'Worker').onPress();h.render();}
const refresh={tickets:'Refresh open tickets','time-clock':'Refresh employees',transfers:'Refresh incoming transfers'};
const action={tickets:'Cancel source ticket','time-clock':'Clock in',transfers:'Post transfer receipt'};
const mutationName={tickets:'cancelPosV2Ticket','time-clock':'clockInPosV2Employee',transfers:'receivePosV2Transfer'};
for(const route of Object.keys(routes)) {
  test(`${route}: newer refresh wins and blur discards a late result`,async()=>{const h=await ready(route);try{const first=deferred(),second=deferred();const name=route==='time-clock'?'fetchPosV2AttendanceEmployees':'fetchPosV2Live';h.handlers[name]=()=>first.promise;button(h,refresh[route]).onPress();h.handlers[name]=()=>second.promise;button(h,refresh[route]).onPress();second.resolve(route==='time-clock'?{ok:true,employees:[]}: {live:{openTickets:[],incomingTransfers:[]}});await tick();first.resolve(live);await tick();assert.equal(nodes(h.render(),n=>n.type==='TindioListItem').length,0);const third=deferred();h.handlers[name]=()=>third.promise;button(h,refresh[route]).onPress();h.blur();third.resolve(route==='time-clock'?{ok:true,employees:[{id:'late',name:'Late employee'}]}:live);await tick();const calls=h.calls.length;button(h,refresh[route]).onPress();assert.equal(h.calls.length,calls);assert.equal(nodes(h.render(),n=>n.type==='TindioListItem').length,0);}finally{h.close();}});
  test(`${route}: same-tick mutations dispatch once; scope change suppresses old success and handlers`,async()=>{const h=await ready(route);try{select(h,route);if(route==='time-clock')input(h,'6-12 digit PIN').onChangeText('123456');const pending=deferred();h.handlers[mutationName[route]]=()=>pending.promise;const press=button(h,action[route]).onPress;press();press();assert.equal(h.calls.filter(c=>c.name===mutationName[route]).length,1);const count=h.calls.length;h.business={...h.business,data:{core:{...h.business.data.core,employee:{id:'new'}}}};h.render();press();assert.equal(h.calls.filter(c=>c.name===mutationName[route]).length,1);pending.resolve({ok:true,message:'OLD RESULT'});await tick();assert.equal(nodes(h.render(),n=>n.props.description==='OLD RESULT').length,0);assert.ok(h.calls.length>=count);}finally{h.close();}});
  for(const change of ['organization','binding','permissions','feature','mode'])test(`${route}: ${change} change drops old selections and sensitive input`,async()=>{const h=await ready(route);try{select(h,route);if(route==='time-clock')input(h,'6-12 digit PIN').onChangeText('123456');if(change==='organization')h.business.data.core.organization={id:'other'};if(change==='binding')h.terminal.identity.binding={storeId:'other',registerId:'other'};if(change==='permissions')h.business.data.core.permissions=[];if(change==='feature')h.business.data.core.features={};if(change==='mode')h.business.mode='offline';const tree=h.render();assert.equal(nodes(tree,n=>n.type==='TindioListItem'&&n.props.selected).length,0);assert.equal(nodes(tree,n=>n.type==='TindioInput'&&n.props.secureTextEntry&&n.props.value).length,0);}finally{h.close();}});
}
test('attendance clears PIN on submit, failure, blur and unmount; unchanged retry reuses request ID',async()=>{const h=await ready('time-clock');try{select(h,'time-clock');input(h,'6-12 digit PIN').onChangeText('123456');h.handlers.clockInPosV2Employee=()=>Promise.reject(Error('lost response'));button(h,'Clock in').onPress();assert.equal(input(h,'6-12 digit PIN').value,'');await tick();input(h,'6-12 digit PIN').onChangeText('123456');button(h,'Clock in').onPress();await tick();const attempts=h.calls.filter(c=>c.name==='clockInPosV2Employee');assert.equal(attempts.length,2);assert.equal(attempts[0].args[1].requestId,attempts[1].args[1].requestId);input(h,'6-12 digit PIN').onChangeText('123456');h.blur();assert.equal(input(h,'6-12 digit PIN').value,'');h.focus();input(h,'6-12 digit PIN').onChangeText('123456');h.close();assert.equal(input(h,'6-12 digit PIN').value,'');}finally{h.close();}});
test('transfer unchanged retry reuses key and changed receipt gets a new key',async()=>{const h=await ready('transfers');try{select(h,'transfers');h.handlers.receivePosV2Transfer=()=>Promise.reject(Error('lost response'));button(h,'Post transfer receipt').onPress();await tick();button(h,'Post transfer receipt').onPress();await tick();input(h,'Receipt note').onChangeText('Adjusted receipt');button(h,'Post transfer receipt').onPress();await tick();const attempts=h.calls.filter(c=>c.name==='receivePosV2Transfer');assert.equal(attempts[0].args[2].operationId,attempts[1].args[2].operationId);assert.notEqual(attempts[1].args[2].operationId,attempts[2].args[2].operationId);}finally{h.close();}});
