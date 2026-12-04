import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const moduleUrl = source => `data:text/javascript,${encodeURIComponent(source)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { shortCircuit: true, url: moduleUrl("") };
    const stubs = {
      "@/lib/auth/dal": `
        export const hasPermission = (context, permission) => context.permissions.includes(permission);
        export const hasAnyPermission = (context, permissions) => permissions.some(p => hasPermission(context, p));
        export const hasOrganizationWideStoreScope = context => hasPermission(context, 'stores.manage');`,
      "@/lib/database/server": `export const createClient = async () => {
        globalThis.dashboardAuth.freshClients++;
        return { rpc: async () => ({ data: null, error: { message: 'Reporting access is required.' } }) };
      };`,
      "@/lib/database/client": `export const createPosV2DatabaseClient = token => {
        assertToken(token);
        return { rpc: (name, args) => globalThis.dashboardAuth.rpc(name, args) };
      };
      function assertToken(token) {
        if (token !== globalThis.dashboardAuth.token) throw new Error('Verified context token lost');
      }`,
    };
    if (stubs[specifier]) return { shortCircuit: true, url: moduleUrl(stubs[specifier]) };
    if (specifier.startsWith("@/")) return {
      shortCircuit: true, url: new URL(`${specifier.slice(2)}.ts`, root).href,
    };
    return nextResolve(specifier, context);
  },
});
const { loadReportStores } = await import("../src/features/reports/data.ts");
const { getReportingSnapshot } = await import("../src/features/reports/reporting.ts");
const { loadDashboardOperationalSnapshot, loadBeginnerSetupItems } = await import("../src/features/dashboard/data.ts");
hooks.deregister();

const organizationId = "11111111-1111-4111-8111-111111111111";
const storeId = "22222222-2222-4222-8222-222222222222";
const filter = { startDate: "2026-12-01", endDate: "2026-12-02", storeId: null, operatorKind: null };
const context = {
  organization: { id: organizationId, name: "Test store", timezone: "Asia/Manila" },
  requestAuth: { transport: "cookie", authorizationHeader: "Bearer verified.context.jwt" },
  permissions: ["dashboard.view", "reports.view", "stores.manage"],
  storeIds: [], features: { inventory: true },
};
function setup(rpc) {
  globalThis.dashboardAuth = { token: "verified.context.jwt", freshClients: 0, rpc };
}

test("report stores use the verified context even when a fresh cookie client has no reporting access", async () => {
  setup(async (name, args) => {
    assert.equal(name, "get_reports_store_reference_v1");
    assert.deepEqual(args, { target_organization_id: organizationId, target_store_ids: null });
    return { data: [{ id: storeId, name: "Main" }], error: null };
  });
  assert.deepEqual(await loadReportStores(context), [{ id: storeId, name: "Main" }]);
  assert.equal(globalThis.dashboardAuth.freshClients, 0);
});

test("dashboard and report snapshots retain context identity and database error handling", async () => {
  for (const mode of ["dashboard", "reports"]) {
    setup(async (name, args) => {
      assert.equal(name, mode === "dashboard" ? "get_dashboard_snapshot" : "get_reports_snapshot");
      assert.equal(args.target_organization_id, organizationId);
      assert.equal(args.target_start_date, filter.startDate);
      return { data: null, error: { message: "verified-context diagnostic" } };
    });
    await assert.rejects(getReportingSnapshot(context, filter, mode), /verified-context diagnostic/);
    assert.equal(globalThis.dashboardAuth.freshClients, 0);
  }
});

test("operations and setup readers also retain the verified identity", async () => {
  setup(async (name, args) => {
    assert.equal(args.target_organization_id, organizationId);
    if (name === "get_dashboard_operational_snapshot") {
      return { data: null, error: { message: "verified-context diagnostic" } };
    }
    assert.equal(name, "get_dashboard_readiness_snapshot_v1");
    assert.equal(args.include_inventory, true);
    return { data: { stores: 1 }, error: null };
  });
  await assert.rejects(loadDashboardOperationalSnapshot(context, filter), /verified-context diagnostic/);
  assert.equal((await loadBeginnerSetupItems(context))[0].complete, true);
  assert.equal(globalThis.dashboardAuth.freshClients, 0);
});

test("an unassigned employee cannot query reporting or discover stores", async () => {
  setup(() => { throw new Error("Unauthorized database request"); });
  const restricted = { ...context, permissions: ["reports.view"] };
  assert.deepEqual(await loadReportStores(restricted), []);
  await assert.rejects(getReportingSnapshot(restricted, filter, "reports"), /assigned store/);
  assert.equal(globalThis.dashboardAuth.freshClients, 0);
});

async function withAuthProvider(provider, run) {
  const saved = process.env.TINDIO_AUTH_PROVIDER;
  process.env.TINDIO_AUTH_PROVIDER = provider;
  try { await run(); }
  finally {
    if (saved === undefined) delete process.env.TINDIO_AUTH_PROVIDER;
    else process.env.TINDIO_AUTH_PROVIDER = saved;
  }
}

test("a transient Neon dashboard read denial retries once with the same verified token", async () => {
  await withAuthProvider("neon", async () => {
    const counts = names => Object.fromEntries(names.split(" ").map(name => [name, 0]));
    const snapshot = {
      access: Object.fromEntries("approvals cost customers devices inventory organization_wide shifts team tickets".split(" ").map(name => [name, true])),
      cost: counts("sold_line_count missing_sales_cost_line_count missing_sales_cost_item_count missing_inventory_cost_count"),
      inventory: counts("low_stock_count out_of_stock_count negative_stock_count"),
      operations: { ...counts("active_register_count open_register_count active_shift_count clocked_in_employee_count pending_approval_count sync_issue_count pending_sync_count devices_not_seen_recently_count open_ticket_count"), sales_today_count: 7 },
      people: counts("active_employee_count linked_customers_served new_customer_count returning_customer_count"),
      store_performance: [],
    };
    let calls = 0;
    setup(async () => ++calls === 1
      ? { data: null, error: { code: "42501", message: "Dashboard access is required." } }
      : { data: snapshot, error: null });
    assert.deepEqual(await loadDashboardOperationalSnapshot(context, filter), snapshot);
    assert.equal(calls, 2);
    assert.equal(globalThis.dashboardAuth.freshClients, 0);
  });
});

test("reporting retries a matching Neon read refusal without changing scope", async () => {
  await withAuthProvider("neon", async () => {
    let calls = 0;
    setup(async (name, args) => {
      assert.equal(name, "get_reports_snapshot");
      assert.equal(args.target_store_id, storeId);
      calls++;
      return { data: null, error: calls === 1
        ? { code: "42501", message: "Reporting access is required." }
        : { message: "second read reached" } };
    });
    await assert.rejects(getReportingSnapshot(context, { ...filter, storeId }, "reports"), /second read reached/);
    assert.equal(calls, 2);
  });
});

test("persistent denials stay denied and retries remain bounded", async () => {
  await withAuthProvider("neon", async () => {
    let calls = 0;
    setup(async () => {
      calls++;
      return { data: null, error: { code: "42501", message: "Dashboard access is required." } };
    });
    await assert.rejects(loadDashboardOperationalSnapshot(context, filter), /Dashboard access is required/);
    assert.equal(calls, 2);
  });
});

test("other providers, errors and callers lacking the required permission are not retried", async () => {
  for (const scenario of [
    { provider: "supabase", code: "42501", message: "Dashboard access is required.", context },
    { provider: "neon", code: "22023", message: "Dashboard access is required.", context },
    { provider: "neon", code: "42501", message: "Store access is required.", context },
    { provider: "neon", code: "42501", message: "Dashboard access is required.", context: { ...context, permissions: [] } },
  ]) {
    await withAuthProvider(scenario.provider, async () => {
      let calls = 0;
      setup(async () => {
        calls++;
        return { data: null, error: { code: scenario.code, message: scenario.message } };
      });
      await assert.rejects(loadDashboardOperationalSnapshot(scenario.context, filter));
      assert.equal(calls, 1);
    });
  }
});
