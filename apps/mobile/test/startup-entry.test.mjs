import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
const hook=registerHooks({resolve(specifier,context,next){
 if(context.parentURL?.endsWith('/device-store.ts')){
  const stub=specifier==='expo-crypto'?'export const randomUUID=()=>{throw Error("Not a startup action")};export const getRandomBytesAsync=()=>{throw Error("Not a startup action")};':
   specifier==='expo-constants'?'export default {expoConfig:{version:"sample"}};':
   specifier==='../../lib/secure-storage'?'export const secureStorage={getItem:key=>globalThis.startupStore.getItem(key),setItem:(key,value)=>globalThis.startupStore.setItem(key,value)};':
   specifier==='../../db/database'?'export async function getTindioDatabase(){return globalThis.startupDatabase;}':null;
  if(stub)return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stub)};
 }
 return next(specifier,context);
}});
const {inspectActiveMobileDeviceIdentity}=await import('../src/features/device/device-store.ts');hook.deregister();
const org='32000000-0000-4000-8000-000000000001',device='32000000-0000-4000-8000-000000000002';
const identity={organizationId:org,credential:{deviceId:device,secret:'c'.repeat(64),appVersion:'sample-1'},binding:null,createdAt:'2026-11-29T00:00:00Z',lastVerifiedAt:null};
const pointer='tindio.pos.active-station.organization',credentialKey='tindio.pos.device.'+org;
function attach(entries=[],held=0,legacy=[]){
 const map=new Map(entries);globalThis.startupStore={async getItem(key){return map.get(key)??null;},async setItem(key,value){map.set(key,value);}};
 globalThis.startupDatabase={async getFirstAsync(){return {count:held};},async getAllAsync(){return legacy;}};
 return map;
}
test('first launch has no enrollment and creates no credential',async()=>{
 const map=attach();assert.equal((await inspectActiveMobileDeviceIdentity()).kind,'NONE');assert.equal(map.size,0);
});
test('secure-storage failure does not turn into fresh setup',async()=>{
 attach();globalThis.startupStore.getItem=async()=>{throw new Error('Storage unavailable')};
 assert.equal((await inspectActiveMobileDeviceIdentity()).kind,'UNAVAILABLE');
});
test('corrupt or missing pointed credentials are retained for recovery',async()=>{
 for(const value of ['bad-json',JSON.stringify({...identity,credential:{deviceId:device,secret:'wrong',appVersion:'sample'}}),null]){
 const entries=[[pointer,org],...(value?[[credentialKey,value]]:[])];const map=attach(entries);
 assert.equal((await inspectActiveMobileDeviceIdentity()).kind,'UNAVAILABLE');assert.equal(map.get(credentialKey),value??undefined);
 }
});
test('valid enrolled identity goes to station without replacing its credential',async()=>{
 const raw=JSON.stringify(identity),map=attach([[pointer,org],[credentialKey,raw]]);
 const result=await inspectActiveMobileDeviceIdentity();assert.equal(result.kind,'PRESENT');assert.deepEqual(result.identity,identity);assert.equal(map.get(credentialKey),raw);
});
test('unacknowledged station custody without a pointer blocks fresh setup',async()=>{
 const map=attach([],1);assert.equal((await inspectActiveMobileDeviceIdentity()).kind,'UNAVAILABLE');assert.equal(map.size,0);
});
test('legacy cached station is located without minting another credential',async()=>{
 const raw=JSON.stringify(identity),map=attach([[credentialKey,raw]],0,[{organization_id:org}]);
 assert.equal((await inspectActiveMobileDeviceIdentity()).kind,'PRESENT');assert.equal(map.get(pointer),org);assert.equal(map.get(credentialKey),raw);
});
