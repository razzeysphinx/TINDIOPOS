import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";

import { canSubmitStationCashIntent } from "../src/features/station/station-cash-recovery.ts";
import { LOCAL_MIGRATIONS } from "../src/db/schema.ts";

// Run the production custody loader against real SQLite without loading Expo.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
 if(specifier==="./station-delivery-custody"&&(context.parentURL?.endsWith("/station-cash-custody.ts")||context.parentURL?.endsWith("/station-pay-in-store.ts")))return {shortCircuit:true,url:new URL("./station-delivery-custody.ts",context.parentURL).href};
 if(specifier==="../../db/database"&&context.parentURL?.endsWith("/station-delivery-custody.ts"))return {shortCircuit:true,url:"data:text/javascript,export async function getTindioDatabase(){return globalThis.stationRecoveryTestDatabase;}"};

    if (specifier === "./station-cash-recovery" && context.parentURL?.endsWith("/station-cash-custody.ts")) {
      return { shortCircuit: true, url: new URL("./station-cash-recovery.ts", context.parentURL).href };
    }
    if (specifier === "../../db/database" && context.parentURL?.endsWith("/station-cash-custody.ts")) {
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(
        "export async function getTindioDatabase() { return globalThis.stationRecoveryTestDatabase; }") };
    }
    return nextResolve(specifier, context);
  },
});
const { loadUnresolvedStationCashIntent, completeStationCashIntent, acknowledgeStationCashIntent,
  prepareStationCashIntent, markStationCashIntent, saveStationCart } = await import("../src/features/station/station-cash-custody.ts");
hooks.deregister();

const now = Date.parse("2026-11-28T00:00:00Z");
const grant = {
  sessionId: "original-session", expiresAt: "2026-11-28T00:10:00Z",
  operator: { kind: "INDIVIDUAL_OPERATOR", employeeId: "employee" },
};
const intent = {
  originalSessionId: "original-session", operatorKind: "INDIVIDUAL_OPERATOR",
  employeeId: "employee", state: "UNKNOWN",
};

test("original active session may submit the prepared or unchanged unknown intent", () => {
  for (const state of ["PREPARED", "UNKNOWN"]) {
    assert.equal(canSubmitStationCashIntent({ ...intent, state }, grant, now), true);
  }
});

test("same employee in a replacement session cannot replay the original checkout", () => {
  assert.equal(canSubmitStationCashIntent(intent, { ...grant, sessionId: "replacement-session" }, now), false);
});

test("missing original session fails closed instead of adopting the current session", () => {
  for (const originalSessionId of [null, undefined, ""]) {
    assert.equal(canSubmitStationCashIntent({ ...intent, originalSessionId }, grant, now), false);
  }
});

test("a different employee or operator mode cannot submit even with a matching session ID", () => {
  assert.equal(canSubmitStationCashIntent({ ...intent, employeeId: "other-employee" }, grant, now), false);
  assert.equal(canSubmitStationCashIntent({ ...intent, operatorKind: "SHARED_LOCATION_OPERATOR", employeeId: null }, grant, now), false);
});

test("shared operator replay is bound to its original session too", () => {
  const sharedIntent = { ...intent, operatorKind: "SHARED_LOCATION_OPERATOR", employeeId: null };
  const sharedGrant = { ...grant, operator: { kind: "SHARED_LOCATION_OPERATOR" } };
  assert.equal(canSubmitStationCashIntent(sharedIntent, sharedGrant, now), true);
  assert.equal(canSubmitStationCashIntent(sharedIntent, { ...sharedGrant, sessionId: "replacement" }, now), false);
});

test("expired and malformed grant expiry cannot authorize submission", () => {
  for (const expiresAt of ["2026-11-27T23:59:59Z", "2026-11-28T00:00:00Z", "invalid", ""]) {
    assert.equal(canSubmitStationCashIntent(intent, { ...grant, expiresAt }, now), false);
  }
  assert.equal(canSubmitStationCashIntent(intent, grant, Number.NaN), false);
});

