import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { LOCAL_MIGRATIONS, TINDIO_LOCAL_SCHEMA_VERSION } from "../src/db/schema.ts";

test("station custody migration applies after existing mobile data", () => {
  const database = new DatabaseSync(":memory:");
  try {
    for (const migration of LOCAL_MIGRATIONS) {
      if (migration.version === 5) database.exec("ALTER TABLE outbox_events ADD COLUMN device_sequence INTEGER");
      if (migration.version === 14) database.prepare(
        "INSERT INTO local_metadata (key,value,updated_at) VALUES ('existing-device','preserved','now')").run();
      database.exec(migration.sql);
    }
    assert.equal(LOCAL_MIGRATIONS.at(-1).version, TINDIO_LOCAL_SCHEMA_VERSION);
    assert.equal(database.prepare("SELECT value FROM local_metadata WHERE key='existing-device'").get().value, "preserved");
    database.prepare(`INSERT INTO station_cash_drafts
      (organization_id,device_id,store_id,register_id,operator_kind,employee_id,items_json,updated_at)
      VALUES (?,?,?,?,?,?,?,?)`).run("org", "device", "store", "register", "INDIVIDUAL_OPERATOR", "employee", "[]", "now");
    database.prepare(`INSERT INTO station_cash_checkout_intents
      (organization_id,device_id,idempotency_key,store_id,register_id,operator_kind,employee_id,
       operator_session_id,payload_json,state,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run("org", "device", "key", "store", "register",
      "INDIVIDUAL_OPERATOR", "employee", "session", "{}", "UNKNOWN", "now", "now");
    assert.equal(database.prepare("SELECT count(*) AS count FROM station_cash_drafts").get().count, 1);
    assert.equal(database.prepare("SELECT count(*) AS count FROM station_cash_checkout_intents WHERE state='UNKNOWN'").get().count, 1);
    assert.throws(() => database.prepare(`INSERT INTO station_cash_checkout_intents
      (organization_id,device_id,idempotency_key,store_id,register_id,operator_kind,employee_id,
       operator_session_id,payload_json,state,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run("org", "device", "other-key", "store", "register",
      "INDIVIDUAL_OPERATOR", "employee", "session", "{}", "PREPARED", "now", "now"));
  } finally { database.close(); }
});
