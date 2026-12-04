import assert from "node:assert/strict";
import test from "node:test";
import { NeonPostgrestClient } from "@neondatabase/postgrest-js";
import { createAccountFetch } from "../dist/src/database/account-fetch.js";

const base = "https://ep-test.apirest.c-7.us-east-2.aws.neon.tech/testdb/rest/v1";
function fixture(rows = []) {
  const queries = [], tokens = [];
  const run = async (token, work) => {
    tokens.push(token);
    return work({ query: async (sql, values) => { queries.push({ sql, values }); return { rows }; } });
  };
  const fetch = createAccountFetch({ token: "verified-by-runner", dataApiUrl: base, run });
  const client = new NeonPostgrestClient({ dataApiUrl: base, options: { global: { fetch } } });
  return { client, fetch, queries, tokens };
}

test("SDK account RPC uses the fixed token and parameter-bound named arguments", async () => {
  const f = fixture([{ value: { ok: true } }]);
  const command = JSON.stringify({ action: "review" });
  const result = await f.client.rpc("account_access_v1", { target_command: command });
  assert.equal(result.error, null); assert.deepEqual(result.data, { ok: true });
  assert.deepEqual(f.tokens, ["verified-by-runner"]);
  assert.match(f.queries[0].sql, /public\."account_access_v1"\("target_command" => \$1::text\)/);
  assert.deepEqual(f.queries[0].values, [command]);
});

test("SDK membership filters and ordering remain bound and preserve the response", async () => {
  const f = fixture([{ id: "employee" }]);
  const result = await f.client.from("employees").select("id, organization_id").eq("profile_id", "profile").eq("status", "active").order("created_at", { ascending: true });
  assert.equal(result.error, null); assert.deepEqual(result.data, [{ id: "employee" }]);
  assert.deepEqual(f.queries[0].values, ["profile", "active"]);
  assert.match(f.queries[0].sql, /"profile_id" = \$1/);
  assert.match(f.queries[0].sql, /ORDER BY "created_at" ASC/);
});

test("SDK single and maybeSingle preserve their zero-row semantics", async () => {
  const f = fixture([]);
  const single = await f.client.from("profiles").select("email").eq("id", "profile").single();
  assert.equal(single.error?.code, "PGRST116");
  const optional = await f.client.from("employees").select("id").eq("profile_id", "profile").limit(1).maybeSingle();
  assert.equal(optional.error, null); assert.equal(optional.data, null);
});

test("unsupported resources, arguments, selectors and write requests never reach SQL", async () => {
  const f = fixture();
  for (const [path, init] of [
    ["/rpc/native_account_identity_is_clear_v1", { method: "POST", body: "{}" }],
    ["/rpc/account_access_v1", { method: "POST", body: '{"target_command":"{}","subject":"forged"}' }],
    ["/profiles?select=id;drop%20table%20profiles", {}],
    ["/employees?select=id&status=or.active", {}],
    ["/profiles?select=id", { method: "DELETE" }],
    ["/payments?select=id", {}],
  ]) assert.equal((await f.fetch(base + path, init)).status, 400);
  assert.equal(f.queries.length, 0); assert.equal(f.tokens.length, 0);
});

test("foreign origins and oversized payloads are rejected before execution", async () => {
  const f = fixture();
  assert.equal((await f.fetch("https://other.example/rest/v1/rpc/current_profile_id", { method: "POST", body: "{}" })).status, 400);
  assert.equal((await f.fetch(base + "/rpc/account_access_v1", { method: "POST", body: JSON.stringify({ target_command: "x".repeat(70000) }) })).status, 400);
  assert.equal(f.tokens.length, 0);
});

test("database errors return sanitized status and no SQL details", async () => {
  const fetch = createAccountFetch({ token: "token", dataApiUrl: base, run: async () => { throw Object.assign(new Error("private database details"), { code: "42501" }); } });
  const result = await fetch(base + "/rpc/current_profile_id", { method: "POST", body: "{}" });
  assert.equal(result.status, 403); assert.ok(!(await result.text()).includes("private database details"));
});

test("legacy onboarding preserves the bootstrap RPC's table-shaped response", async () => {
  const f = fixture([{ value: { organization_id: "organization", store_id: "store" } }]);
  const result = await f.client.rpc("bootstrap_organization_v2", { organization_name: "Proof business", store_name: "Main", register_name: "Register", currency_code: "PHP", timezone_name: "Asia/Manila", business_type: "retail" });
  assert.equal(result.error, null);
  assert.deepEqual(result.data, [{ organization_id: "organization", store_id: "store" }]);
});