test("in-flight and terminal intents cannot be resubmitted", () => {
  for (const state of ["SUBMITTING", "COMPLETED", "CANCELLED"]) {
    assert.equal(canSubmitStationCashIntent({ ...intent, state }, grant, now), false);
  }
});

test("saved checkout reload retains the original session and key across a replacement unlock", async () => {
  const database = new DatabaseSync(":memory:");
  globalThis.stationRecoveryTestDatabase = {
    async runAsync(sql, ...params) { return database.prepare(sql).run(...params); },
    async getFirstAsync(sql, ...params) { return database.prepare(sql).get(...params); },
  };
  try {
    for (const migration of LOCAL_MIGRATIONS) {
      if (migration.version === 5) database.exec("ALTER TABLE outbox_events ADD COLUMN device_sequence INTEGER");
      database.exec(migration.sql);
    }
    const payload = { idempotencyKey: "original-key", items: [{ productId: "product", quantity: 1 }],
      cash: { paymentMethodId: "cash", tenderedMinor: 100 } };
    database.prepare(`INSERT INTO station_cash_checkout_intents
      (organization_id,device_id,idempotency_key,store_id,register_id,operator_kind,employee_id,
       operator_session_id,payload_json,state,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run("org", "device", "original-key", "store", "register",
      "INDIVIDUAL_OPERATOR", "employee", "original-session", JSON.stringify(payload), "SUBMITTING", "now", "now");
    const saved = await loadUnresolvedStationCashIntent({ organizationId: "org", credential: { deviceId: "device" } });
    assert.equal(saved.originalSessionId, "original-session");
    assert.equal(saved.storeId, "store");
    assert.equal(saved.registerId, "register");
    assert.equal(saved.idempotencyKey, "original-key");
    assert.equal(saved.state, "UNKNOWN");
    assert.deepEqual(saved.payload, payload);
    assert.equal(canSubmitStationCashIntent(saved, grant, now), true);
    assert.equal(canSubmitStationCashIntent(saved, { ...grant, sessionId: "replacement-session" }, now), false);
    assert.equal(database.prepare("SELECT operator_session_id FROM station_cash_checkout_intents").get().operator_session_id, "original-session");
  } finally {
    database.close();
    delete globalThis.stationRecoveryTestDatabase;
  }
});

function custodyDatabase(version = 18) {
  const database = new DatabaseSync(":memory:");
  for (const migration of LOCAL_MIGRATIONS.filter(row => row.version <= version)) {
    if (migration.version === 5) database.exec("ALTER TABLE outbox_events ADD COLUMN device_sequence INTEGER");
    database.exec(migration.sql);
  }
  const adapter = {
    async runAsync(sql, ...params) { return database.prepare(sql).run(...params); },
    async getFirstAsync(sql, ...params) { return database.prepare(sql).get(...params); },
    async withExclusiveTransactionAsync(operation) {
      database.exec("BEGIN IMMEDIATE");
      try { await operation(adapter); database.exec("COMMIT"); }
      catch (error) { database.exec("ROLLBACK"); throw error; }
    },
  };
  globalThis.stationRecoveryTestDatabase = adapter;
  database.prepare(`INSERT INTO station_cash_drafts
    (organization_id,device_id,store_id,register_id,operator_kind,employee_id,items_json,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(uuid(1), uuid(2), uuid(3), uuid(4), "INDIVIDUAL_OPERATOR", uuid(6),
      JSON.stringify([{ productId: uuid(8), variantId: null, name: "Item", sku: null, unit: "each", priceMinor: 150, quantity: 1 }]), "now");
  return database;
}
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const custodyIdentity = { organizationId: uuid(1), credential: { deviceId: uuid(2) } };
const custodyStation = { storeId: uuid(3), registerId: uuid(4) };
const custodyGrant = { ...grant, sessionId: uuid(5), operator: { kind: "INDIVIDUAL_OPERATOR", employeeId: uuid(6) } };
const custodyPayload = { idempotencyKey: uuid(7), items: [{ productId: uuid(8), variantId: null, quantity: 1 }],
  cash: { paymentMethodId: uuid(9), tenderedMinor: 200 } };
const custodyCompletion = { ok: true, saleId: uuid(10), receiptId: uuid(11), receiptNumber: 1,
  totalMinor: 150, changeMinor: 50, wasReplayed: false,
  operator: { kind: "INDIVIDUAL_OPERATOR", employeeId: uuid(6), sessionId: uuid(5) } };

test("completed receipt persists across reload, blocks preparation and retains history after acknowledgement", async () => {
  const database = custodyDatabase();
  try {
    await prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant, custodyPayload);
    await completeStationCashIntent(custodyIdentity, custodyPayload.idempotencyKey, custodyCompletion);
    const saved = await loadUnresolvedStationCashIntent(custodyIdentity);
    assert.equal(saved.state, "COMPLETED");
    assert.equal(saved.completion.receiptId, custodyCompletion.receiptId);
    await assert.rejects(prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant,
      { ...custodyPayload, idempotencyKey: uuid(12) }), /Resolve the previous checkout/);
    await acknowledgeStationCashIntent(custodyIdentity, custodyGrant, custodyPayload.idempotencyKey);
    assert.equal(await loadUnresolvedStationCashIntent(custodyIdentity), null);
    const history = database.prepare("SELECT state,result_json,acknowledged_at FROM station_cash_checkout_intents").get();
    assert.equal(history.state, "COMPLETED");
    assert.deepEqual(JSON.parse(history.result_json), custodyCompletion);
    assert.ok(history.acknowledged_at);
    await saveStationCart(custodyIdentity, custodyStation, custodyGrant,
      [{ productId: uuid(8), variantId: null, name: "Item", sku: null, unit: "each", priceMinor: 150, quantity: 1 }]);
    await prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant,
      { ...custodyPayload, idempotencyKey: uuid(12) });
    assert.equal(database.prepare("SELECT count(*) AS count FROM station_cash_checkout_intents").get().count, 2);
  } finally { database.close(); delete globalThis.stationRecoveryTestDatabase; }
});

test("unknown and wrong-operator checkouts cannot be acknowledged", async () => {
  const database = custodyDatabase();
  try {
    await prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant, custodyPayload);
    await assert.rejects(acknowledgeStationCashIntent(custodyIdentity, custodyGrant, custodyPayload.idempotencyKey));
    await completeStationCashIntent(custodyIdentity, custodyPayload.idempotencyKey, custodyCompletion);
    await assert.rejects(acknowledgeStationCashIntent(custodyIdentity,
      { ...custodyGrant, operator: { ...custodyGrant.operator, employeeId: uuid(20) } }, custodyPayload.idempotencyKey));
    assert.equal((await loadUnresolvedStationCashIntent(custodyIdentity)).state, "COMPLETED");
  } finally { database.close(); delete globalThis.stationRecoveryTestDatabase; }
});

