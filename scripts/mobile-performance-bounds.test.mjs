import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";

function load(file, dependencies = {}) {
  const exports = {};
  const output = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const require = (name) => {
    assert.ok(Object.hasOwn(dependencies, name), `Unmapped dependency ${name}`);
    return dependencies[name];
  };
  vm.runInThisContext(`(function(require,exports){${output}\n})`, { filename: file })(require, exports);
  return exports;
}
const schema = load("apps/mobile/src/db/schema.ts");
const policy = load("apps/mobile/src/features/outbox/sync-policy.ts");
const now = "2026-12-04T00:00:00.000Z";

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("PRAGMA foreign_keys=ON");
  for (const migration of schema.LOCAL_MIGRATIONS.filter((m) => m.version <= 21)) {
    if (migration.version === 5) db.exec("ALTER TABLE outbox_events ADD COLUMN device_sequence INTEGER");
    db.exec(migration.sql);
  }
  let hydrated = 0;
  const adapter = {
    async getAllAsync(sql, ...args) { const rows = db.prepare(sql).all(...args); hydrated += rows.length; return rows; },
    async getFirstAsync(sql, ...args) { return db.prepare(sql).get(...args) ?? null; },
    async runAsync(sql, ...args) { return db.prepare(sql).run(...args); },
  };
  const outbox = load("apps/mobile/src/db/outbox.ts", {
    "./database": { getTindioDatabase: async () => adapter },
    "./device-sync-state": {},
  });
  const insert = db.prepare("INSERT INTO outbox_events(event_id,organization_id,store_id,register_id,device_id,shift_id,operation_type,idempotency_key,local_reference,payload_json,snapshot_json,state,created_at,updated_at,device_sequence,next_retry_at) VALUES(?,?,?,'register',?,'shift','SALE_COMPLETED',?,?,?,? ,?,?,?, ?,?)");
  function seed(sequence, { organizationId = "org", deviceId = "device", state = "LOCAL_PENDING", nextRetryAt = null, corrupt = false } = {}) {
    const id = `${organizationId}:${deviceId}:${sequence}`;
    insert.run(id, organizationId, "store", deviceId, id, id, corrupt ? "{" : '{"offline":{}}', '{"version":2,"currencyCode":"PHP","itemCount":1,"totalMinor":100}', state, now, now, sequence, nextRetryAt);
    return id;
  }
  return { db, outbox, seed, adapter, hydrated: () => hydrated };
}

// Catches loading all queue payloads then slicing in JS, and lost scope/order.
test("bounded outbox reads hydrate only five FIFO rows while full-list callers retain all rows", async (t) => {
  const f = fixture(t);
  for (let i = 20; i >= 1; i--) f.seed(i);
  f.seed(1, { deviceId: "other-device", corrupt: true });
  f.seed(1, { organizationId: "other-org", corrupt: true });
  const rows = await f.outbox.listUnresolvedOutboxEvents("org", "device", 5);
  assert.equal(f.hydrated(), 5);
  assert.deepEqual(rows.map((row) => row.deviceSequence), [1, 2, 3, 4, 5]);
  assert.equal((await f.outbox.listUnresolvedOutboxEvents("org", "device")).length, 20);
});

test("invalid bounded limits cannot accidentally request an unbounded queue", async (t) => {
  const f = fixture(t);
  f.seed(1);
  for (const limit of [0, -1, 1.5, NaN, Infinity]) {
    await assert.rejects(f.outbox.listUnresolvedOutboxEvents("org", "device", limit), RangeError);
  }
});

// Catches incorrectly filtering blockers out in SQL to fill a ready batch.
test("bounded FIFO retains state and future-retry blockers and sequence gaps", async (t) => {
  const f = fixture(t);
  f.seed(1); f.seed(2); f.seed(4); f.seed(5); f.seed(6); f.seed(7);
  let rows = await f.outbox.listUnresolvedOutboxEvents("org", "device", 5);
  assert.deepEqual(policy.selectOrderedOutboxBatch(rows, now, 5).map((row) => row.deviceSequence), [1, 2]);
  for (const state of ["FAILED", "CONFLICT", "SYNCING"]) {
    f.db.prepare("UPDATE outbox_events SET state=? WHERE device_sequence=1").run(state);
    rows = await f.outbox.listUnresolvedOutboxEvents("org", "device", 5);
    assert.equal(rows[0].state, state);
    assert.deepEqual(policy.selectOrderedOutboxBatch(rows, now, 5), []);
  }
  f.db.prepare("UPDATE outbox_events SET state='LOCAL_PENDING',next_retry_at='2026-12-05T00:00:00.000Z' WHERE device_sequence=1").run();
  rows = await f.outbox.listUnresolvedOutboxEvents("org", "device", 5);
  assert.deepEqual(policy.selectOrderedOutboxBatch(rows, now, 5), []);
});

