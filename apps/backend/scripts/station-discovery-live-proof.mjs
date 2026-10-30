// Run only against the disposable TSO proof branch's synthetic station.
import assert from "node:assert/strict";

import { POST as bootstrap } from "../dist/api/pos/v2/station/bootstrap.js";
import { POST as operators } from "../dist/api/pos/v2/station/operators.js";

assert.equal(process.env.TINDIO_TSO_PROOF_BRANCH, "br-twilight-pond-b5h21qy5");
assert.equal(new URL(process.env.NEON_STATION_DATABASE_URL).hostname,
  "ep-long-flower-b500svcc-pooler.c-7.us-east-2.aws.neon.tech");
const org = "13000000-0000-4000-8000-000000000001";
const deviceId = "13000000-0000-4000-8000-000000000006";
const device = { deviceId, secret: "e".repeat(64), appVersion: "1.0.0" };
const body = { protocolVersion: 1, organizationId: org, device };
function request(path, value) {
  return new Request(`https://backend.test${path}`, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify(value) });
}
async function call(handler, path, value) {
  const response = await handler(request(path, value));
  return { status: response.status, result: await response.json() };
}
const base = await call(bootstrap, "/api/pos/v2/station/bootstrap", body);
assert.equal(base.status, 200, JSON.stringify(base.result));
assert.equal(base.result.organizationId, org);
assert.equal(base.result.deviceId, deviceId);
assert.equal(base.result.storeId, "13000000-0000-4000-8000-000000000004");
assert.equal(base.result.registerId, "13000000-0000-4000-8000-000000000005");
const list = await call(operators, "/api/pos/v2/station/operators", { ...body, search: "TSO" });
assert.equal(list.status, 200, JSON.stringify(list.result));
assert.ok(list.result.operators.some((operator) =>
  operator.employeeId === "13000000-0000-4000-8000-000000000003"));

for (const [label, invalid] of [
  ["wrongOrganization", { ...body,
    organizationId: "14000000-0000-4000-8000-000000000001" }],
  ["wrongDevice", { ...body, device: { ...device,
    deviceId: "14000000-0000-4000-8000-000000000006" } }],
  ["wrongSecret", { ...body, device: { ...device, secret: "f".repeat(64) } }],
]) {
  const result = await call(bootstrap, "/api/pos/v2/station/bootstrap", invalid);
  assert.equal(result.status, 403, `${label}: ${JSON.stringify(result.result)}`);
  assert.equal(result.result.reason, "STATION_BINDING_INVALID", label);
}
console.log(JSON.stringify({ bootstrap: base.status, operators: list.status,
  wrongOrganization: 403, wrongDevice: 403, wrongSecret: 403 }));
