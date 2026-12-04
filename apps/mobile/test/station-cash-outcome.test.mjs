import assert from "node:assert/strict";
import test from "node:test";
import { stationCashCompletionMatchesIntent, stationCashOutcomeMatchesIntent } from "../src/features/station/station-cash-recovery.ts";

const intent = { organizationId: "org", deviceId: "device", storeId: "store", registerId: "register",
  originalSessionId: "original", idempotencyKey: "key", operatorKind: "INDIVIDUAL_OPERATOR", employeeId: "employee",
  payload: { cash: { paymentMethodId: "cash", tenderedMinor: 200 } } };
const scope = { organizationId: "org", deviceId: "device", storeId: "store", registerId: "register", currentSessionId: "replacement" };
const base = { organizationId: "org", deviceId: "device", storeId: "store", registerId: "register",
  currentOperatorSessionId: "replacement", idempotencyKey: "key" };
const outcome = { ...base, status: "COMPLETED", originalOperatorSessionId: "original",
  operatorKind: "INDIVIDUAL_OPERATOR", employeeId: "employee", paymentMethodId: "cash",
  tenderedMinor: 200, totalMinor: 150, changeMinor: 50 };

test("original sale outcome may be recovered under a replacement session", () => {
  assert.equal(stationCashOutcomeMatchesIntent(intent, outcome, scope), true);
});

test("all outcome variants reject mismatched station, current session or sale key", () => {
  for (const status of ["UNKNOWN", "CANCELLED", "COMPLETED"]) {
    const result = { ...outcome, status };
    for (const field of ["organizationId", "deviceId", "storeId", "registerId", "currentOperatorSessionId", "idempotencyKey"]) {
      assert.equal(stationCashOutcomeMatchesIntent(intent, { ...result, [field]: "other" }, scope), false, `${status}: ${field}`);
    }
  }
});

test("a changed station binding cannot adopt the saved sale", () => {
  for (const field of ["organizationId", "deviceId", "storeId", "registerId"]) {
    assert.equal(stationCashOutcomeMatchesIntent(intent, outcome, { ...scope, [field]: "other" }), false, field);
  }
});

test("completion and cancellation require the persisted original session", () => {
  for (const status of ["CANCELLED", "COMPLETED"]) {
    assert.equal(stationCashOutcomeMatchesIntent(intent, { ...outcome, status }, scope), true);
    assert.equal(stationCashOutcomeMatchesIntent(intent, { ...outcome, status, originalOperatorSessionId: "other" }, scope), false);
    assert.equal(stationCashOutcomeMatchesIntent({ ...intent, originalSessionId: null }, { ...outcome, status }, scope), false);
  }
});

test("completed outcome must match the saved actor and payment", () => {
  for (const [field, value] of [["operatorKind", "SHARED_LOCATION_OPERATOR"], ["employeeId", "other"],
    ["paymentMethodId", "other"], ["tenderedMinor", 201], ["changeMinor", 49], ["totalMinor", 151]]) {
    assert.equal(stationCashOutcomeMatchesIntent(intent, { ...outcome, [field]: value }, scope), false, field);
  }
});

test("unknown result needs no invented original-session or payment fields", () => {
  assert.equal(stationCashOutcomeMatchesIntent(intent, { ...base, status: "UNKNOWN" }, scope), true);
});

test("direct checkout completion requires original actor/session and correct change", () => {
  const result = { totalMinor: 150, changeMinor: 50,
    operator: { sessionId: "original", kind: "INDIVIDUAL_OPERATOR", employeeId: "employee" } };
  assert.equal(stationCashCompletionMatchesIntent(intent, result), true);
  for (const field of ["sessionId", "kind", "employeeId"]) {
    assert.equal(stationCashCompletionMatchesIntent(intent, { ...result, operator: { ...result.operator, [field]: "other" } }), false);
  }
  assert.equal(stationCashCompletionMatchesIntent(intent, { ...result, changeMinor: 51 }), false);
});

test("shared completion preserves shared attribution without borrowing a named employee", () => {
  const shared = { ...intent, operatorKind: "SHARED_LOCATION_OPERATOR", employeeId: null };
  assert.equal(stationCashOutcomeMatchesIntent(shared, { ...outcome, operatorKind: shared.operatorKind, employeeId: null }, scope), true);
  assert.equal(stationCashOutcomeMatchesIntent(shared, { ...outcome, operatorKind: shared.operatorKind }, scope), false);
});

test('configured recovery rejects mathematically valid payment with a changed expected total',()=>{
 const configured={...intent,payload:{...intent.payload,configurationVersion:2,expectedTotalMinor:150}};
 assert.equal(stationCashOutcomeMatchesIntent(configured,outcome,scope),true);
 assert.equal(stationCashOutcomeMatchesIntent(configured,{...outcome,totalMinor:151,changeMinor:49},scope),false);
 const result={...outcome,operator:{kind:intent.operatorKind,employeeId:intent.employeeId,sessionId:intent.originalSessionId}};
 assert.equal(stationCashCompletionMatchesIntent(configured,result),true);
 assert.equal(stationCashCompletionMatchesIntent(configured,{...result,totalMinor:151,changeMinor:49}),false);
});
