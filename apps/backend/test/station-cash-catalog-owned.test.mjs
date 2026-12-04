import assert from "node:assert/strict";
import { test } from "node:test";

import { issueOperatorGrant } from "../dist/src/pos/station-grant.js";
import { handleOwnedStationCashCatalog } from "../dist/src/pos/station-cash-catalog-owned.js";
import { createStationCashCatalogDependencies } from "../dist/src/pos/station-discovery-runtime.js";

const key = "ab".repeat(32);
const nowMs = Math.floor(Date.now() / 1000) * 1000;
const ids = {
  organization: "11111111-1111-4111-8111-111111111111",
  store: "22222222-2222-4222-8222-222222222222",
  register: "33333333-3333-4333-8333-333333333333",
  device: "44444444-4444-4444-8444-444444444444",
  session: "55555555-5555-4555-8555-555555555555",
  employee: "66666666-6666-4666-8666-666666666666",
  policy: "77777777-7777-4777-8777-777777777777",
  product: "88888888-8888-4888-8888-888888888888",
  payment: "99999999-9999-4999-8999-999999999999",
};
const device = { deviceId: ids.device, secret: "cd".repeat(32), appVersion: "1.0.0" };
const grantState = { sessionId: ids.session, organizationId: ids.organization,
  storeId: ids.store, registerId: ids.register, deviceId: ids.device,
  kind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee, policyId: ids.policy,
  policyVersion: 2, permissionVersion: 3, expiresAtMs: nowMs + 60_000,
  onlineOnly: true };
const state = {
  ok: true,
  station: { organizationId: ids.organization, storeId: ids.store,
    registerId: ids.register, deviceId: ids.device, active: true },
  session: { sessionId: ids.session, organizationId: ids.organization,
    storeId: ids.store, registerId: ids.register, deviceId: ids.device,
    kind: "INDIVIDUAL_OPERATOR", employeeId: ids.employee, policyId: ids.policy,
    policyVersion: 2, permissionVersion: 3,
    expiresAt: new Date(nowMs + 8 * 60 * 60_000).toISOString(),
    lastSeenAt: new Date(nowMs).toISOString(), lockedAt: null, revokedAt: null,
    verificationMethod: "ONLINE_PIN", employeeActive: true,
    employeeAssignedToStore: true,
    permissions: ["pos.access", "sales.create", "payments.accept"],
    displayName: "Alice" },
  policy: { id: ids.policy, organizationId: ids.organization, storeId: ids.store,
    mode: "INDIVIDUAL_OPERATOR_PIN", version: 2, permissionVersion: 3,
    autoLockSeconds: 300 },
};
const success = { ok: true, organizationId: ids.organization,
  storeId: ids.store, registerId: ids.register, operatorSessionId: ids.session,
  currencyCode: "PHP",
  items: [{ productId: ids.product, variantId: null, name: "Bread",
    sku: null, unit: "piece", priceMinor: 125 }],
  cashPaymentMethods: [{ id: ids.payment, name: "Cash" }] };
const request = (grant, extra = {}) => new Request("https://backend.test/api/pos/v2/station/catalog/cash", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ protocolVersion: 1, organizationId: ids.organization,
    device, grant, ...extra }),
});
const deps = (rpc, loadCashCatalog) => ({ createRequestId: () => "request-id",
  signingKeyHex: key, nowMs: () => nowMs, rpc, loadCashCatalog });

