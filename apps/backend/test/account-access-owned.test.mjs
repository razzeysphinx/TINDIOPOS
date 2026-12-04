import assert from "node:assert/strict";
import test from "node:test";
import {handleAccountAccess} from "../dist/src/account/account-access-owned.js";
import {createAccountAccessDependencies} from "../dist/src/account/account-access-runtime.js";
import {accountAccessStage,startupDestination} from "@tindio/contracts/account-access";
const id=n=>'31000000-0000-4000-8000-'+String(n).padStart(12,'0');
const access={ok:true,subject:id(1),profileId:id(1),email:'sample@auth-proof.tindio.invalid',hasMembershipHistory:false,memberships:[],invitations:[],canCreateBusiness:true};
const request=(body={action:'review'},extra={})=>new Request('https://app.test/api/account/access'+(extra.query??''),{method:extra.method??'POST',headers:{'content-type':'application/json',authorization:'Bearer header.payload.signature',...extra.headers},body:extra.method==='GET'?undefined:JSON.stringify(body)});
const deps=(patch={})=>({enabled:true,createRequestId:()=>"sample-request",verifyClaims:async()=>({data:{claims:{sub:id(1)}},error:null}),command:async()=>({data:access,error:null}),...patch});
test('enabled service and verified identity precede database access',async()=>{
 let calls=0;const command=async()=>{calls++;return{data:access,error:null}};
 assert.equal((await handleAccountAccess(request(),deps({enabled:false,command}))).status,503);
 assert.equal((await handleAccountAccess(request({}, {headers:{authorization:'broken'}}),deps({command}))).status,401);
 assert.equal((await handleAccountAccess(request(),deps({command,verifyClaims:async()=>({data:null,error:{status:401}})}))).status,401);
 assert.equal((await handleAccountAccess(request(),deps({command,verifyClaims:async()=>{throw new TypeError('network')}}))).status,503);
 assert.equal(calls,0);
});
test('commands reject client-selected identities, organizations, roles and malformed setup',async()=>{
 let calls=0;const d=deps({command:async()=>{calls++;return{data:access,error:null}}});
 for(const body of [{action:'review',subject:id(2)},{action:'accept-invitation',invitationId:id(2),role:'owner'},{action:'accept-invitation',invitationId:'broken'},{action:'create-business',business:{organizationName:'A',storeName:'B',registerName:'C',businessType:'other'}},{action:'review',organizationId:id(2)}])assert.equal((await handleAccountAccess(request(body),d)).status,400);
 assert.equal((await handleAccountAccess(request(undefined,{headers:{'x-tindio-organization-id':id(2)}}),d)).status,400);
 assert.equal((await handleAccountAccess(request(undefined,{query:'?subject=other'}),d)).status,400);assert.equal(calls,0);
});
test('output is bound to verified subject and consistent assignment state',async()=>{
 const good=await handleAccountAccess(request(),deps());assert.equal(good.status,200);assert.equal(good.headers.get('cache-control'),'private, no-store');
 for(const data of [{...access,subject:id(2)},{...access,profileId:null},{...access,hasMembershipHistory:true},{...access,extra:'token'},{...access,invitations:[{id:id(2)}]}])assert.equal((await handleAccountAccess(request(),deps({command:async()=>({data,error:null})}))).status,503);
});
test('only the explicit schema-checked command uses the original bearer',async()=>{
 let seen;const payload={action:'create-business',business:{organizationName:' Sample business ',storeName:'Main Store',registerName:'Register 1',businessType:'retail'}};
 const result=await handleAccountAccess(request(payload),deps({command:async(token,command)=>{seen={token,command};return{data:access,error:null};}}));
 assert.equal(result.status,200);assert.equal(seen.token,'header.payload.signature');assert.equal(seen.command.business.organizationName,'Sample business');assert.equal('role' in seen.command,false);
});
test('database denials are safe and unknown failures do not leak details',async()=>{
 for(const reason of ['INVITATION_UNAVAILABLE','ACCOUNT_ALREADY_ASSIGNED','BUSINESS_SETUP_UNAVAILABLE']){
 const response=await handleAccountAccess(request(),deps({command:async()=>({data:{ok:false,reason},error:null})}));assert.equal(response.status,409);assert.equal((await response.json()).reason,reason);}
 const result=await handleAccountAccess(request(),deps({command:async()=>{throw new Error('secret SQL details')}}));assert.equal(result.status,503);assert.equal((await result.text()).includes('secret'),false);
});
test('runtime reuses authenticated Data API transport without service or station credentials',async()=>{
 let seen;const runtime=createAccountAccessDependencies({enabled:true,environment:{SUPABASE_URL:'https://auth.example.test',SUPABASE_PUBLISHABLE_KEY:'publishable',NEON_DATA_API_URL:'https://data.example.test/rest/v1'},createRequestId:()=>"sample",fetchImpl:async request=>{seen=request;return Response.json(access);}});
 await runtime.command('header.payload.signature',{action:'review'});assert.equal(seen.url,'https://data.example.test/rest/v1/rpc/account_access_v1');assert.equal(seen.headers.get('authorization'),'Bearer header.payload.signature');assert.equal(seen.headers.get('apikey'),null);assert.deepEqual(JSON.parse(await seen.text()),{target_command:JSON.stringify({action:'review'})});
});
test('startup prioritizes unreadable and prepared stations, preserving offline workspace',()=>{
 const base={station:'NONE',stationSupported:true,accessMode:'signed-out',accountOnboarding:true};
 assert.equal(startupDestination(base),'SIGN_IN');assert.equal(startupDestination({...base,station:'UNAVAILABLE',accessMode:'online'}),'RECOVERY');
 assert.equal(startupDestination({...base,station:'PRESENT',accessMode:'online'}),'STATION');assert.equal(startupDestination({...base,accessMode:'online'}),'ACCOUNT');
 assert.equal(startupDestination({...base,accessMode:'offline'}),'WORKSPACE');assert.equal(startupDestination({...base,station:'PRESENT',stationSupported:false}),'SIGN_IN');
});
test('account stages do not auto-create ownership for existing or unlinked identities',()=>{
 assert.equal(accountAccessStage(access),'NO_BUSINESS');assert.equal(accountAccessStage({...access,profileId:null,canCreateBusiness:false}),'IDENTITY_REVIEW');
 assert.equal(accountAccessStage({...access,hasMembershipHistory:true,canCreateBusiness:false}),'ACCESS_PAUSED');
 assert.equal(accountAccessStage({...access,canCreateBusiness:false,invitations:[{}]}),'INVITATION_REVIEW');
});
