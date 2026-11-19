import assert from "node:assert/strict";
import test from "node:test";

import { handleOwnedStationOfflineCashReplay } from "../src/pos/station-offline-replay-owned.ts";

const id = (suffix) => `10000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const body = {
  protocolVersion: 1,
  organizationId: id("1"),
  device: { deviceId: id("2"), secret: "a".repeat(64), appVersion: "1.0.0" },
  event: {
    eventId: id("3"), deviceSequence: 7, localReceiptReference: "OFF-ABCDEF12",
    createdAt: "2026-11-19T01:00:00.000Z", shiftId: id("4"),
    operator: { manifestId: id("5"), verifierId: id("6"), employeeId: id("7"),
      policyVersion: 2, permissionVersion: 3, revocationCheckpoint: 4,
      trustedTimeSec: 1_795_050_000, trustedSequence: 8 },
    checkout: { idempotencyKey: id("8"), items: [{ productId: id("9"), variantId: null, quantity: 1 }],
      cash: { paymentMethodId: id("10"), tenderedMinor: 500 } },
  },
};

test("offline replay forwards only bounded station and manifest evidence", async () => {
  let call;
  const response = await handleOwnedStationOfflineCashReplay(new Request("https://t.test", {
    method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" },
  }), { createRequestId: () => "request", rpc: async (name, args) => {
    call = { name, args };
    return { ok: true, state: "SYNCED", eventId: body.event.eventId,
      deviceSequence: 7, serverCheckpoint: 7, saleId: id("11"), receiptId: id("12"),
      receiptNumber: 42, wasReplayed: false, employeeId: body.event.operator.employeeId };
  } });
  assert.equal(response.status, 200);
  assert.equal(call.name, "replay_pos_station_offline_cash_sale_v1");
  assert.equal(call.args.target_employee_id, body.event.operator.employeeId);
  assert.deepEqual(call.args.target_items, [{ product_id: id("9"), variant_id: null, quantity: 1 }]);
});

test("offline replay rejects a mismatched database acknowledgement", async () => {
  const response = await handleOwnedStationOfflineCashReplay(new Request("https://t.test", {
    method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" },
  }), { createRequestId: () => "request", rpc: async () => ({ ok: true, state: "SYNCED",
    eventId: id("99"), deviceSequence: 7, serverCheckpoint: 7, saleId: id("11"),
    receiptId: id("12"), receiptNumber: 42, wasReplayed: false,
    employeeId: body.event.operator.employeeId }) });
  assert.equal(response.status, 503);
});
