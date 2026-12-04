import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source=ts.transpileModule(readFileSync(new URL('../src/features/preview/upx-preview.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
function load(applicationId,enabled,existing=null,url='http://127.0.0.1:3106'){
 const exports={},activated=[];
 const modules={
  'expo-application':{applicationId},
  '../../lib/env':{mobileEnvironment:{tindioApiUrl:url}},
  '../device/device-store':{loadActiveMobileDeviceIdentity:async()=>existing,activateMobileDeviceIdentity:async value=>activated.push(value)},
  './upx-preview-fixture':{UPX_PREVIEW_FIXTURE:{organizationId:'sample',deviceId:'device',secret:'sample-only',storeId:'store',registerId:'register',registerName:'Sample Register'}},
 };
 new Function('exports','require','process',source)(exports,name=>{assert.ok(name in modules);return modules[name];},{env:{EXPO_PUBLIC_TINDIO_UPX_PREVIEW:enabled}});
 return {exports,activated};
}
test('sample seeding requires the explicit flag and one of the two local QA packages',async()=>{
 for(const id of ['com.tindio.pos.upxpreview','com.tindio.pos.workspaceproof']){
  const enabled=load(id,'true');assert.equal(enabled.exports.isUpxPreview,true);await enabled.exports.prepareUpxPreviewStation();assert.equal(enabled.activated.length,1);
  const disabled=load(id,'false');await disabled.exports.prepareUpxPreviewStation();assert.equal(disabled.activated.length,0);
 }
 for(const id of ['com.tindio.pos','com.tindio.pos.workspaceproof.other',null]){
  const result=load(id,'true');assert.equal(result.exports.isUpxPreview,false);await result.exports.prepareUpxPreviewStation();assert.equal(result.activated.length,0);
 }
});
test('QA seeding preserves existing custody and refuses a nonlocal service',async()=>{
 const retained=load('com.tindio.pos.workspaceproof','true',{organizationId:'original'});await retained.exports.prepareUpxPreviewStation();assert.equal(retained.activated.length,0);
 const remote=load('com.tindio.pos.workspaceproof','true',null,'https://example.invalid');await assert.rejects(remote.exports.prepareUpxPreviewStation(),/local preview service/);assert.equal(remote.activated.length,0);
});
