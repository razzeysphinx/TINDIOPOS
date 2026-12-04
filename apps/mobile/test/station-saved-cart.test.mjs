import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { LOCAL_MIGRATIONS } from "../src/db/schema.ts";
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
 if(specifier==="./station-delivery-custody"&&(context.parentURL?.endsWith("/station-cash-custody.ts")||context.parentURL?.endsWith("/station-pay-in-store.ts")))return {shortCircuit:true,url:new URL("./station-delivery-custody.ts",context.parentURL).href};
 if(specifier==="../../db/database"&&context.parentURL?.endsWith("/station-delivery-custody.ts"))return {shortCircuit:true,url:"data:text/javascript,export async function getTindioDatabase(){return globalThis.savedCartDatabase;}"};

  if (context.parentURL?.endsWith("/station-cash-custody.ts")) {
    if (specifier === "../../db/database") return { shortCircuit: true,
      url: "data:text/javascript,export async function getTindioDatabase(){return globalThis.savedCartDatabase;}" };
    if (specifier === "./station-cash-recovery") return { shortCircuit: true,
      url: new URL("./station-cash-recovery.ts", context.parentURL).href };
  }
  return nextResolve(specifier, context);
} });
const { saveStationCart, loadStationCart, loadStationCartState, assertStationCartAccess, prepareStationCashIntent,
  completeStationCashIntent, acknowledgeStationCashIntent } = await import("../src/features/station/station-cash-custody.ts");
hooks.deregister();
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;

test("saved cart ownership, binding, discard and payment reservation remain atomic", async () => {
  const database = new DatabaseSync(":memory:");
  for (const migration of LOCAL_MIGRATIONS) {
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
  globalThis.savedCartDatabase = adapter;
  const identity = { organizationId: uuid(1), credential: { deviceId: uuid(2) } };
  const station = { storeId: uuid(3), registerId: uuid(4) };
  const grant = { sessionId: uuid(5), operator: { kind: "INDIVIDUAL_OPERATOR", employeeId: uuid(6) } };
  const other = { ...grant, operator: { ...grant.operator, employeeId: uuid(7) } };
  const item = { productId: uuid(8), variantId: null, name: "Item", sku: null, unit: "each", priceMinor: 100, quantity: 1 };
  const payload = { idempotencyKey: uuid(9), items: [{ productId: uuid(8), variantId: null, quantity: 1 }],
    cash: { paymentMethodId: uuid(10), tenderedMinor: 200 } };
  try {
    await saveStationCart(identity, station, grant, [item]);
    assert.deepEqual(await loadStationCart(identity, grant, station), [item]);
    await assert.rejects(assertStationCartAccess(identity, station, other.operator));
    await assert.rejects(saveStationCart(identity, station, other, []));
    await assert.rejects(loadStationCart(identity, grant, { ...station, registerId: uuid(20) }));
    await assert.rejects(prepareStationCashIntent(identity, station, grant, { ...payload,
      items: [{ ...payload.items[0], quantity: 2 }] }, "PHP"));
    await prepareStationCashIntent(identity, station, grant, payload, "PHP");
    await assert.rejects(saveStationCart(identity, station, grant, []));
    await assert.rejects(saveStationCart(identity, station, grant, [{ ...item, quantity: 2 }]));
    assert.deepEqual(await loadStationCart(identity, grant, station), [item]);
    await completeStationCashIntent(identity, uuid(9), { ok: true, saleId: uuid(11), receiptId: uuid(12),
      receiptNumber: 1, totalMinor: 100, changeMinor: 100, wasReplayed: false,
      operator: { ...grant.operator, sessionId: grant.sessionId } });
    assert.deepEqual(await loadStationCart(identity, grant, station), []);
    await assert.rejects(saveStationCart(identity, station, grant, [item]));
    await acknowledgeStationCashIntent(identity, grant, uuid(9));
    await saveStationCart(identity, station, grant, [item]);
    await saveStationCart(identity, station, grant, []);
    await assert.rejects(prepareStationCashIntent(identity, station, grant,
      { ...payload, idempotencyKey: uuid(13) }, "PHP"));
    assert.deepEqual(await loadStationCart(identity, grant, station), []);
    const pricing={discountId:uuid(40),taxRateId:uuid(41)};
    await saveStationCart(identity,station,grant,[item],pricing);
    assert.deepEqual(await loadStationCartState(identity,grant,station),{items:[item],pricing});
    const priced={...payload,idempotencyKey:uuid(42),configurationVersion:3,pricing,expectedTotalMinor:100};
    await assert.rejects(prepareStationCashIntent(identity,station,grant,{...priced,pricing:{...pricing,discountId:null}},'PHP'));
    await assert.rejects(prepareStationCashIntent(identity,station,grant,{...priced,pricing:{...pricing,taxRateId:null}},'PHP'));
    await saveStationCart(identity,station,grant,[]);
    const option=uuid(30);const configured={...item,isVariablePrice:true,allowFractionalQuantity:true,unitPriceMinor:250,quantity:1.5,modifierOptionIds:[option],modifiers:[{id:option,name:'Extra',priceMinor:25}]};
    await saveStationCart(identity,station,grant,[configured]);
    const checkout={...payload,idempotencyKey:uuid(31),configurationVersion:2,expectedTotalMinor:413,items:[{productId:item.productId,variantId:null,quantity:1.5,unitPriceMinor:250,modifierOptionIds:[option]}],cash:{...payload.cash,tenderedMinor:500}};
    await assert.rejects(prepareStationCashIntent(identity,station,grant,{...checkout,items:[{...checkout.items[0],unitPriceMinor:251}]},'PHP'));
    await assert.rejects(prepareStationCashIntent(identity,station,grant,{...checkout,items:[{...checkout.items[0],modifierOptionIds:[]}]},'PHP'));
    await prepareStationCashIntent(identity,station,grant,checkout,'PHP');
    assert.deepEqual(await loadStationCart(identity,grant,station),[configured]);
  } finally { database.close(); delete globalThis.savedCartDatabase; }
});
