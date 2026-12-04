import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {generateKeyPair,exportPKCS8,exportSPKI} from 'jose';
import {issueOperatorGrant} from '../dist/src/pos/station-grant.js';
import {handleOwnedStationOutageIssue} from '../dist/src/pos/station-outage-owned.js';
import {verifyStationOutagePermit} from '../dist/src/pos/station-outage-permit.js';
import {createStationDiscoveryDependencies} from '../dist/src/pos/station-discovery-runtime.js';

const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,now=1_800_000_000,nowMs=now*1000,key='ab'.repeat(32);
const ids={organization:uuid(1),device:uuid(2),store:uuid(3),register:uuid(4),employee:uuid(5),session:uuid(6),policy:uuid(7),shift:uuid(8),permit:uuid(9),product:uuid(10),cash:uuid(11)};
const keys=await generateKeyPair('EdDSA',{extractable:true}),privateKey=await exportPKCS8(keys.privateKey),publicKey=await exportSPKI(keys.publicKey);
const grantState={organizationId:ids.organization,deviceId:ids.device,storeId:ids.store,registerId:ids.register,employeeId:ids.employee,sessionId:ids.session,policyId:ids.policy,kind:'INDIVIDUAL_OPERATOR',policyVersion:2,permissionVersion:3,expiresAtMs:nowMs+600000,onlineOnly:true};
const state={ok:true,station:{organizationId:ids.organization,deviceId:ids.device,storeId:ids.store,registerId:ids.register,active:true},session:{sessionId:ids.session,organizationId:ids.organization,deviceId:ids.device,storeId:ids.store,registerId:ids.register,kind:'INDIVIDUAL_OPERATOR',employeeId:ids.employee,policyId:ids.policy,policyVersion:2,permissionVersion:3,expiresAt:new Date(nowMs+600000).toISOString(),lastSeenAt:new Date(nowMs).toISOString(),lockedAt:null,revokedAt:null,verificationMethod:'ONLINE_PIN',employeeActive:true,employeeAssignedToStore:true,permissions:['pos.access','sales.create','payments.accept'],displayName:'Fixture'},policy:{id:ids.policy,organizationId:ids.organization,storeId:ids.store,mode:'INDIVIDUAL_OPERATOR_PIN',version:2,permissionVersion:3,autoLockSeconds:300}};
const workspace={version:1,organizationId:ids.organization,deviceId:ids.device,storeId:ids.store,registerId:ids.register,employeeId:ids.employee,operatorSessionId:ids.session,policyId:ids.policy,policyVersion:2,permissionVersion:3,organizationName:'Fixture',storeName:'Store',registerName:'Register',currencyCode:'PHP',shiftId:ids.shift,preparedAt:new Date(nowMs).toISOString(),inventoryPolicy:'UNTRACKED_ITEMS_ONLY',items:[{productId:ids.product,variantId:null,name:'Bread',sku:null,unit:'piece',priceMinor:125,categoryId:null,barcode:null,favoritePosition:null}],categories:[],cashPaymentMethods:[{id:ids.cash,name:'Cash'}],unsupportedCount:0};
const workspaceJson=JSON.stringify(workspace),hash=value=>createHash('sha256').update(value).digest('hex');
const claims={version:1,mode:'ACTIVE_PROCESS_CASH_OUTAGE',permitId:ids.permit,organizationId:ids.organization,deviceId:ids.device,storeId:ids.store,registerId:ids.register,employeeId:ids.employee,operatorSessionId:ids.session,operatorKind:'INDIVIDUAL_OPERATOR',policyId:ids.policy,policyVersion:2,permissionVersion:3,permissionCodes:state.session.permissions,shiftId:ids.shift,processNonce:'a'.repeat(64),workspaceSha256:hash(workspaceJson),currencyCode:'PHP',inventoryPolicy:'UNTRACKED_ITEMS_ONLY',paymentKind:'CASH',issuedAtSec:now,expiresAtSec:now+300,operatorGrantExpiresAtSec:now+600,maxSales:10,maxSaleMinor:10000,maxTotalMinor:50000};
const request=(token,extra={},method='POST')=>new Request('https://fixture.test/api/pos/v2/station/outage-permit',{method,headers:{'content-type':'application/json'},...(method==='POST'?{body:JSON.stringify({protocolVersion:1,organizationId:ids.organization,device:{deviceId:ids.device,secret:'cd'.repeat(32),appVersion:'fixture'},grant:token,processNonce:claims.processNonce,...extra})}:{})});
async function call(options={}){
 const calls=[],token=options.token??await issueOperatorGrant(grantState,key,nowMs);
 const dependencies={enabled:true,signingKeyHex:key,outagePrivateKeyPem:privateKey,outageKeyId:'outage-test',createPermitId:()=>uuid(99),createRequestId:()=> 'fixture-request',nowMs:()=>nowMs,rpc:async(name,args)=>{calls.push({name,args});return name==='validate_pos_operator_session_v1'?(options.state??state):(options.result??{ok:true,permit:claims,workspaceJson});},...options.dependencies};
 return{response:await handleOwnedStationOutageIssue(request(token,options.extra,options.method),dependencies),calls};
}

