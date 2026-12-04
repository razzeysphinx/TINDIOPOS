import assert from "node:assert/strict";
import test from "node:test";
import { handleOwnedAccessPolicy } from "../dist/src/pos/access-policy-owned.js";

const org = "16000000-0000-4000-8000-000000000002";
const store = "16000000-0000-4000-8000-000000000005";
const token = "header.payload.signature";
const save = { action: "save", organizationId: org, storeId: store,
  pinMinLength: 6, autoLockSeconds: 180, lockOnBackground: true,
  lockAfterCheckout: false, expectedVersion: 1 };
function request(body, headers = {}) {
  return new Request("https://backend.test/api/pos/v2/access-policy", {
    method: "POST", headers: { authorization: `Bearer ${token}`,
      "x-tindio-organization-id": org, ...headers }, body: JSON.stringify(body),
  });
}
function dependencies(rpc = async () => ({ data: { ok: true,
  policy: { organizationId: org, storeId: store, version: 2 } }, error: null })) {
  return { verifyClaims: async () => ({ data: { claims: { sub: "human-subject" } }, error: null }), rpc };
}

test("policy API requires a verified account token before touching the database", async () => {
  let calls = 0;
  const deps = dependencies(async () => { calls++; return { data: {}, error: null }; });
  assert.equal((await handleOwnedAccessPolicy(request(save, { authorization: "Bearer invalid" }), deps)).status, 401);
  assert.equal((await handleOwnedAccessPolicy(request(save), {
    ...deps, verifyClaims: async () => ({ data: null, error: null }),
  })).status, 401);
  assert.equal(calls, 0);
});

test("owner policy commands require activation and bind only validated server arguments", async () => {
  const previous = process.env.TINDIO_OWNER_ACCESS_ENABLED;
  try {
    process.env.TINDIO_OWNER_ACCESS_ENABLED = "false";
    let calls = 0;
    const input = { ...save, ownerQuickAccessEnabled: true, employeeId: "client-owner-claim" };
    const deps = dependencies(async (_token, name, args) => {
      calls++;
      assert.equal(name, "save_pos_owner_access_policy_v1");
      assert.equal(args.target_organization_id, org);
      assert.equal(args.target_owner_quick_access_enabled, true);
      assert.equal("employeeId" in args, false);
      return { data: { ok: true, policy: { organizationId: org, storeId: store,
        mode: "OWNER_QUICK_ACCESS", version: 2 } }, error: null };
    });
    assert.equal((await handleOwnedAccessPolicy(request(input), deps)).status, 503);
    assert.equal(calls, 0);
    process.env.TINDIO_OWNER_ACCESS_ENABLED = "true";
    assert.equal((await handleOwnedAccessPolicy(request(input), deps)).status, 200);
    assert.equal(calls, 1);
    assert.equal((await handleOwnedAccessPolicy(request({ ...input, ownerQuickAccessEnabled: "true" }), deps)).status, 400);
    const wrongMode = dependencies(async () => ({ data: { ok: true, policy: {
      organizationId: org, storeId: store, mode: "INDIVIDUAL_OPERATOR_PIN" } }, error: null }));
    assert.equal((await handleOwnedAccessPolicy(request(input), wrongMode)).status, 503);
  } finally {
    if (previous === undefined) delete process.env.TINDIO_OWNER_ACCESS_ENABLED;
    else process.env.TINDIO_OWNER_ACCESS_ENABLED = previous;
  }
});

test("policy API binds the selected organization and rejects malformed saves", async () => {
  let calls = 0;
  const deps = dependencies(async () => { calls++; return { data: {}, error: null }; });
  assert.equal((await handleOwnedAccessPolicy(request(save, {
    "x-tindio-organization-id": "16000000-0000-4000-8000-000000000003",
  }), deps)).status, 403);
  assert.equal((await handleOwnedAccessPolicy(request({ ...save, pinMinLength: 5 }), deps)).status, 400);
  assert.equal(calls, 0);
});