test("a delayed duplicate completion cannot delete the next draft after acknowledgement", async () => {
  const database = custodyDatabase();
  try {
    await prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant, custodyPayload);
    await completeStationCashIntent(custodyIdentity, uuid(7), custodyCompletion);
    await acknowledgeStationCashIntent(custodyIdentity, custodyGrant, uuid(7));
    database.prepare(`INSERT INTO station_cash_drafts
      (organization_id,device_id,store_id,register_id,operator_kind,employee_id,items_json,updated_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(uuid(1), uuid(2), uuid(3), uuid(4), "INDIVIDUAL_OPERATOR", uuid(6), "[1]", "now");
    await completeStationCashIntent(custodyIdentity, uuid(7), custodyCompletion);
    assert.equal(database.prepare("SELECT items_json FROM station_cash_drafts").get().items_json, "[1]");
  } finally { database.close(); delete globalThis.stationRecoveryTestDatabase; }
});

test("cancelled key persists until acknowledgement and a malformed terminal result fails closed", async () => {
  const database = custodyDatabase();
  try {
    await prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant, custodyPayload);
    const cancelled = { ok: true, status: "CANCELLED", organizationId: uuid(1), deviceId: uuid(2),
      storeId: uuid(3), registerId: uuid(4), currentOperatorSessionId: uuid(5),
      originalOperatorSessionId: uuid(5), idempotencyKey: uuid(7) };
    await markStationCashIntent(custodyIdentity, uuid(7), "CANCELLED", cancelled);
    assert.equal((await loadUnresolvedStationCashIntent(custodyIdentity)).state, "CANCELLED");
    database.prepare("UPDATE station_cash_checkout_intents SET result_json='{}'").run();
    await assert.rejects(loadUnresolvedStationCashIntent(custodyIdentity), /manual recovery/);
    await assert.rejects(prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant,
      { ...custodyPayload, idempotencyKey: uuid(12) }));
  } finally { database.close(); delete globalThis.stationRecoveryTestDatabase; }
});

test("version 15 preserves historical auto-completed rows and active custody when upgrading version 14", async () => {
  const database = custodyDatabase(14);
  try {
    const insert = database.prepare(`INSERT INTO station_cash_checkout_intents
      (organization_id,device_id,idempotency_key,store_id,register_id,operator_kind,employee_id,
       operator_session_id,payload_json,state,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const [key, state] of [["old-completed", "COMPLETED"], ["old-cancelled", "CANCELLED"], ["active", "UNKNOWN"]]) {
      insert.run("org", "device", key, "store", "register", "INDIVIDUAL_OPERATOR", "employee", "session",
        JSON.stringify({ idempotencyKey: key, items: [] }), state, "created", "updated");
    }
    database.exec(LOCAL_MIGRATIONS.find(row => row.version === 15).sql);
    const rows = database.prepare("SELECT idempotency_key,acknowledged_at FROM station_cash_checkout_intents ORDER BY idempotency_key").all();
    assert.equal(rows.length, 3);
    assert.equal(rows.find(row => row.idempotency_key === "active").acknowledged_at, null);
    assert.equal(rows.find(row => row.idempotency_key === "old-completed").acknowledged_at, "updated");
    assert.equal(rows.find(row => row.idempotency_key === "old-cancelled").acknowledged_at, "updated");
    database.exec(LOCAL_MIGRATIONS.find(row => row.version === 16).sql);
    assert.equal((await loadUnresolvedStationCashIntent({ organizationId: "org", credential: { deviceId: "device" } })).idempotencyKey, "active");
  } finally { database.close(); delete globalThis.stationRecoveryTestDatabase; }
});