test('issuance signs only the committed canonical claims and exact workspace bytes',async()=>{
 const {response,calls}=await call();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');
 const body=await response.json();assert.equal(body.permitId,ids.permit);assert.equal(body.workspaceJson,workspaceJson);
 assert.deepEqual(calls.map(c=>c.name),['validate_pos_operator_session_v1','issue_pos_station_outage_permit_v1']);
 assert.equal(calls[1].args.target_permit_id,uuid(99));assert.equal(calls[1].args.target_grant_expires_at,new Date(grantState.expiresAtMs).toISOString());assert.equal('maxSales' in calls[1].args,false);
 const expected=Object.fromEntries(['organizationId','deviceId','storeId','registerId','employeeId','operatorSessionId','policyId','policyVersion','permissionVersion','shiftId','processNonce','workspaceSha256','currencyCode'].map(field=>[field,claims[field]]));
 assert.deepEqual(await verifyStationOutagePermit(body.permit,publicKey,'outage-test',expected,now),claims);
});
test('default-off and missing signing configuration cannot even validate a session',async()=>{
 for(const dependencies of [{enabled:false},{outagePrivateKeyPem:undefined},{outageKeyId:undefined},{outageKeyId:' bad '}]){const{response,calls}=await call({dependencies});assert.equal(response.status,503);assert.equal(calls.length,0);}
});
test('malformed requests, client-selected budgets and account tokens cannot reach issuance',async()=>{
 for(const extra of [{processNonce:'bad'},{maxSales:100},{employeeId:ids.employee}]){const{response,calls}=await call({extra});assert.equal(response.status,400);assert.equal(calls.length,0);}
 const denied=await call({token:'account-token-not-a-station-grant'});assert.equal(denied.response.status,403);assert.equal(denied.calls.length,0);
 assert.equal((await call({method:'GET'})).response.status,405);
});
test('lost permission and revoked session do not reach issuance',async()=>{
 for(const patch of [{permissions:['pos.access']},{lockedAt:new Date(nowMs).toISOString()},{revokedAt:new Date(nowMs).toISOString()}]){const{response,calls}=await call({state:{...state,session:{...state.session,...patch}}});assert.equal(response.status,403);assert.deepEqual(calls.map(c=>c.name),['validate_pos_operator_session_v1']);}
});
test('database refusal preserves unresolved allowance and hides internal errors',async()=>{
 for(const reason of ['OUTAGE_NOT_CONFIGURED','OUTAGE_UNRESOLVED','OUTAGE_EXPIRED']){const{response}=await call({result:{ok:false,reason}});assert.equal(response.status,409);assert.equal((await response.json()).reason,reason);}
 const {response}=await call({result:{ok:false,reason:'private database detail'}});assert.equal(response.status,503);assert.equal((await response.json()).reason,'SERVICE_UNAVAILABLE');
});
test('scope, process, grant lifetime and permission expansion in database output are refused',async()=>{
 for(const patch of [{employeeId:uuid(80)},{policyVersion:99},{processNonce:'c'.repeat(64)},{operatorGrantExpiresAtSec:now+599},{expiresAtSec:now+601,operatorGrantExpiresAtSec:now+601},{permissionCodes:[...claims.permissionCodes,'employees.manage']},{issuedAtSec:now+31}]){const{response}=await call({result:{ok:true,permit:{...claims,...patch},workspaceJson}});assert.equal(response.status,503,JSON.stringify(patch));}
});
test('altered workspace or workspace authority mismatch is never signed',async()=>{
 const changed=JSON.stringify({...workspace,shiftId:uuid(80)});
 assert.equal((await call({result:{ok:true,permit:claims,workspaceJson:changed}})).response.status,503);
 assert.equal((await call({result:{ok:true,permit:{...claims,workspaceSha256:hash(changed)},workspaceJson:changed}})).response.status,503);
 for(const patch of [{isVariablePrice:true},{allowFractionalQuantity:true},{priceMinor:0}]){const modified=JSON.stringify({...workspace,items:[{...workspace.items[0],...patch}]});assert.equal((await call({result:{ok:true,permit:{...claims,workspaceSha256:hash(modified)},workspaceJson:modified}})).response.status,503);}
});
test('retry returns the existing permit identity rather than the newly proposed ID',async()=>{
 const first=await(await call()).response.json(),second=await(await call({dependencies:{createPermitId:()=>uuid(88)}})).response.json();assert.equal(first.permitId,second.permitId);assert.equal(first.permit,second.permit);assert.equal(first.workspaceJson,second.workspaceJson);
});
test('RPC uses the dedicated station connection with eight bound parameters',async()=>{
 let seen;const d=createStationDiscoveryDependencies({connectionString:'postgresql://tindio_station_api:fixture@ep-fixture.neon.tech/test?sslmode=require',createRequestId:()=> 'fixture',pool:{query:async(sql,params)=>{seen={sql,params};return{rows:[{result:{ok:true}}]};}}});
 await d.rpc('issue_pos_station_outage_permit_v1',{target_organization_id:ids.organization,target_device_id:ids.device,target_secret:'fixture-secret',target_app_version:'fixture',target_session_id:ids.session,target_process_nonce:claims.processNonce,target_permit_id:ids.permit,target_grant_expires_at:new Date(grantState.expiresAtMs).toISOString()});
 assert.equal(seen.params.length,8);assert.equal(seen.params[5],claims.processNonce);assert.equal(seen.params[6],ids.permit);assert.match(seen.sql,/\$8::timestamptz/);assert.equal(seen.sql.includes('fixture-secret'),false);
});
