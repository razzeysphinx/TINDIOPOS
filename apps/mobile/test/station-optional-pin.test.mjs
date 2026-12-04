import assert from 'node:assert/strict';
import test from 'node:test';
import {stationEntryRoute,posStationBootstrapSuccessSchema} from '@tindio/contracts/station-operator';
const id='31000000-0000-4000-8000-000000000001';
const response={ok:true,protocolVersion:1,organizationId:id,storeId:id,registerId:id,deviceId:id,deviceName:'Register',currentOperator:null,
 policy:{id,version:1,mode:'INDIVIDUAL_OPERATOR_PIN',pinMinLength:4,autoLockSeconds:300,lockOnBackground:true,lockAfterCheckout:false,offlineUnlockEnabled:false}};
test('older bootstrap responses default to PIN on instead of granting account entry',()=>{
 const result=posStationBootstrapSuccessSchema.parse(response);assert.equal(result.policy.pinRequired,true);assert.equal(stationEntryRoute(result.policy,false),'PIN');
 assert.equal(stationEntryRoute(response.policy,false),'PIN');
});
test('explicit individual PIN off chooses account authorization, never an operator grant',()=>{
 const result=posStationBootstrapSuccessSchema.parse({...response,policy:{...response.policy,pinRequired:false}});
 assert.equal(stationEntryRoute(result.policy,false),'ACCOUNT');
 assert.equal(result.currentOperator,null);
});
test('saved transaction custody keeps PIN recovery when routine PIN entry is off',()=>{
 assert.equal(stationEntryRoute({...response.policy,pinRequired:false},true),'PIN_RECOVERY');
 assert.equal(stationEntryRoute({...response.policy,pinRequired:true},true),'PIN');
});
test('owner and shared modes cannot disable PIN even with a malformed policy flag',()=>{
 for(const mode of ['OWNER_QUICK_ACCESS','SHARED_LOCATION_PIN']){
  assert.equal(stationEntryRoute({...response.policy,mode,pinRequired:false},false),'PIN');
  assert.equal(posStationBootstrapSuccessSchema.safeParse({...response,policy:{...response.policy,mode,pinMinLength:6,pinRequired:false}}).success,false);
 }
});
test('non-boolean PIN settings fail bootstrap validation',()=>{
 for(const pinRequired of [null,'false',0,1,{},[]])assert.equal(posStationBootstrapSuccessSchema.safeParse({...response,policy:{...response.policy,pinRequired}}).success,false);
});
