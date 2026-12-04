import assert from 'node:assert/strict';
import test from 'node:test';
import {CompactSign,exportPKCS8,exportSPKI,generateKeyPair} from 'jose';
import {stationOutagePermitSchema,STATION_OUTAGE_PERMIT_TYPE} from '@tindio/contracts/station-outage';
import {signStationOutagePermit,verifyStationOutagePermit} from '../dist/src/pos/station-outage-permit.js';

const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const now=1_800_000_000,keyId='isolated-outage-test';
const keys=await generateKeyPair('EdDSA',{extractable:true});
const privateKey=await exportPKCS8(keys.privateKey),publicKey=await exportSPKI(keys.publicKey);
const permit={version:1,mode:'ACTIVE_PROCESS_CASH_OUTAGE',permitId:uuid(1),organizationId:uuid(2),deviceId:uuid(3),storeId:uuid(4),registerId:uuid(5),employeeId:uuid(6),operatorSessionId:uuid(7),operatorKind:'INDIVIDUAL_OPERATOR',policyId:uuid(8),policyVersion:2,permissionVersion:3,permissionCodes:['pos.access','sales.create','payments.accept'],shiftId:uuid(9),processNonce:'a'.repeat(64),workspaceSha256:'b'.repeat(64),currencyCode:'PHP',inventoryPolicy:'UNTRACKED_ITEMS_ONLY',paymentKind:'CASH',issuedAtSec:now,expiresAtSec:now+300,operatorGrantExpiresAtSec:now+600,maxSales:10,maxSaleMinor:10000,maxTotalMinor:50000};
const bindingKeys=['organizationId','deviceId','storeId','registerId','employeeId','operatorSessionId','policyId','policyVersion','permissionVersion','shiftId','processNonce','workspaceSha256','currencyCode'];
const binding=Object.fromEntries(bindingKeys.map(key=>[key,permit[key]]));
const signed=await signStationOutagePermit(permit,privateKey,keyId);
const rawSign=(value,header={})=>new CompactSign(new TextEncoder().encode(JSON.stringify(value))).setProtectedHeader({alg:'EdDSA',typ:STATION_OUTAGE_PERMIT_TYPE,kid:keyId,...header}).sign(keys.privateKey);

test('short-outage permit verifies exact bounded named-station scope',async()=>{
 assert.deepEqual(await verifyStationOutagePermit(signed,publicKey,keyId,binding,now),permit);
 assert.deepEqual(await verifyStationOutagePermit(signed,publicKey,keyId,binding,now+299),permit);
});
test('permit expiry is bounded by both original grant and fifteen-minute ceiling',()=>{
 for(const patch of [{expiresAtSec:now},{expiresAtSec:now+601},{operatorGrantExpiresAtSec:now+299},{expiresAtSec:now+901,operatorGrantExpiresAtSec:now+1000}])assert.equal(stationOutagePermitSchema.safeParse({...permit,...patch}).success,false);
 assert.equal(stationOutagePermitSchema.safeParse({...permit,expiresAtSec:now+900,operatorGrantExpiresAtSec:now+900}).success,true);
});
test('missing quotas, unsafe money and elevated payment/actor capabilities are rejected',()=>{
 const withoutBudget={...permit};delete withoutBudget.maxTotalMinor;assert.equal(stationOutagePermitSchema.safeParse(withoutBudget).success,false);
 for(const patch of [{maxSales:0},{maxSales:1.5},{maxSales:10001},{maxSaleMinor:50001},{maxTotalMinor:Infinity},{maxTotalMinor:Number.MAX_SAFE_INTEGER},{paymentKind:'ELECTRONIC'},{inventoryPolicy:'TRACKED_ITEMS'},{operatorKind:'SHARED_LOCATION_OPERATOR'},{mode:'OFFLINE_POST_REBOOT_TRUSTED_TIME_V1'},{version:2},{offlinePin:'1234'},{permissionCodes:['pos.access','sales.create']}])assert.equal(stationOutagePermitSchema.safeParse({...permit,...patch}).success,false,JSON.stringify(patch));
});
test('every actor, session, process, workspace, shift and currency binding is exact',async()=>{
 for(const field of bindingKeys){const altered={...binding,[field]:typeof binding[field]==='number'?99:field==='currencyCode'?'USD':field.endsWith('Sha256')||field==='processNonce'?'c'.repeat(64):uuid(99)};assert.equal(await verifyStationOutagePermit(signed,publicKey,keyId,altered,now),null,field);}
});
test('expired, future and invalid clock samples cannot authorize a sale',async()=>{
 for(const at of [now-1,now+300,now+900,NaN,Infinity,-1,now+.5])assert.equal(await verifyStationOutagePermit(signed,publicKey,keyId,binding,at),null);
});
test('wrong public key and altered signed payload are refused',async()=>{
 const other=await generateKeyPair('EdDSA',{extractable:true});
 assert.equal(await verifyStationOutagePermit(signed,await exportSPKI(other.publicKey),keyId,binding,now),null);
 const parts=signed.split('.');parts[1]=Buffer.from(JSON.stringify({...permit,maxTotalMinor:999999})).toString('base64url');
 assert.equal(await verifyStationOutagePermit(parts.join('.'),publicKey,keyId,binding,now),null);
});
test('old offline-manifest and online JWT signature types cannot be reused',async()=>{
 for(const typ of ['tindio-pos-offline-manifest+jws','JWT',''])assert.equal(await verifyStationOutagePermit(await rawSign(permit,{typ}),publicKey,keyId,binding,now),null);
 assert.equal(await verifyStationOutagePermit(await rawSign(permit,{kid:'other-key'}),publicKey,keyId,binding,now),null);
});
test('valid signature alone cannot authorize invalid claims',async()=>{
 for(const patch of [{maxSales:0},{expiresAtSec:now+1000},{permissionCodes:[]},{version:2}])assert.equal(await verifyStationOutagePermit(await rawSign({...permit,...patch}),publicKey,keyId,binding,now),null);
});
test('malformed, oversized and unknown algorithm inputs fail closed',async()=>{
 for(const input of ['',JSON.stringify(permit),'x'.repeat(32769),'abc.def.ghi'])assert.equal(await verifyStationOutagePermit(input,publicKey,keyId,binding,now),null);
 const header=Buffer.from(JSON.stringify({alg:'none',typ:STATION_OUTAGE_PERMIT_TYPE,kid:keyId})).toString('base64url');
 assert.equal(await verifyStationOutagePermit(header+'.'+signed.split('.')[1]+'.',publicKey,keyId,binding,now),null);
 assert.equal(await verifyStationOutagePermit(signed,publicKey,'',binding,now),null);
});
test('signer refuses invalid claims and ambiguous key identities',async()=>{
 await assert.rejects(()=>signStationOutagePermit({...permit,maxSales:0},privateKey,keyId));
 for(const id of ['', ' test ', 'x'.repeat(129)])await assert.rejects(()=>signStationOutagePermit(permit,privateKey,id));
});
