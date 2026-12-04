import assert from "node:assert/strict";
import { test } from "node:test";

import { issueOperatorGrant } from "../dist/src/pos/station-grant.js";
import {handleOwnedStationOfflineWorkspace} from "../dist/src/pos/station-offline-workspace-owned.js";
import {createStationDiscoveryDependencies} from "../dist/src/pos/station-discovery-runtime.js";
import { createStationCashCatalogDependencies } from "../dist/src/pos/station-discovery-runtime.js";

const key = "ab".repeat(32);
const nowMs = Math.floor(Date.now() / 1000) * 1000;
const ids = {
  organization: "11111111-1111-4111-8111-111111111111",
  store: "22222222-2222-4222-8222-222222222222",
  register: "33333333-3333-4333-8333-333333333333",
  device: "44444444-4444-4444-8444-444444444444",
  session: "55555555-5555-4555-8555-555555555555",
  employee: "66666666-6666-4666-8666-666666666666",
  policy: "77777777-7777-4777-8777-777777777777",
  product: "88888888-8888-4888-8888-888888888888",
  payment: "99999999-9999-4999-8999-999999999999",
};
const device = { deviceId: ids.device, secret: "cd".repeat(32), appVersion: "1.0.0" };
const grantState = { sessionId: ids.session, organizationId: ids.organization,
  storeId: ids.store, registerId: ids.register, deviceId: ids.device,
  kind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee, policyId: ids.policy,
  policyVersion: 2, permissionVersion: 3, expiresAtMs: nowMs + 60_000,
  onlineOnly: true };
const state = {
  ok: true,
  station: { organizationId: ids.organization, storeId: ids.store,
    registerId: ids.register, deviceId: ids.device, active: true },
  session: { sessionId: ids.session, organizationId: ids.organization,
    storeId: ids.store, registerId: ids.register, deviceId: ids.device,
    kind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee, policyId: ids.policy,
    policyVersion: 2, permissionVersion: 3,
    expiresAt: new Date(nowMs + 8 * 60 * 60_000).toISOString(),
    lastSeenAt: new Date(nowMs).toISOString(), lockedAt: null, revokedAt: null,
    verificationMethod: "ONLINE_PIN", employeeActive: true,
    employeeAssignedToStore: true,
    permissions: ["pos.access", "sales.create", "payments.accept"],
    displayName: "Alice" },
  policy: { id: ids.policy, organizationId: ids.organization, storeId: ids.store,
    mode: "INDIVIDUAL_OPERATOR_PIN", version: 2, permissionVersion: 3,
    autoLockSeconds: 300 },
};
const success = { ok: true, organizationId: ids.organization,
  storeId: ids.store, registerId: ids.register, operatorSessionId: ids.session,
  currencyCode: "PHP",
  items: [{ productId: ids.product, variantId: null, name: "Bread",
    sku: null, unit: "piece", priceMinor: 125 }],
  cashPaymentMethods: [{ id: ids.payment, name: "Cash" }] };
const request = (grant, extra = {}) => new Request("https://backend.test/api/pos/v2/station/catalog/cash", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ protocolVersion: 1, organizationId: ids.organization,
    device, grant, ...extra }),
});
const deps = (rpc, loadCashCatalog) => ({ createRequestId: () => "request-id",
  signingKeyHex: key, nowMs: () => nowMs, rpc, loadCashCatalog });


const workspace={version:1,organizationId:ids.organization,deviceId:ids.device,storeId:ids.store,registerId:ids.register,employeeId:ids.employee,operatorSessionId:ids.session,policyId:ids.policy,policyVersion:2,permissionVersion:3,organizationName:'Fixture',storeName:'Store',registerName:'Register',currencyCode:'PHP',shiftId:ids.product,preparedAt:'2026-11-30T00:00:00Z',inventoryPolicy:'UNTRACKED_ITEMS_ONLY',items:success.items.map(i=>({...i,categoryId:null,barcode:null,favoritePosition:null})),categories:[],cashPaymentMethods:success.cashPaymentMethods,unsupportedCount:0};
const call=async({enabled=true,current=state,result={ok:true,workspace},token,record=()=>{}}={})=>{
 const grant=token??await issueOperatorGrant(grantState,key,nowMs);
 return handleOwnedStationOfflineWorkspace(request(grant),{...deps(async(name,args)=>{record(name,args);return name==='validate_pos_operator_session_v1'?current:result;}),enabled});
};
test('owned offline workspace requires fresh signed station authority and original scoped result',async()=>{
 const calls=[];const r=await call({record:(name,args)=>calls.push({name,args})});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(calls.map(c=>c.name),['validate_pos_operator_session_v1','get_pos_station_offline_workspace_v1']);assert.equal(calls[1].args.target_session_id,ids.session);assert.equal('target_store_id' in calls[1].args,false);
});
test('default-off and missing payment permissions cannot reach workspace reader',async()=>{
 let reads=0;assert.equal((await call({enabled:false,record:()=>reads++})).status,503);assert.equal(reads,0);
 assert.equal((await call({current:{...state,session:{...state.session,permissions:['pos.access']}},record:n=>{if(n!=='validate_pos_operator_session_v1')reads++;}})).status,403);assert.equal(reads,0);
});
test('cross employee, policy, register, currency and duplicate snapshots fail closed',async()=>{
 for(const patch of [{employeeId:ids.product},{registerId:ids.product},{policyVersion:999},{currencyCode:'invalid'},{items:[workspace.items[0],workspace.items[0]]}])assert.equal((await call({result:{ok:true,workspace:{...workspace,...patch}}})).status,503);
});
test('station runtime parameterizes workspace and checked replay without account role',async()=>{
 let seen;const d=createStationDiscoveryDependencies({connectionString:'postgresql://tindio_station_api:fixture@ep-test.neon.tech/neondb?sslmode=require',createRequestId:()=> 'fixture',pool:{query:async(sql,params)=>{seen={sql,params};return {rows:[{result:{ok:true}}]};}}});
 await d.rpc('get_pos_station_offline_workspace_v1',{target_organization_id:ids.organization,target_device_id:ids.device,target_secret:'fixture-secret',target_app_version:'fixture',target_session_id:ids.session});assert.equal(seen.params.length,5);assert.equal(seen.params[4],ids.session);assert.ok(!seen.sql.includes('fixture-secret'));
 await d.rpc('replay_pos_station_offline_cash_sale_v2',{target_organization_id:ids.organization,target_device_id:ids.device,target_secret:'fixture-secret',target_app_version:'fixture',target_items:[],target_expected_total_minor:125,target_currency_code:'PHP'});
 assert.match(seen.sql,/replay_pos_station_offline_cash_sale_v2\(/);assert.ok(seen.sql.includes('$22::bigint,$23::text)'));assert.equal(seen.params.length,23);assert.equal(seen.params[21],125);assert.equal(seen.params[22],'PHP');
});
