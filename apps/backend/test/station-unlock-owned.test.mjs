import assert from "node:assert/strict";
import { test } from "node:test";

import { verifyOperatorGrant } from "../dist/src/pos/station-grant.js";
import { handleOwnedStationUnlock } from "../dist/src/pos/station-unlock-owned.js";

const key = "ab".repeat(32);
const nowMs = Math.floor(Date.now() / 1000) * 1000;
const org = "11111111-1111-4111-8111-111111111111";
const store = "22222222-2222-4222-8222-222222222222";
const register = "33333333-3333-4333-8333-333333333333";
const deviceId = "44444444-4444-4444-8444-444444444444";
const employeeId = "55555555-5555-4555-8555-555555555555";
const sessionId = "66666666-6666-4666-8666-666666666666";
const policyId = "77777777-7777-4777-8777-777777777777";
const secret = "cd".repeat(32);
const input = {
  protocolVersion: 1, organizationId: org,
  device: { deviceId, secret, appVersion: "1.0.0" }, pin: "123456", employeeId,
};
const session = {
  ok: true, sessionId, organizationId: org, deviceId, storeId: store,
  registerId: register, kind: "INDIVIDUAL_OPERATOR", employeeId,
  displayName: "Alice", policyId, policyVersion: 2,
  permissionVersion: 3, expiresAt: new Date(nowMs + 5 * 60_000).toISOString(),
  sessionExpiresAt: new Date(nowMs + 8 * 60 * 60_000).toISOString(),
};
const request = (body = input) => new Request("https://backend.test/api/pos/v2/station/unlock/employee", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});
const deps = (rpc, signingKeyHex = key) => ({
  createRequestId: () => "request-id", rpc, signingKeyHex, nowMs: () => nowMs,
});

test("individual unlock signs only the database-owned station and actor", async () => {
  let called;
  const response = await handleOwnedStationUnlock(request(), "employee", deps(async (name, args) => {
    called = { name, args }; return session;
  }));
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(result.operator.employeeId, employeeId);
  assert.equal(result.pin, undefined);
  assert.deepEqual(called, { name: "unlock_pos_station_employee_v1", args: {
    target_organization_id: org, target_device_id: deviceId,
    target_secret: secret, target_app_version: "1.0.0",
    target_pin: "123456", target_employee_id: employeeId,
  } });
  const grant = await verifyOperatorGrant(result.grant, key, nowMs);
  assert.equal(grant.sessionId, sessionId);
  assert.equal(grant.employeeId, employeeId);
  assert.equal(grant.storeId, store);
});

test("shared unlock retains null employee attribution", async () => {
  const response = await handleOwnedStationUnlock(request({
    protocolVersion: 1, organizationId: org, device: input.device, pin: "654321",
  }), "shared", deps(async (name) => {
    assert.equal(name, "unlock_pos_station_shared_v1");
    return { ...session, kind: "SHARED_LOCATION_OPERATOR", employeeId: null, displayName: "Shared location" };
  }));
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.operator.employeeId, null);
  assert.equal((await verifyOperatorGrant(result.grant, key, nowMs)).employeeId, null);
});

test("PIN failures and lockouts retain stable codes without a grant", async () => {
  for (const [reason, status] of [["PIN_INVALID", 403], ["PIN_LOCKED", 423]]) {
    const response = await handleOwnedStationUnlock(request(), "employee", deps(async () => ({ ok: false, reason })));
    const result = await response.json();
    assert.equal(response.status, status);
    assert.equal(result.reason, reason);
    assert.equal(result.grant, undefined);
  }
});

test("invalid key, wrong actor, and malformed session fail closed", async () => {
  let calls = 0;
  const noKey = await handleOwnedStationUnlock(request(), "employee", deps(async () => { calls++; return session; }, "short"));
  assert.equal(noKey.status, 503);
  assert.equal(calls, 0);
  const swapped = await handleOwnedStationUnlock(request(), "employee", deps(async () => ({ ...session, employeeId: store })));
  assert.equal(swapped.status, 503);
  const malformed = await handleOwnedStationUnlock(request(), "employee", deps(async () => ({ ...session, expiresAt: "bad" })));
  assert.equal(malformed.status, 503);
  const invalid = await handleOwnedStationUnlock(request({ ...input, protocolVersion: 0 }), "employee", deps(async () => { calls++; return session; }));
  assert.equal(invalid.status, 400);
  assert.equal(calls, 0);
});

test("unlock tolerates bounded database clock skew but rejects an extended session", async () => {
  const skewed = { ...session,
    expiresAt: new Date(nowMs + 5 * 60_000 + 30_000).toISOString(),
    sessionExpiresAt: new Date(nowMs + 8 * 60 * 60_000 + 30_000).toISOString(),
  };
  const accepted = await handleOwnedStationUnlock(request(), "employee",
    deps(async () => skewed));
  assert.equal(accepted.status, 200);
  const overlong = await handleOwnedStationUnlock(request(), "employee",
    deps(async () => ({ ...skewed,
      sessionExpiresAt: new Date(nowMs + 8 * 60 * 60_000 + 61_000).toISOString(),
    })));
  assert.equal(overlong.status, 503);
});

test("PIN-only unlock signs the actual database-resolved employee without a requested identity", async () => {
 const {employeeId:ignored,...base}=input;let called;
 const resolvedEmployee=store;
 const response=await handleOwnedStationUnlock(request({...base,pin:"1234"}),"pin",deps(async(name,args)=>{called={name,args};return {...session,employeeId:resolvedEmployee};}));
 const result=await response.json();assert.equal(response.status,200);
 assert.deepEqual(called,{name:"unlock_pos_station_pin_v1",args:{target_organization_id:org,target_device_id:deviceId,target_secret:secret,target_app_version:"1.0.0",target_pin:"1234"}});
 assert.equal(result.operator.employeeId,resolvedEmployee);
 assert.equal((await verifyOperatorGrant(result.grant,key,nowMs)).employeeId,resolvedEmployee);
 assert.equal(result.pin,undefined);
});
test("PIN-only request rejects caller-selected employee and wrong station binding", async () => {
 let calls=0;const dependencies=deps(async()=>{calls++;return session;});
 const spoofed=await handleOwnedStationUnlock(request({...input,pin:"1234"}),"pin",dependencies);
 assert.equal(spoofed.status,400);assert.equal(calls,0);
 const {employeeId:ignored,...base}=input;
 const wrong=await handleOwnedStationUnlock(request({...base,pin:"1234"}),"pin",deps(async()=>({...session,deviceId:store})));
 assert.equal(wrong.status,503);assert.equal((await wrong.json()).grant,undefined);
});
