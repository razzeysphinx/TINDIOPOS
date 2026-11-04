// Single-transaction API gate on the one-day TSO-03 proof branch. All fixture
// rows are rolled back, including enrollment, sessions, sales, and receipts.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";

import { handleOwnedDeviceSync } from "../dist/src/pos/device-sync-owned.js";
import { handleOwnedStationDiscovery } from "../dist/src/pos/station-discovery-owned.js";
import { handleOwnedStationUnlock } from "../dist/src/pos/station-unlock-owned.js";
import { handleOwnedStationCashCheckout } from "../dist/src/pos/station-cash-checkout-owned.js";

const url = process.env.TINDIO_TSO_PROOF_DIRECT_URL;
if (!url) throw new Error("Missing proof connection");
const parsed = new URL(url);
if (parsed.hostname !== "ep-crimson-king-b5stve6g.c-7.us-east-2.aws.neon.tech"
  || parsed.pathname !== "/tindio_r6_recovery"
  || decodeURIComponent(parsed.username) !== "tindio_r6_recovery_owner") {
  throw new Error("Wrong proof branch");
}
const client = new pg.Client({ connectionString: url, statement_timeout: 60_000 });
const ids = {
  profile: "15000000-0000-4000-8000-000000000001",
  org: "15000000-0000-4000-8000-000000000002",
  employee: "15000000-0000-4000-8000-000000000003",
  store: "15000000-0000-4000-8000-000000000004",
  register: "15000000-0000-4000-8000-000000000005",
  device: "15000000-0000-4000-8000-000000000006",
  policy: "15000000-0000-4000-8000-000000000007",
  role: "15000000-0000-4000-8000-000000000008",
  product: "15000000-0000-4000-8000-000000000009",
  method: "15000000-0000-4000-8000-000000000010",
  sharedProfile: "15000000-0000-4000-8000-000000000011",
};
const secret = randomBytes(32).toString("hex");
const signingKeyHex = randomBytes(32).toString("hex");
const device = { deviceId: ids.device, secret, appVersion: "1.0.0" };
const stationBase = { protocolVersion: 1, organizationId: ids.org, device };
const apiRequest = (path, body, account = false) => new Request(`https://backend.test${path}`, {
  method: "POST", headers: { "content-type": "application/json",
    ...(account ? { authorization: "Bearer header.payload.signature",
      "x-tindio-organization-id": ids.org } : {}) },
  body: JSON.stringify(body),
});
const execute = async (sql, params) => (await client.query(sql, params)).rows;
const rpc = async (name, args) => {
  const base = [args.target_organization_id, args.target_device_id,
    args.target_secret, args.target_app_version];
  if (name === "get_pos_station_bootstrap_v1") return (await execute(
    "select public.get_pos_station_bootstrap_v1($1,$2,$3,$4) as value", base))[0].value;
  if (name === "list_pos_station_operators_v1") return (await execute(
    "select public.list_pos_station_operators_v1($1,$2,$3,$4,$5) as value",
    [...base, args.target_search]))[0].value;
  if (name === "unlock_pos_station_employee_v1") return (await execute(
    "select public.unlock_pos_station_employee_v1($1,$2,$3,$4,$5,$6) as value",
    [...base, args.target_employee_id, args.target_pin]))[0].value;
  if (name === "unlock_pos_station_shared_v1") return (await execute(
    "select public.unlock_pos_station_shared_v1($1,$2,$3,$4,$5) as value",
    [...base, args.target_pin]))[0].value;
  if (name === "validate_pos_operator_session_v1") return (await execute(
    "select public.validate_pos_operator_session_v1($1,$2,$3,$4,$5) as value",
    [...base, args.target_session_id]))[0].value;
  throw new Error(`Unexpected station RPC: ${name}`);
};
const checkout = async (args) => (await execute(
  "select public.checkout_pos_station_cash_v1($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11) as value",
  [args.target_organization_id, args.target_store_id, args.target_register_id,
    args.target_device_id, args.target_secret, args.target_app_version,
    args.target_session_id, args.target_idempotency_key,
    JSON.stringify(args.target_items), args.target_cash_method_id,
    args.target_tendered_minor]))[0].value;
const stationDeps = { createRequestId: randomUUID, rpc, signingKeyHex, checkout };
const expectOk = async (response, label) => {
  const body = await response.json();
  assert.equal(response.status, 200, `${label}: ${JSON.stringify(body)}`);
  assert.equal(body.ok, true, `${label}: ${JSON.stringify(body)}`);
  return body;
};

