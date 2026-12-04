import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
const stubs={
 react:`export const useState=v=>globalThis.outageHarness.state(v),useRef=v=>globalThis.outageHarness.ref(v),useEffect=(f,d)=>globalThis.outageHarness.effect(f,d),useLayoutEffect=useEffect;`,
 '../../lib/env':`export const mobileEnvironment={stationOutageEnabled:true};`,
 '../../../modules/tindio-offline-verifier':`export function invalidateStationOutagePermit(){globalThis.outageHarness.invalidations++;}export async function readStationOutageAcceptance(){return {processNonce:globalThis.outageHarness.proofNonce};}`,
 './station-outage-preparation':`export async function prepareStationOutage(){globalThis.outageHarness.preparations++;return globalThis.outageHarness.prepare();}`,
 './station-outage-recovery':`export const recoverStationOutagePermits=()=>globalThis.outageHarness.recover();`,
 './station-outage-cashier-custody':`export function outageDraftItems(c,d){if(d.unsupported)throw Error('Unsupported');return [];}`,
 './station-connection':`export const stationConnection={report:e=>globalThis.outageHarness.reports.push(e)};`,
};
const loader=registerHooks({resolve(s,c,next){if(c.parentURL?.endsWith('/use-station-outage-cashier.ts')&&stubs[s])return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stubs[s])};return next(s,c);}});
const {useStationOutageCashier}=await import('../src/features/station/use-station-outage-cashier.ts');loader.deregister();
const delayed=()=>{let resolve;return {promise:new Promise(r=>{resolve=r;}),resolve:v=>resolve(v)};};
const context={permit:{permitId:'original',processNonce:'a'}};
function harness(){let index=0;const slots=[],effects=[],queue=[];
 const h={preparations:0,invalidations:0,reports:[],proofNonce:'a',active:true,closed:false,
  recover:async()=>({ready:true,message:''}),prepare:async()=>context,handler:null,paymentCloses:0,
  state(v){const n=index++;if(!(n in slots))slots[n]=typeof v==='function'?v():v;return [slots[n],next=>{if(!h.closed)slots[n]=typeof next==='function'?next(slots[n]):next;}];},
  ref(v){const n=index++;if(!(n in slots))slots[n]={current:v};return slots[n];},
  effect(fn,deps){const n=index++,old=effects[n];if(!old||deps.some((v,i)=>v!==old.deps[i]))queue.push(()=>{old?.cleanup?.();effects[n]={deps,cleanup:fn()};});},
  Render(){index=0;globalThis.outageHarness=h;const result=useStationOutageCashier(h.input);for(const fn of queue.splice(0))fn();return result;},
  close(){h.closed=true;for(const effect of effects)effect?.cleanup?.();},
 };
 h.input={identity:{organizationId:'org',credential:{deviceId:'device'}},grant:{sessionId:'session'},shiftId:'shift',loaded:true,canPrepare:true,isActive:()=>h.active,canTakeover:()=>true,draft:()=>({}),onPaymentClose:()=>{h.paymentCloses++;},register:fn=>{h.handler=fn;}};
 return h;
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('prepared original process moves through checking before offline cash and closes the online tender',async()=>{
 const h=harness();try{h.Render();await tick();let result=h.Render();assert.equal(result.context,context);assert.equal(h.handler(),true);assert.equal(h.Render().checking,true);await tick();result=h.Render();assert.equal(result.mode,'OFFLINE');assert.equal(h.paymentCloses,1);assert.equal(h.preparations,1);}finally{h.close();}
});
test('a wrong process proof cannot activate cash and requests a station lock',async()=>{
 const h=harness();try{h.Render();await tick();h.Render();h.proofNonce='other';assert.equal(h.handler(),true);await tick();assert.notEqual(h.Render().mode,'OFFLINE');assert.equal(h.reports[0].kind,'ACCESS_CHANGED');}finally{h.close();}
});
test('uncertain online work and unsupported cart never claim an outage fallback',async()=>{
 const h=harness();try{h.Render();await tick();h.Render();h.input={...h.input,canTakeover:()=>false};h.Render();assert.equal(h.handler(),false);h.input={...h.input,canTakeover:()=>true,draft:()=>({unsupported:true})};h.Render();assert.equal(h.handler(),false);assert.equal(h.paymentCloses,0);}finally{h.close();}
});
test('route blur while recovery waits prevents a later background preparation',async()=>{
 const h=harness(),pending=delayed();h.recover=()=>pending.promise;
 try{h.Render();h.active=false;h.input={...h.input,canPrepare:false};h.Render();pending.resolve({ready:true,message:''});await tick();assert.equal(h.preparations,0);assert.equal(h.handler(),false);assert.equal(h.Render().context,null);}finally{h.close();}
});
test('old preparation finishing after navigation cannot publish authority or take over a new view',async()=>{
 const h=harness(),pending=delayed();h.prepare=()=>pending.promise;
 try{h.Render();await tick();assert.equal(h.preparations,1);h.active=false;h.input={...h.input,canPrepare:false};h.Render();pending.resolve(context);await tick();assert.equal(h.Render().context,null);assert.equal(h.handler(),false);assert.ok(h.invalidations>0);}finally{h.close();}
});
