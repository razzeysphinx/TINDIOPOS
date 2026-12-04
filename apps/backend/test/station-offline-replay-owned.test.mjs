import assert from "node:assert/strict";
import test from "node:test";

import { handleOwnedStationOfflineCashReplay } from "../src/pos/station-offline-replay-owned.ts";
import { posStationCashCheckoutRequestSchema } from "@tindio/contracts/station-checkout";

const id = (suffix) => `10000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const body = {
  protocolVersion: 1,
  organizationId: id("1"),
  device: { deviceId: id("2"), secret: "a".repeat(64), appVersion: "1.0.0" },
  event: {
    eventId: id("3"), deviceSequence: 7, localReceiptReference: "OFF-ABCDEF12",
    expectedTotalMinor: 400, currencyCode: "PHP",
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
      receiptNumber: 42, wasReplayed: false, employeeId: body.event.operator.employeeId,totalMinor:400,currencyCode:"PHP",tenderedMinor:500,changeMinor:100 };
  } });
  assert.equal(response.status, 200);
  assert.equal(call.name, "replay_pos_station_offline_cash_sale_v2");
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

test('checked replay rejects altered total, currency, cash and change acknowledgements',async()=>{
 for(const patch of [{totalMinor:1},{currencyCode:'USD'},{tenderedMinor:999},{changeMinor:0}]){
 const response=await handleOwnedStationOfflineCashReplay(new Request('https://t.test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),{createRequestId:()=> 'fixture',rpc:async()=>({ok:true,state:'SYNCED',eventId:body.event.eventId,deviceSequence:7,serverCheckpoint:7,saleId:id('11'),receiptId:id('12'),receiptNumber:42,wasReplayed:false,employeeId:body.event.operator.employeeId,totalMinor:400,currencyCode:'PHP',tenderedMinor:500,changeMinor:100,...patch})});assert.equal(response.status,503);
 }
});
test('missing local amount evidence cannot enter the legacy unchecked replay writer',async()=>{
 const input=structuredClone(body);delete input.event.expectedTotalMinor;let calls=0;
 const response=await handleOwnedStationOfflineCashReplay(new Request('https://t.test',{method:'POST',body:JSON.stringify(input)}),{createRequestId:()=> 'fixture',rpc:async()=>{calls++;}});assert.equal(response.status,400);assert.equal(calls,0);
});

test("offline replay rejects configured carts instead of dropping modifier and pricing evidence", async () => {
  for (const version of [2, 3, 4]) {
    const input = structuredClone(body);
    input.event.checkout.configurationVersion = version;
    input.event.checkout.expectedTotalMinor = input.event.expectedTotalMinor;
    input.event.checkout.items[0].unitPriceMinor = 400;
    input.event.checkout.items[0].modifierOptionIds = [id("20")];
    if (version >= 3) input.event.checkout.pricing = { discountId: null, taxRateId: null };
    if (version === 4) input.event.checkout.approvalRequestId = id("21");
    assert.equal(posStationCashCheckoutRequestSchema.shape.checkout.safeParse(input.event.checkout).success, true);
    let calls = 0;
    const response = await handleOwnedStationOfflineCashReplay(new Request("https://t.test", {
      method: "POST", body: JSON.stringify(input),
    }), { createRequestId: () => "request", rpc: async () => { calls++; return { ok: false, reason: "OFFLINE_TOTAL_CHANGED" }; } });
    assert.equal(response.status, 400);
    assert.equal(calls, 0);
  }
});
