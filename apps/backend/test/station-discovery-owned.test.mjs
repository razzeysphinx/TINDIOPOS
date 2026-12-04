import assert from "node:assert/strict";
import { test } from "node:test";

import { handleOwnedStationDiscovery } from "../dist/src/pos/station-discovery-owned.js";

const org = "11111111-1111-4111-8111-111111111111";
const store = "22222222-2222-4222-8222-222222222222";
const register = "33333333-3333-4333-8333-333333333333";
const deviceId = "44444444-4444-4444-8444-444444444444";
const secret = "ab".repeat(32);
const body = {
  protocolVersion: 1, organizationId: org,
  device: { deviceId, secret, appVersion: "1.0.0" },
};
const bootstrap = {
  ok: true, protocolVersion: 1, organizationId: org, storeId: store,
  registerId: register, deviceId, deviceName: "Counter 1",
  policy: {
    id: "55555555-5555-4555-8555-555555555555", version: 1,
    mode: "INDIVIDUAL_OPERATOR_PIN", pinMinLength: 6,
    autoLockSeconds: 300, lockOnBackground: true,
    lockAfterCheckout: false, offlineUnlockEnabled: false,
  }, currentOperator: null,
};
const request = (value = body) => new Request("https://backend.test/api/pos/v2/station/bootstrap", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value),
});
const deps = (rpc) => ({ createRequestId: () => "test-request-id", rpc });

test("bootstrap validates station input and forwards only credential scope", async () => {
  let call;
  const response = await handleOwnedStationDiscovery(request(), "bootstrap", deps(async (name, args) => {
    call = { name, args };
    return bootstrap;
  }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-tindio-request-id"), "test-request-id");
  assert.deepEqual(await response.json(), {...bootstrap,policy:{...bootstrap.policy,pinRequired:true}});
  assert.deepEqual(call, { name: "get_pos_station_bootstrap_v1", args: {
    target_organization_id: org, target_device_id: deviceId,
    target_secret: secret, target_app_version: "1.0.0",
  } });
});

test("operator list preserves bounded search and no PIN data", async () => {
  let call;
  const response = await handleOwnedStationDiscovery(request({ ...body, search: "alice" }), "operators", deps(async (name, args) => {
    call = { name, args };
    return { ok: true, operators: [{ employeeId: "66666666-6666-4666-8666-666666666666", employeeNumber: "A1", displayName: "Alice", pinReady: true }] };
  }));
  assert.equal(response.status, 200);
  assert.equal(call.name, "list_pos_station_operators_v1");
  assert.equal(call.args.target_search, "alice");
  assert.deepEqual((await response.json()).operators[0], {
    employeeId: "66666666-6666-4666-8666-666666666666",
    employeeNumber: "A1", displayName: "Alice", pinReady: true,
  });
});

test("invalid requests fail before database and wrong station responses stay stable", async () => {
  const unreachable = deps(async () => { throw new Error("Database must not be called"); });
  const invalid = await handleOwnedStationDiscovery(request({ ...body, protocolVersion: 0 }), "bootstrap", unreachable);
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).reason, "INVALID_REQUEST");
  const wrong = await handleOwnedStationDiscovery(request(), "bootstrap", deps(async () => ({ ok: false, reason: "STATION_BINDING_INVALID" })));
  assert.equal(wrong.status, 403);
  assert.equal((await wrong.json()).reason, "STATION_BINDING_INVALID");
  const unexpected = await handleOwnedStationDiscovery(request(), "bootstrap", deps(async () => ({ ...bootstrap, organizationId: store })));
  assert.equal(unexpected.status, 503);
  assert.equal((await unexpected.json()).reason, "SERVICE_UNAVAILABLE");
});
