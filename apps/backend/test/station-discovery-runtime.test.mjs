import assert from "node:assert/strict";
import { test } from "node:test";

import { createStationCashCheckoutDependencies, createStationDiscoveryDependencies,
  createStationReceiptDependencies } from "../dist/src/pos/station-discovery-runtime.js";

test("station RPC uses a parameterized query under the dedicated database role", async () => {
  let seen;
  const dependencies = createStationDiscoveryDependencies({
    connectionString: "postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    createRequestId: () => "request-id",
    pool: { query: async (sql, params) => {
      seen = { sql, params };
      return { rows: [{ result: { ok: false, reason: "STATION_BINDING_INVALID" } }] };
    } },
  });
  const result = await dependencies.rpc("get_pos_station_bootstrap_v1", { target_secret: "sensitive" });
  assert.deepEqual(result, { ok: false, reason: "STATION_BINDING_INVALID" });
  assert.equal(seen.sql, "select public.get_pos_station_bootstrap_v1($1::uuid,$2::uuid,$3::text,$4::text) as result");
  assert.deepEqual(seen.params, [undefined, undefined, "sensitive", undefined]);
  assert.equal(seen.sql.includes("sensitive"), false);
});

test("station runtime rejects owner credentials and non-TLS connections", () => {
  const create = (connectionString) => createStationDiscoveryDependencies({
    connectionString, createRequestId: () => "request-id", pool: { query: async () => ({ rows: [] }) },
  });
  assert.throws(() => create("postgresql://neondb_owner:password@ep-example.neon.tech/neondb?sslmode=require"));
  assert.throws(() => create("postgresql://tindio_station_api:password@ep-example.neon.tech/neondb"));
});

test("unlock RPC keeps PIN in parameters and selects a fixed function", async () => {
  let seen;
  const dependencies = createStationDiscoveryDependencies({
    connectionString: "postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    createRequestId: () => "request-id",
    pool: { query: async (sql, params) => {
      seen = { sql, params };
      return { rows: [{ result: { ok: false, reason: "PIN_INVALID" } }] };
    } },
  });
  await dependencies.rpc("unlock_pos_station_employee_v1", {
    target_organization_id: "org", target_device_id: "device",
    target_secret: "secret", target_app_version: "app",
    target_employee_id: "employee", target_pin: "123456",
  });
  assert.equal(seen.sql, "select public.unlock_pos_station_employee_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text) as result");
  assert.deepEqual(seen.params, ["org", "device", "secret", "app", "employee", "123456"]);
  assert.equal(seen.sql.includes("123456"), false);
});

test("session lifecycle RPCs bind station and session with fixed SQL", async () => {
  const calls = [];
  const dependencies = createStationDiscoveryDependencies({
    connectionString: "postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    createRequestId: () => "request-id",
    pool: { query: async (sql, params) => {
      calls.push({ sql, params });
      return { rows: [{ result: { ok: true } }] };
    } },
  });
  const base = { target_organization_id: "org", target_device_id: "device",
    target_secret: "secret", target_app_version: "app", target_session_id: "session" };
  await dependencies.rpc("validate_pos_operator_session_v1", base);
  await dependencies.rpc("end_pos_operator_session_v1", {
    ...base, target_action: "REVOKE", target_reason: "DEVICE_SECURITY",
  });
  assert.equal(calls[0].sql, "select public.validate_pos_operator_session_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid) as result");
  assert.deepEqual(calls[0].params, ["org", "device", "secret", "app", "session"]);
  assert.equal(calls[1].sql, "select public.end_pos_operator_session_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text,$7::text) as result");
  assert.deepEqual(calls[1].params, ["org", "device", "secret", "app", "session", "REVOKE", "DEVICE_SECURITY"]);
});

