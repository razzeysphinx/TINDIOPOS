// Run only against the disposable TSO proof branch with its synthetic fixture.
// The caller supplies a scoped station URL and a throwaway grant key via env.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { POST as unlockEmployee } from "../dist/api/pos/v2/station/unlock/employee.js";
import { POST as unlockShared } from "../dist/api/pos/v2/station/unlock/shared.js";
import { POST as checkoutCash } from "../dist/api/pos/v2/station/checkout/cash.js";
import { POST as receiptDetail } from "../dist/api/pos/v2/station/receipts/detail.js";

const fixture = {
  organizationId: "13000000-0000-4000-8000-000000000001",
  employeeId: "13000000-0000-4000-8000-000000000003",
  deviceId: "13000000-0000-4000-8000-000000000006",
  productId: "13000000-0000-4000-8000-000000000010",
  paymentMethodId: "13000000-0000-4000-8000-000000000011",
  secret: "e".repeat(64),
};

assert.equal(process.env.TINDIO_TSO_PROOF_BRANCH, "br-twilight-pond-b5h21qy5");
assert.match(process.env.NEON_STATION_DATABASE_URL ?? "", /^postgresql:\/\/tindio_station_api:/);
assert.equal(new URL(process.env.NEON_STATION_DATABASE_URL).hostname,
  "ep-long-flower-b500svcc-pooler.c-7.us-east-2.aws.neon.tech");
assert.match(process.env.TINDIO_OPERATOR_GRANT_KEY_HEX ?? "", /^[0-9a-f]{64}$/);
const mode = process.argv[2];
assert.ok(mode === "individual" || mode === "shared");

function request(path, body) {
  return new Request(`https://backend.test${path}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const device = { deviceId: fixture.deviceId, secret: fixture.secret, appVersion: "1.0.0" };
const base = { protocolVersion: 1, organizationId: fixture.organizationId, device };
const unlockBody = mode === "individual"
  ? { ...base, employeeId: fixture.employeeId, pin: "123456" }
  : { ...base, pin: "654321" };
const unlockResponse = await (mode === "individual" ? unlockEmployee : unlockShared)(
  request(`/api/pos/v2/station/unlock/${mode === "individual" ? "employee" : "shared"}`,
    unlockBody),
);
const unlock = await unlockResponse.json();
assert.equal(unlockResponse.status, 200, JSON.stringify(unlock));
assert.equal(unlock.ok, true);
assert.equal(unlock.operator.employeeId, mode === "individual" ? fixture.employeeId : null);

const checkout = {
  idempotencyKey: randomUUID(),
  items: [{ productId: fixture.productId, variantId: null,
    quantity: mode === "individual" ? 2 : 1 }],
  cash: { paymentMethodId: fixture.paymentMethodId, tenderedMinor: 250 },
};
const body = { ...base, grant: unlock.grant, checkout };
const firstResponse = await checkoutCash(request("/api/pos/v2/station/checkout/cash", body));
const first = await firstResponse.json();
assert.equal(firstResponse.status, 200, JSON.stringify(first));
assert.equal(first.ok, true);
assert.equal(first.totalMinor, mode === "individual" ? 200 : 100);
assert.equal(first.changeMinor, 250 - first.totalMinor);
assert.equal(first.operator.employeeId, mode === "individual" ? fixture.employeeId : null);
assert.equal(first.operator.sessionId, unlock.sessionId);
assert.match(first.receiptId, /^[0-9a-f-]{36}$/);
const receiptResponse = await receiptDetail(request("/api/pos/v2/station/receipts/detail",
  { ...base, grant: unlock.grant, receiptId: first.receiptId }));
const receipt = await receiptResponse.json();
assert.equal(receiptResponse.status, 200, JSON.stringify(receipt));
assert.equal(receipt.receipt.id, first.receiptId);
assert.equal(receipt.sale.id, first.saleId);
assert.equal(receipt.sale.cashierName,
  mode === "individual" ? "TSO Cashier" : "Shared location");

const replayResponse = await checkoutCash(request("/api/pos/v2/station/checkout/cash", body));
const replay = await replayResponse.json();
assert.equal(replayResponse.status, 200, JSON.stringify(replay));
assert.equal(replay.saleId, first.saleId);
assert.equal(replay.wasReplayed, true);

const wrongSecretResponse = await checkoutCash(request("/api/pos/v2/station/checkout/cash",
  { ...body, device: { ...device, secret: "f".repeat(64) } }));
const wrongSecret = await wrongSecretResponse.json();
assert.equal(wrongSecret.ok, false);
assert.equal(wrongSecret.reason, "STATION_BINDING_INVALID");

console.log(JSON.stringify({ mode, saleId: first.saleId, sessionId: unlock.sessionId,
  receiptId: first.receiptId,
  totalMinor: first.totalMinor, changeMinor: first.changeMinor,
  replay: replay.wasReplayed, wrongSecret: wrongSecret.reason }));
