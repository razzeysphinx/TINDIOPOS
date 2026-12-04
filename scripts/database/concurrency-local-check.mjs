import assert from "node:assert/strict";
import test from "node:test";
import { compileRpc, validateWorkerSql } from "./concurrency-local.mjs";

const routine = { set: false, structured: false, args: [
  { name: "payload", type: "jsonb", json: true },
  { name: "ids", type: "uuid[]", json: false },
  { name: "note", type: "text", json: false },
], defaults: 1 };

test("RPC binding keeps JSON arrays distinct from PostgreSQL arrays and preserves defaults", () => {
  const ids = ["00000000-0000-4000-8000-000000000001"];
  const result = compileRpc("fixture", [routine], { payload: [{ quantity: 2 }], ids });
  assert.deepEqual(result.values, ['[{"quantity":2}]', ids]);
  assert.ok(!result.sql.includes('"note" =>'));
});

test("RPC values stay bound parameters when they contain SQL text", () => {
  const note = "'); drop schema public cascade; --";
  const result = compileRpc("fixture", [routine], { payload: [], ids: [], note });
  assert.equal(result.values[2], note);
  assert.ok(!result.sql.includes(note));
  assert.throws(() => compileRpc("fixture);select 1", [routine], {}), /Invalid RPC name/);
});

test("missing, unknown and ambiguous RPC arguments fail before execution", () => {
  assert.throws(() => compileRpc("fixture", [routine], { payload: [] }), /exactly one/);
  assert.throws(() => compileRpc("fixture", [routine], { payload: [], ids: [], extra: 1 }), /exactly one/);
  assert.throws(() => compileRpc("fixture", [routine, routine], { payload: [], ids: [] }), /exactly one/);
});

test("authenticated fixture statements reject transaction controls and additional statements", () => {
  for (const sql of ["select id from public.stores where id=$1", "insert into public.stores(name) values($1) returning id", "update public.product_store_settings set low_stock_level=$1 where product_id=$2"]) {
    assert.doesNotThrow(() => validateWorkerSql(sql));
  }
  for (const sql of ["set role postgres", "begin", "drop table public.stores", "select 1; set role postgres", "update public.stores set name=$1;"]) {
    assert.throws(() => validateWorkerSql(sql), /single SELECT, INSERT or UPDATE/);
  }
});