test("station cash catalog binds read to verified session and store", async () => {
  const grant = await issueOperatorGrant(grantState, key, nowMs);
  let args;
  const response = await handleOwnedStationCashCatalog(request(grant, { search: "Bread", limit: 10 }),
    deps(async () => state, async (input) => { args = input; return success; }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).items[0].name, "Bread");
  assert.equal(args.target_session_id, ids.session);
  assert.equal(args.target_device_id, ids.device);
  assert.equal(args.target_search, "Bread");
  assert.equal(args.target_limit, 10);
  assert.equal("target_store_id" in args, false);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("station cash catalog denies missing permissions and cross-scope result", async () => {
  const grant = await issueOperatorGrant(grantState, key, nowMs);
  let reads = 0;
  const denied = await handleOwnedStationCashCatalog(request(grant), deps(
    async () => ({ ...state, session: { ...state.session, permissions: ["pos.access"] } }),
    async () => { reads += 1; return success; }));
  assert.equal(denied.status, 403);
  assert.equal(reads, 0);
  const crossed = await handleOwnedStationCashCatalog(request(grant), deps(
    async () => state, async () => ({ ...success, storeId: ids.product })));
  assert.equal(crossed.status, 503);
});

test("station cash catalog runtime uses parameterized station role", async () => {
  let seen;
  const runtime = createStationCashCatalogDependencies({
    connectionString: "postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    signingKeyHex: key, createRequestId: () => "request-id",
    pool: { query: async (sql, params) => {
      seen = { sql, params }; return { rows: [{ result: success }] };
    } },
  });
  await runtime.loadCashCatalog({ target_secret: "sensitive", target_limit: 50 });
  assert.match(seen.sql, /^select public\.get_pos_station_cash_catalog_v1\(/);
  assert.equal(seen.sql.includes("sensitive"), false);
  assert.equal(seen.params[2], "sensitive");
});

const browse = { categoryId: null, favoritesOnly: false, barcode: null, offset: 0, pageSize: 12 };
const browsed = { ...success, browse: { ...browse, search: "", total: 1,
  nextOffset: null, categories: [], unsupportedCount: 0 } };
test("station browsing is disabled by default and retains the legacy adapter", async () => {
  const grant = await issueOperatorGrant(grantState, key, nowMs); let calls = 0;
  const response = await handleOwnedStationCashCatalog(request(grant, { browse }),
    deps(async () => state, async () => { calls++; return browsed; }));
  assert.equal(response.status, 503); assert.equal(calls, 0);
});
test("station browse validates current permissions, scope and complete page echo", async () => {
  const grant = await issueOperatorGrant(grantState, key, nowMs); let seen;
  const enabled = raw => ({ ...deps(async () => state, async args => { seen=args; return raw; }), browseEnabled: true });
  const good = await handleOwnedStationCashCatalog(request(grant, { browse }), enabled(browsed));
  assert.equal(good.status, 200); assert.deepEqual(seen.target_browse, browse);
  const invalid = [
    { ...browsed, storeId: ids.product }, { ...browsed, operatorSessionId: ids.product },
    success, { ...browsed, items: [] },
    { ...browsed, browse: { ...browsed.browse, search: "other" } },
    { ...browsed, browse: { ...browsed.browse, categoryId: ids.product } },
    { ...browsed, browse: { ...browsed.browse, nextOffset: 12 } },
    { ...browsed, browse: { ...browsed.browse, total: 2 }, items: [success.items[0],success.items[0]] },
  ];
  for (const raw of invalid) assert.equal((await handleOwnedStationCashCatalog(request(grant,{ browse }), enabled(raw))).status,503);
  let calls=0;
  const denied = await handleOwnedStationCashCatalog(request(grant,{browse}),
    {...deps(async()=>({...state,session:{...state.session,permissions:["pos.access"]}}),async()=>{calls++;return browsed;}),browseEnabled:true});
  assert.equal(denied.status,403);assert.equal(calls,0);
});
test("station browse rejects forged pagination, actor scope and filter inputs", async () => {
  const grant = await issueOperatorGrant(grantState, key, nowMs); let calls = 0;
  const dependencies = { ...deps(async () => state, async () => { calls++; return browsed; }), browseEnabled: true };
  for(const patch of [{ offset:-1 },{ offset:0.5 },{ pageSize:1000 },{ storeId:ids.store },{ categoryId:"broken" },{ barcode:"" }]) {
    assert.equal((await handleOwnedStationCashCatalog(request(grant,{browse:{...browse,...patch}}),dependencies)).status,400);
  }
  assert.equal(calls,0);
});
test("station browse runtime parameterizes the v2 filters using the station role", async () => {
  let seen;
  const runtime=createStationCashCatalogDependencies({
    connectionString:"postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require",
    signingKeyHex:key,browseEnabled:true,createRequestId:()=>"request-id",
    pool:{query:async(sql,params)=>{seen={sql,params};return{rows:[{result:browsed}]};}},
  });
  await runtime.loadCashCatalog({target_secret:"sensitive",target_search:"' OR true --",target_browse:browse});
  assert.match(seen.sql,/^select public\.get_pos_station_cash_catalog_v2\(/);
  assert.equal(seen.sql.includes("sensitive"),false);assert.equal(seen.params[5],"' OR true --");
  assert.deepEqual(JSON.parse(seen.params[6]),browse);
});