test("offline manifest preparation binds session and generated IDs as parameters", async () => {
  let seen;
  const dependencies = createStationDiscoveryDependencies({
    connectionString: "postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    createRequestId: () => "request-id",
    pool: { query: async (sql, params) => {
      seen = { sql, params };
      return { rows: [{ result: { ok: false, reason: "OFFLINE_UNLOCK_UNAVAILABLE" } }] };
    } },
  });
  await dependencies.rpc("prepare_pos_station_offline_manifest_v1", {
    target_organization_id: "org", target_device_id: "device",
    target_secret: "secret", target_app_version: "app",
    target_session_id: "session", target_manifest_id: "manifest",
    target_verifier_id: "verifier",
  });
  assert.equal(seen.sql,
    "select public.prepare_pos_station_offline_manifest_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid,$7::uuid) as result");
  assert.deepEqual(seen.params,
    ["org", "device", "secret", "app", "session", "manifest", "verifier"]);
  assert.equal(seen.sql.includes("secret"), false);

  await dependencies.rpc("revalidate_pos_station_offline_manifest_v1", {
    target_organization_id: "org", target_device_id: "device",
    target_secret: "secret", target_app_version: "app",
    target_manifest_id: "manifest", target_verifier_id: "verifier",
  });
  assert.equal(seen.sql,
    "select public.revalidate_pos_station_offline_manifest_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid) as result");
  assert.deepEqual(seen.params,
    ["org", "device", "secret", "app", "manifest", "verifier"]);
});

test("station cash runtime sends cart JSON and secrets only as parameters", async () => {
  let seen;
  const dependencies = createStationCashCheckoutDependencies({
    connectionString: "postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    signingKeyHex: "ab".repeat(32), createRequestId: () => "request-id",
    pool: { query: async (sql, params) => {
      seen = { sql, params };
      return { rows: [{ result: { ok: false, reason: "SHIFT_CLOSED" } }] };
    } },
  });
  const items = [{ product_id: "product", variant_id: null, quantity: 2 }];
  const result = await dependencies.checkout({
    target_organization_id: "org", target_store_id: "store",
    target_register_id: "register", target_device_id: "device",
    target_secret: "sensitive", target_app_version: "1.0.0",
    target_session_id: "session", target_idempotency_key: "key",
    target_items: items, target_cash_method_id: "cash",
    target_tendered_minor: 250,
  });
  assert.deepEqual(result, { ok: false, reason: "SHIFT_CLOSED" });
  assert.match(seen.sql, /^select public\.checkout_pos_station_cash_v1\(/);
  assert.equal(seen.sql.includes("sensitive"), false);
  assert.deepEqual(seen.params, ["org", "store", "register", "device",
    "sensitive", "1.0.0", "session", "key", JSON.stringify(items), "cash", 250]);
});

test("station receipt runtime binds all scope and secret fields as parameters", async () => {
  let seen;
  const dependencies = createStationReceiptDependencies({
    connectionString: "postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    signingKeyHex: "ab".repeat(32), createRequestId: () => "request-id",
    pool: { query: async (sql, params) => {
      seen = { sql, params };
      return { rows: [{ result: { ok: false, reason: "OPERATOR_UNAUTHORIZED" } }] };
    } },
  });
  const result = await dependencies.loadReceipt({
    target_organization_id: "org", target_device_id: "device",
    target_secret: "sensitive", target_app_version: "1.0.0",
    target_session_id: "session", target_receipt_id: "receipt",
  });
  assert.deepEqual(result, { ok: false, reason: "OPERATOR_UNAUTHORIZED" });
  assert.equal(seen.sql,
    "select public.get_pos_station_receipt_detail_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid) as result");
  assert.equal(seen.sql.includes("sensitive"), false);
  assert.deepEqual(seen.params, ["org", "device", "sensitive", "1.0.0", "session", "receipt"]);
});

test("PIN-only lookup stays in fixed parameterized SQL under the station role", async () => {
 let seen;const d=createStationDiscoveryDependencies({connectionString:"postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",createRequestId:()=>"request-id",pool:{query:async(sql,params)=>{seen={sql,params};return {rows:[{result:{ok:false,reason:"PIN_INVALID"}}]};}}});
 await d.rpc("unlock_pos_station_pin_v1",{target_organization_id:"org",target_device_id:"device",target_secret:"secret",target_app_version:"app",target_pin:"1234"});
 assert.equal(seen.sql,"select public.unlock_pos_station_pin_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::text) as result");
 assert.deepEqual(seen.params,["org","device","secret","app","1234"]);assert.equal(seen.sql.includes("1234"),false);
});