test("saved checkout currency survives completion and reload independently of later catalogue values", async () => {
  const database = custodyDatabase();
  try {
    await prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant, custodyPayload, "USD");
    await completeStationCashIntent(custodyIdentity, uuid(7), custodyCompletion);
    const saved = await loadUnresolvedStationCashIntent(custodyIdentity);
    assert.equal(saved.currencyCode, "USD");
    assert.deepEqual(saved.payload, custodyPayload);
  } finally { database.close(); delete globalThis.stationRecoveryTestDatabase; }
});

test("currency migration leaves existing pending records unknown without altering custody", async () => {
  const database = custodyDatabase(15);
  try {
    database.prepare(`INSERT INTO station_cash_checkout_intents
      (organization_id,device_id,idempotency_key,store_id,register_id,operator_kind,employee_id,
       operator_session_id,payload_json,state,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(uuid(1), uuid(2), uuid(7), uuid(3), uuid(4), "INDIVIDUAL_OPERATOR", uuid(6), uuid(5),
        JSON.stringify(custodyPayload), "UNKNOWN", "created", "updated");
    database.exec(LOCAL_MIGRATIONS.find(row => row.version === 16).sql);
    const saved = await loadUnresolvedStationCashIntent(custodyIdentity);
    assert.equal(saved.currencyCode, null);
    assert.deepEqual(saved.payload, custodyPayload);
    assert.equal(saved.originalSessionId, uuid(5));
  } finally { database.close(); delete globalThis.stationRecoveryTestDatabase; }
});

async function rejectStoredResult(result, state) {
  const database = custodyDatabase();
  try {
    await prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant, custodyPayload);
    await markStationCashIntent(custodyIdentity, uuid(7), state, result);
    await assert.rejects(loadUnresolvedStationCashIntent(custodyIdentity), /manual recovery/);
    await assert.rejects(acknowledgeStationCashIntent(custodyIdentity, custodyGrant, uuid(7)), /manual recovery/);
    const saved = database.prepare("SELECT result_json,acknowledged_at FROM station_cash_checkout_intents").get();
    assert.deepEqual(JSON.parse(saved.result_json), result);
    assert.equal(saved.acknowledged_at, null);
  } finally { database.close(); delete globalThis.stationRecoveryTestDatabase; }
}

const storedOutcome = { ok: true, status: "COMPLETED", organizationId: uuid(1), deviceId: uuid(2),
  storeId: uuid(3), registerId: uuid(4), idempotencyKey: uuid(7), originalOperatorSessionId: uuid(5),
  currentOperatorSessionId: uuid(30), operatorKind: "INDIVIDUAL_OPERATOR", employeeId: uuid(6),
  saleId: uuid(10), receiptId: uuid(11), receiptNumber: 1, paymentMethodId: uuid(9),
  tenderedMinor: 200, totalMinor: 150, changeMinor: 50 };

test("schema-valid direct completion mismatches cannot be restored or acknowledged", async () => {
  for (const operator of [{ ...custodyCompletion.operator, sessionId: uuid(40) },
    { ...custodyCompletion.operator, employeeId: uuid(40) },
    { kind: "SHARED_LOCATION_OPERATOR", employeeId: null, sessionId: uuid(5) }]) {
    await rejectStoredResult({ ...custodyCompletion, operator }, "COMPLETED");
  }
  await rejectStoredResult({ ...custodyCompletion, changeMinor: 51 }, "COMPLETED");
});

test("stored recovered completion rechecks scope, original session, actor and payment", async () => {
  for (const field of ["organizationId", "deviceId", "storeId", "registerId", "idempotencyKey",
    "originalOperatorSessionId", "employeeId", "paymentMethodId"]) {
    await rejectStoredResult({ ...storedOutcome, [field]: uuid(40) }, "COMPLETED");
  }
  for (const [field, value] of [["tenderedMinor", 201], ["totalMinor", 151], ["changeMinor", 51]]) {
    await rejectStoredResult({ ...storedOutcome, [field]: value }, "COMPLETED");
  }
});

test("stored cancellation cannot be acknowledged under another sale or station binding", async () => {
  const cancelled = { ok: true, status: "CANCELLED", organizationId: uuid(1), deviceId: uuid(2),
    storeId: uuid(3), registerId: uuid(4), idempotencyKey: uuid(7),
    originalOperatorSessionId: uuid(5), currentOperatorSessionId: uuid(30) };
  for (const field of ["organizationId", "deviceId", "storeId", "registerId", "idempotencyKey", "originalOperatorSessionId"]) {
    await rejectStoredResult({ ...cancelled, [field]: uuid(40) }, "CANCELLED");
  }
});

test("valid recovered completion retains its historical lookup session without requiring a live grant", async () => {
  const database = custodyDatabase();
  try {
    await prepareStationCashIntent(custodyIdentity, custodyStation, custodyGrant, custodyPayload);
    await markStationCashIntent(custodyIdentity, uuid(7), "COMPLETED", storedOutcome);
    assert.equal((await loadUnresolvedStationCashIntent(custodyIdentity)).completion.receiptId, uuid(11));
    await acknowledgeStationCashIntent(custodyIdentity, custodyGrant, uuid(7));
    assert.equal(await loadUnresolvedStationCashIntent(custodyIdentity), null);
  } finally { database.close(); delete globalThis.stationRecoveryTestDatabase; }
});