await client.connect();
await client.query("begin");
try {
  await execute("insert into public.profiles (id,full_name,email) values ($1,'TSO Unified Owner','tso-unified-20261104@example.test')", [ids.profile]);
  await execute("insert into public.organizations (id,name,created_by) values ($1,'TSO Unified Proof',$2)", [ids.org, ids.profile]);
  await execute("insert into public.employees (id,organization_id,profile_id,employee_number) values ($1,$2,$3,'TSO_UNIFIED')", [ids.employee, ids.org, ids.profile]);
  await execute("insert into public.stores (id,organization_id,name,code) values ($1,$2,'TSO Unified Store','TSO_UNIFIED_STORE')", [ids.store, ids.org]);
  await execute("insert into public.registers (id,organization_id,store_id,name,code) values ($1,$2,$3,'TSO Unified Register','TSO_UNIFIED_REG')", [ids.register, ids.org, ids.store]);
  await execute("insert into private.identity_links (provider,provider_subject,profile_id) values ('supabase',$1,$2)", [ids.profile, ids.profile]);
  await execute("insert into public.roles (id,organization_id,name,code) values ($1,$2,'TSO Unified Role','tso_unified_role')", [ids.role, ids.org]);
  await execute("insert into public.role_permissions (organization_id,role_id,permission_code) select $1,$2,code from public.permissions where code = any($3::text[])",
    [ids.org, ids.role, ["devices.manage", "pos.access", "sales.create", "payments.accept", "shifts.open", "approvals.authorize", "receipts.view"]]);
  await execute("insert into public.employee_roles (organization_id,employee_id,role_id) values ($1,$2,$3)", [ids.org, ids.employee, ids.role]);
  await execute("insert into public.employee_stores (organization_id,employee_id,store_id) values ($1,$2,$3)", [ids.org, ids.employee, ids.store]);
  await execute("insert into public.pos_access_policies (id,organization_id,store_id,access_mode,created_by_employee_id,updated_by_employee_id) values ($1,$2,$3,'INDIVIDUAL_OPERATOR_PIN',$4,$4)", [ids.policy, ids.org, ids.store, ids.employee]);
  await execute("insert into private.employee_pin_credentials (employee_id,pin_hash) values ($1,extensions.crypt('123456',extensions.gen_salt('bf',8)))", [ids.employee]);
  await execute("insert into public.shifts (organization_id,store_id,register_id,opened_by_employee_id) values ($1,$2,$3,$4)", [ids.org, ids.store, ids.register, ids.employee]);
  await execute("insert into public.products (id,organization_id,name,price_minor,track_inventory) values ($1,$2,'TSO Unified Item',100,true)", [ids.product, ids.org]);
  await execute("insert into public.product_store_settings (organization_id,store_id,product_id) values ($1,$2,$3)", [ids.org, ids.store, ids.product]);
  await execute("update public.inventory_levels set quantity=10 where organization_id=$1 and store_id=$2 and product_id=$3", [ids.org, ids.store, ids.product]);
  await execute("insert into public.payment_methods (id,organization_id,name,code,payment_type) values ($1,$2,'TSO Unified Cash','TSO_UNIFIED_CASH','CASH')", [ids.method, ids.org]);
  await execute("insert into public.store_payment_methods (organization_id,store_id,payment_method_id) values ($1,$2,$3)", [ids.org, ids.store, ids.method]);

  await execute("select set_config('request.jwt.claims',$1,true)",
    [JSON.stringify({ sub: ids.profile, role: "authenticated" })]);
  const identityProbe = (await execute("select auth.user_id() as subject, private.current_profile_id() as profile"))[0];
  process.stdout.write(JSON.stringify({ identitySubjectPresent: Boolean(identityProbe.subject),
    profileMapped: identityProbe.profile === ids.profile }) + "\n");
  await client.query("set local role tindio_authenticated");
  const accountDeps = {
    verifyClaims: async () => ({ data: { claims: { sub: ids.profile } }, error: null }),
    loadCore: async () => ({ data: (await execute(
      "select public.get_pos_bootstrap_core_v2($1) as value", [ids.org]))[0].value,
      error: null }),
    rpc: async (_token, name, args) => {
      if (name !== "register_pos_device") throw new Error(`Unexpected account RPC: ${name}`);
      const data = await execute("select * from public.register_pos_device($1,$2,$3,$4,$5,$6,$7)",
        [args.target_organization_id, args.target_store_id, args.target_register_id,
          args.target_device_id, args.target_name, args.target_app_version,
          args.target_secret]);
      return { data: data.map((row) => ({ ...row,
        last_seen_at: row.last_seen_at?.toISOString() })), error: null };
    },
  };
  const enrolled = await expectOk(await handleOwnedDeviceSync(apiRequest(
    "/api/pos/v2/device/enroll", { storeId: ids.store, registerId: ids.register,
      deviceId: ids.device, name: "TSO Unified Station", appVersion: "1.0.0",
      secret }, true), "enroll", accountDeps), "enroll");
  assert.equal(enrolled.device.deviceId, ids.device);
  await client.query("set local role tindio_r6_recovery_owner");

  const bootstrap = await expectOk(await handleOwnedStationDiscovery(apiRequest(
    "/api/pos/v2/station/bootstrap", stationBase), "bootstrap", stationDeps), "bootstrap");
  assert.equal(bootstrap.registerId, ids.register);
  const wrongScope = await handleOwnedStationDiscovery(apiRequest(
    "/api/pos/v2/station/bootstrap", { ...stationBase,
      organizationId: "15000000-0000-4000-8000-000000000099" }), "bootstrap", stationDeps);
  assert.equal(wrongScope.status, 403);
  assert.equal((await wrongScope.json()).reason, "STATION_BINDING_INVALID");

  const employeeUnlock = await expectOk(await handleOwnedStationUnlock(apiRequest(
    "/api/pos/v2/station/unlock/employee", { ...stationBase,
      employeeId: ids.employee, pin: "123456" }), "employee", stationDeps), "employee unlock");
  const makeCheckout = (grant, key) => apiRequest("/api/pos/v2/station/checkout/cash",
    { ...stationBase, grant, checkout: { idempotencyKey: key,
      items: [{ productId: ids.product, variantId: null, quantity: 1 }],
      cash: { paymentMethodId: ids.method, tenderedMinor: 100 } } });
  const individualSale = await expectOk(await handleOwnedStationCashCheckout(
    makeCheckout(employeeUnlock.grant, randomUUID()), stationDeps), "individual sale");
  assert.equal(individualSale.operator.employeeId, ids.employee);
  assert.equal(individualSale.operator.sessionId, employeeUnlock.sessionId);

  await client.query("set local role tindio_r6_recovery_owner");
  await execute("insert into public.pos_shared_permission_profiles (id,organization_id,name,permission_codes,created_by_employee_id,updated_by_employee_id) values ($1,$2,'TSO Shared',array['pos.access','sales.create','payments.accept']::text[],$3,$3)", [ids.sharedProfile, ids.org, ids.employee]);
  await execute("update public.pos_access_policies set access_mode='SHARED_LOCATION_PIN',shared_permission_profile_id=$1,allow_shared_drawer_sales=true,policy_version=2 where id=$2", [ids.sharedProfile, ids.policy]);
  await execute("insert into private.pos_shared_pin_credentials (organization_id,store_id,pin_hash,rotated_by_employee_id) values ($1,$2,extensions.crypt('654321',extensions.gen_salt('bf',8)),$3)", [ids.org, ids.store, ids.employee]);
  await client.query("set local role tindio_r6_recovery_owner");
  const sharedUnlock = await expectOk(await handleOwnedStationUnlock(apiRequest(
    "/api/pos/v2/station/unlock/shared", { ...stationBase, pin: "654321" }),
    "shared", stationDeps), "shared unlock");
  const sharedSale = await expectOk(await handleOwnedStationCashCheckout(
    makeCheckout(sharedUnlock.grant, randomUUID()), stationDeps), "shared sale");
  assert.equal(sharedSale.operator.employeeId, null);
  assert.equal(sharedSale.operator.sessionId, sharedUnlock.sessionId);
  await client.query("set local role tindio_r6_recovery_owner");
  const rows = await execute("select sale.id,sale.cashier_employee_id,sale.operator_session_id,payment.operator_session_id as payment_session,receipt.operator_session_id as receipt_session from public.sales sale join public.payments payment on payment.sale_id=sale.id join public.receipts receipt on receipt.sale_id=sale.id where sale.id=any($1::uuid[]) order by sale.id", [[individualSale.saleId, sharedSale.saleId]]);
  assert.equal(rows.length, 2);
  const byId = new Map(rows.map((row) => [row.id, row]));
  assert.equal(byId.get(individualSale.saleId).cashier_employee_id, ids.employee);
  assert.equal(byId.get(sharedSale.saleId).cashier_employee_id, null);
  for (const sale of [individualSale, sharedSale]) {
    const row = byId.get(sale.saleId);
    assert.equal(row.operator_session_id, sale.operator.sessionId);
    assert.equal(row.payment_session, sale.operator.sessionId);
    assert.equal(row.receipt_session, sale.operator.sessionId);
  }
  process.stdout.write(JSON.stringify({ gate: "PASS", branch: "br-rapid-waterfall-b5q0zbv4",
    enrollment: true, bootstrap: true, wrongScope: true, employeeUnlock: true,
    sharedUnlock: true, individualAttribution: true, sharedAttribution: true }) + "\n");
} finally {
  await client.query("rollback");
  await client.end();
}