test("corrupt FIFO head throws and corruption beyond the bounded page remains for later review", async (t) => {
  const f = fixture(t);
  for (let i = 1; i <= 5; i++) f.seed(i);
  f.seed(6, { corrupt: true });
  assert.equal((await f.outbox.listUnresolvedOutboxEvents("org", "device", 5)).length, 5);
  await assert.rejects(f.outbox.listUnresolvedOutboxEvents("org", "device"), /OUTBOX_ROW_CORRUPT/);
  f.db.prepare("UPDATE outbox_events SET payload_json='{' WHERE device_sequence=1").run();
  await assert.rejects(f.outbox.listUnresolvedOutboxEvents("org", "device", 5), /OUTBOX_ROW_CORRUPT/);
});

// Executes the real coordinator up to its future-retry stopping boundary.
test("sync coordinator requests only its five-row page before a blocked FIFO head", async (t) => {
  const f = fixture(t);
  f.seed(1, { nextRetryAt: "9999-12-31T00:00:00.000Z" });
  for (let i = 2; i <= 20; i++) f.seed(i);
  const coordinator = load("apps/mobile/src/features/outbox/outbox-sync.ts", {
    "@tindio/contracts/station-connectivity": {},
    "../../db/outbox": f.outbox,
    "../../db/device-sync-state": {},
    "../../lib/tindio-api": {},
    "../device/device-store": { loadMobileDeviceIdentity: async () => ({ credential: { deviceId: "device" }, binding: { storeId: "store", registerId: "register" } }) },
    "../station/station-api": {},
    "../station/station-outage-event": {},
    "../station/station-outage-store": {},
    "../performance/performance-metrics": { recordRecoveryRun: () => {} },
    "./checkpoint-sync": {},
    "./retry-policy": {},
    "./single-flight": load("apps/mobile/src/features/outbox/single-flight.ts"),
    "./sync-policy": policy,
    "./outbox-types": {},
  });
  const result = await coordinator.syncOutboxBatches("org");
  assert.deepEqual(result, { completed: 0, batches: 0, stopped: true });
  // Five event rows and one aggregate state row; summary preserves queue size.
  assert.equal(f.hydrated(), 6);
  assert.equal((await f.outbox.getOutboxSummary("org")).pending, 20);
});

// Catches a missing/nonselective migration and any catalog/custody data rewrite.
test("schema upgrade adds selective product lookup without changing installed data", (t) => {
  const f = fixture(t);
  f.seed(1);
  f.db.exec("INSERT INTO local_receipts(event_id,organization_id,store_id,register_id,local_reference,snapshot_version,snapshot_json,created_at) SELECT event_id,organization_id,store_id,register_id,local_reference,2,snapshot_json,created_at FROM outbox_events");
  f.db.exec("INSERT INTO device_sync_state VALUES('org','device',2,0,NULL,NULL); INSERT INTO sync_cursors(organization_id,device_id,store_id,pull_cursor) VALUES('org','device','store',42)");
  f.db.exec("INSERT INTO catalog_items(organization_id,store_id,item_key,product_id,product_name,price_minor,unit,is_variable_price,allow_fractional_quantity,has_modifiers,payload_json,captured_at) VALUES('org','store','p:simple','p','Product',100,'each',0,0,0,'{\"productId\":\"p\"}','captured')");
  const tables = ["catalog_items", "outbox_events", "local_receipts", "device_sync_state", "sync_cursors"];
  const before = tables.map((table) => f.db.prepare(`SELECT * FROM ${table}`).all());
  const migrations = schema.LOCAL_MIGRATIONS.filter((m) => m.version > 21);
  assert.equal(migrations.length, 1);
  for (const migration of migrations) { f.db.exec(migration.sql); f.db.exec(migration.sql); }
  assert.deepEqual(tables.map((table) => f.db.prepare(`SELECT * FROM ${table}`).all()), before);
  assert.equal(schema.TINDIO_LOCAL_SCHEMA_VERSION, 22);
  const plan = f.db.prepare("EXPLAIN QUERY PLAN DELETE FROM catalog_items WHERE organization_id=? AND store_id=? AND product_id=?").all("org", "store", "p");
  assert.ok(plan.some((row) => row.detail.includes("product_id=?")), JSON.stringify(plan));
  // Additive index permits old readers/writers; rollback drops only this index.
  f.db.exec("DROP INDEX idx_catalog_product_id");
  assert.deepEqual(tables.map((table) => f.db.prepare(`SELECT * FROM ${table}`).all()), before);
});
