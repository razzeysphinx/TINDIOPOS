import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";
import { posStationReceiptDetailSchema, stationReceiptMatchesCheckout, rememberStationReceipt } from "@tindio/contracts/station-receipt";
import { createStationActionGate } from "@tindio/contracts/station-shift";

const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.endsWith("/station-api.ts")) {
    if (specifier === "../../../modules/tindio-offline-verifier") return { shortCircuit: true,
      url: "data:text/javascript,export const invalidateStationOutagePermit=async()=>{};" };
    if(specifier==='./station-delivery-custody')return {shortCircuit:true,url:'data:text/javascript,export const assertStationDeliveryReady=async()=>{};'};
    if(specifier==='./station-connection')return {shortCircuit:true,url:new URL('./station-connection.ts',context.parentURL).href};
    if (specifier === "../../lib/env") return { shortCircuit: true,
      url: "data:text/javascript,export const mobileEnvironment={tindioApiUrl:'https://station.example'};" };
    if (specifier === "../../lib/request-timeout") return { shortCircuit: true,
      url: "data:text/javascript,export const fetchWithTimeout=(...args)=>globalThis.stationReceiptTestFetch(...args);" };
  }
  return nextResolve(specifier, context);
}, load(url, context, nextLoad) {
  if (url.endsWith("/station-api.ts")) return { shortCircuit: true, format: "module",
    source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText };
  return nextLoad(url, context);
} });
const { stationReceiptDetail, stationCashCheckout, stationCloseShift, stationOpenShift } = await import("../src/features/station/station-api.ts");
hooks.deregister();
const originalFetch=globalThis.fetch;
test.beforeEach(()=>{globalThis.fetch=async(url,options)=>{const response=await globalThis.stationReceiptTestFetch(null,url,options);return new Response(JSON.stringify(await response.json()),{status:response.status});};});
test.afterEach(() => {globalThis.fetch=originalFetch; delete globalThis.stationReceiptTestFetch; });

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const detail = { receipt: { id: uuid(1), number: 1 },
  sale: { id: uuid(2), storeId: uuid(3), registerId: uuid(4), totalMinor: 100, currencyCode: "PHP", cashierName: "Operator",
    operator: { kind: "INDIVIDUAL_OPERATOR", integrity: "VERIFIED", operatorSessionId: uuid(5), employeeId: uuid(6), label: "Operator" } },
  items: [{ id: uuid(7), name: "Item", quantity: 1, lineTotalMinor: 100 }],
  payments: [{ id: uuid(8), name: "Cash", amountMinor: 100, tenderedMinor: 200, changeMinor: 100 }] };
const expected = { receiptId: uuid(1), saleId: uuid(2), receiptNumber: 1, totalMinor: 100,
  storeId: uuid(3), registerId: uuid(4), originalSessionId: uuid(5), operatorKind: "INDIVIDUAL_OPERATOR", employeeId: uuid(6), currencyCode: "PHP" };

test("shared receipt contract accepts verified matching detail and rejects mismatched custody", () => {
  const parsed = posStationReceiptDetailSchema.parse(detail);
  assert.equal(stationReceiptMatchesCheckout(parsed, expected), true);
  for (const field of ["receiptId", "saleId", "storeId", "registerId", "originalSessionId", "employeeId"]) {
    assert.equal(stationReceiptMatchesCheckout(parsed, { ...expected, [field]: uuid(40) }), false, field);
  }
  for (const field of ["receiptNumber", "totalMinor"]) {
    assert.equal(stationReceiptMatchesCheckout(parsed, { ...expected, [field]: 999 }), false, field);
  }
  assert.equal(stationReceiptMatchesCheckout(parsed, { ...expected, currencyCode: "USD" }), false);
  assert.equal(stationReceiptMatchesCheckout(parsed, { ...expected, originalSessionId: null }), false);
});

test("legacy currency may use verified server detail but legacy/broken attribution cannot match a station sale", () => {
  assert.equal(stationReceiptMatchesCheckout(detail, { ...expected, currencyCode: null }), true);
  for (const integrity of ["LEGACY", "BROKEN"]) {
    assert.equal(stationReceiptMatchesCheckout({ ...detail, sale: { ...detail.sale, operator: { ...detail.sale.operator, integrity } } }, expected), false);
  }
});

test("shared operator receipt retains shared attribution without a borrowed employee", () => {
  const shared = { ...detail, sale: { ...detail.sale, operator: { ...detail.sale.operator, kind: "SHARED_LOCATION_OPERATOR", employeeId: null } } };
  const sharedExpected = { ...expected, operatorKind: "SHARED_LOCATION_OPERATOR", employeeId: null };
  assert.equal(stationReceiptMatchesCheckout(shared, sharedExpected), true);
  assert.equal(stationReceiptMatchesCheckout(detail, sharedExpected), false);
});