test("policy API passes only account token and validated policy arguments", async () => {
  const calls = [];
  const deps = dependencies(async (...args) => {
    calls.push(args);
    return { data: calls.length === 1
      ? { ok: true, policy: { organizationId: org, storeId: store, version: 2 } }
      : { ok: true, organizationId: org, storeId: null }, error: null };
  });
  const response = await handleOwnedAccessPolicy(request(save), deps);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(calls, [[token, "save_pos_individual_access_policy_v1", {
    target_organization_id: org, target_store_id: store,
    target_pin_min_length: 6, target_auto_lock_seconds: 180,
    target_lock_on_background: true, target_lock_after_checkout: false,
    target_expected_version: 1,
  }]]);
  const read = await handleOwnedAccessPolicy(request({ action: "read", organizationId: org }), deps);
  assert.equal(read.status, 200);
  assert.equal(calls[1][1], "get_pos_access_policy_configuration_v1");
});

test("policy API maps forbidden, version conflict, and unavailable responses", async () => {
  for (const [reason, status] of [["ACCESS_FORBIDDEN", 403],
    ["POLICY_VERSION_CONFLICT", 409]]) {
    const response = await handleOwnedAccessPolicy(request(save), dependencies(async () => ({
      data: { ok: false, reason }, error: null,
    })));
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { ok: false, reason });
  }
  assert.equal((await handleOwnedAccessPolicy(request(save), dependencies(async () => {
    throw new Error("database down");
  }))).status, 503);
  assert.equal((await handleOwnedAccessPolicy(request(save), dependencies(async () => ({
    data: { ok: true, policy: { organizationId: "16000000-0000-4000-8000-000000000003",
      storeId: store } }, error: null,
  })))).status, 503);
});

test('optional PIN settings require a verified account and use the scoped v2 RPC',async()=>{
 let calls=0;
 const deps=dependencies(async(receivedToken,name,args)=>{
  calls++;assert.equal(receivedToken,token);assert.equal(name,'save_pos_individual_access_policy_v2');
  assert.equal(args.target_organization_id,org);assert.equal(args.target_store_id,store);assert.equal(args.target_pin_required,false);assert.equal(args.target_pin_min_length,4);
  return {data:{ok:true,policy:{organizationId:org,storeId:store,version:3,mode:'INDIVIDUAL_OPERATOR_PIN',pinRequired:false}},error:null};
 });
 const body={...save,pinMinLength:4,pinRequired:false};
 assert.equal((await handleOwnedAccessPolicy(request(body),deps)).status,200);assert.equal(calls,1);
 assert.equal((await handleOwnedAccessPolicy(request(body,{authorization:'Bearer invalid'}),deps)).status,401);
 assert.equal((await handleOwnedAccessPolicy(request(body,{'x-tindio-organization-id':store}),deps)).status,403);assert.equal(calls,1);
});
test('malformed flags, owner PIN off and mismatched optional policy responses fail closed',async()=>{
 let calls=0;const deps=dependencies(async()=>{calls++;return {data:{},error:null};});
 for(const pinRequired of [null,'false',0,[]])assert.equal((await handleOwnedAccessPolicy(request({...save,pinRequired}),deps)).status,400);
 assert.equal((await handleOwnedAccessPolicy(request({...save,pinRequired:false,ownerQuickAccessEnabled:true}),deps)).status,400);assert.equal(calls,0);
 for(const policy of [{mode:'INDIVIDUAL_OPERATOR_PIN',pinRequired:true},{mode:'SHARED_LOCATION_PIN',pinRequired:false},{mode:'INDIVIDUAL_OPERATOR_PIN'}]){
  const response=await handleOwnedAccessPolicy(request({...save,pinRequired:false}),dependencies(async()=>({data:{ok:true,policy:{organizationId:org,storeId:store,...policy}},error:null})));
  assert.equal(response.status,503);
 }
});