test("mobile adapter accepts the endpoint's bare detail response and sends station grant authority", async () => {
  let sent;
  globalThis.stationReceiptTestFetch = async (_fetch, url, options) => {
    sent = { url, body: JSON.parse(options.body) };
    return { ok: true, status: 200, json: async () => detail };
  };
  const result = await stationReceiptDetail({ organizationId: uuid(10), credential: { deviceId: uuid(11), secret: "test-only" } },
    { grant: "test-grant" }, uuid(1));
  assert.equal(result.receipt.id, uuid(1));
  assert.equal(sent.url, "https://station.example/api/pos/v2/station/receipts/detail");
  assert.equal(sent.body.grant, "test-grant");
  assert.equal(sent.body.organizationId, uuid(10));
  assert.equal(sent.body.receiptId, uuid(1));
});

test("mobile receipt adapter rejects HTTP failure, invalid detail and another receipt", async () => {
  for (const [ok, body] of [[false, detail], [true, {}], [true, { ...detail, ok: false }],
    [true, { ...detail, receipt: { ...detail.receipt, id: uuid(40) } }]]) {
    globalThis.stationReceiptTestFetch = async () => ({ ok, status: ok ? 200 : 403, json: async () => body });
    await assert.rejects(stationReceiptDetail({ organizationId: uuid(10), credential: { deviceId: uuid(11) } }, { grant: "test-grant" }, uuid(1)));
  }
});

test("bare receipt response cannot bypass the success envelope on another station endpoint", async () => {
  globalThis.stationReceiptTestFetch = async () => ({ ok: true, status: 200, json: async () => detail });
  await assert.rejects(stationCashCheckout({ organizationId: uuid(10), credential: { deviceId: uuid(11) } },
    { grant: "test-grant" }, {}));
});

test("drawer actions and checkout cannot acquire the shared gate simultaneously", () => {
  const gate = createStationActionGate(), close = gate.tryAcquire();
  assert.equal(gate.tryAcquire(), null);
  close(); const checkout = gate.tryAcquire(); close();
  assert.equal(gate.tryAcquire(), null);
  checkout(); assert.equal(typeof gate.tryAcquire(), "function");
});

test("receipt review references are capped, deduplicated and do not mutate the prior list", () => {
  const previous = Array.from({length:20},(_,n)=>({...expected,receiptId:uuid(n+100)}));
  const next = rememberStationReceipt(previous, {...expected, receiptId: uuid(110)});
  assert.equal(next.length,20); assert.equal(next[0].receiptId,uuid(110));
  assert.equal(next.filter(item=>item.receiptId===uuid(110)).length,1);
  assert.equal(previous[0].receiptId,uuid(100));
  assert.equal(rememberStationReceipt(next, {...expected,receiptId:uuid(200)}).length,20);
});

const shiftIdentity = {organizationId:uuid(10),credential:{deviceId:uuid(11),secret:"sample"}};
const shiftGrant = {grant:"sample-grant",sessionId:uuid(5)};
const closeInput = {shiftId:uuid(20),countedCashMinor:150,closingNote:"Count checked"};
const closeResult = {ok:true,shiftId:uuid(20),operatorSessionId:uuid(5),expectedCashMinor:100,countedCashMinor:150,differenceMinor:50,closedAt:"2026-11-29T00:00:00Z",wasReplayed:false};
test("native close transmits the exact drawer/count/note and accepts matching arithmetic", async () => {
  let body;
  globalThis.stationReceiptTestFetch=async(_fetch,url,options)=>{assert.equal(url,"https://station.example/api/pos/v2/station/shifts/close");body=JSON.parse(options.body);return {ok:true,status:200,json:async()=>closeResult};};
  assert.equal((await stationCloseShift(shiftIdentity,shiftGrant,closeInput)).differenceMinor,50);
  assert.deepEqual({shiftId:body.shiftId,countedCashMinor:body.countedCashMinor,closingNote:body.closingNote},closeInput);
  assert.equal(body.grant,shiftGrant.grant);
});
test("native close rejects wrong shift/session/count/arithmetic and non-success envelopes", async () => {
  for(const changes of [{shiftId:uuid(21)},{operatorSessionId:uuid(22)},{countedCashMinor:151},{differenceMinor:999},{ok:false}]){
    globalThis.stationReceiptTestFetch=async()=>({ok:true,status:200,json:async()=>({...closeResult,...changes})});
    await assert.rejects(stationCloseShift(shiftIdentity,shiftGrant,closeInput));
  }
});
test("native opening note reaches the existing shift endpoint", async () => {
  globalThis.stationReceiptTestFetch=async(_fetch,_url,options)=>{const body=JSON.parse(options.body);assert.equal(body.openingNote,"Opening float");return {ok:true,status:200,json:async()=>({ok:true,shiftId:uuid(20),operatorSessionId:uuid(5),openedAt:"2026-11-29T00:00:00Z",wasReplayed:false})};};
  assert.equal((await stationOpenShift(shiftIdentity,shiftGrant,100,"Opening float")).shiftId,uuid(20));
});
