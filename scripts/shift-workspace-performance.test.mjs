import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import ts from "typescript";

const pageUrl = new URL("../src/app/_components/shift-workspace-page.tsx", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === pageUrl) {
      let source;
      if (specifier === "react/jsx-runtime") source = "export const jsx=(type,props)=>({type,props}); export const jsxs=jsx;export const Fragment='Fragment';";
      else if (specifier === "next/navigation") source = "export const notFound=()=>{throw Error('NOT_FOUND')};";
      else if (specifier === "@/lib/auth/dal") source = "export const requireBusinessContext=async()=>globalThis.shiftWorkspaceProbe.context;export const hasPermission=(_,permission)=>globalThis.shiftWorkspaceProbe.permissions.includes(permission);";
      else if (specifier === "@/lib/database/server") source = "export const createClient=async()=>globalThis.shiftWorkspaceProbe.client;";
      else if (specifier === "@/lib/server/back-office-store-scope") source = "export const resolveBackOfficeStoreScope=()=>({storeIds:null,selectedStoreId:null,invalidSelection:false});export const loadAuthorizedBackOfficeStores=async()=>[];";
      else if (specifier === "@/features/shifts/shift-manager") source = "export const ShiftManager='ShiftManager';";
      else if (specifier === "lucide-react") source = "export const CircleDollarSign='CircleDollarSign';";
      else if (specifier.startsWith("@/components/")) source = "export const GlobalFilterBar='GlobalFilterBar',PageHeader='PageHeader',Badge='Badge',Card='Card',CardDescription='CardDescription',CardHeader='CardHeader',CardTitle='CardTitle';";
      if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === pageUrl) return { shortCircuit: true, format: "module", source: ts.transpileModule(readFileSync(new URL(url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText };
    return next(url, context);
  },
});
const { ShiftWorkspacePage } = await import(pageUrl);
hooks.deregister();

function shift(id, status = "open", employee = "cashier") {
  return { id, status, store_id: "store", register_id: "register", opened_by_employee_id: employee, opening_cash_minor: 500, opened_at: "2026-12-04T00:00:00Z", closed_at: status === "closed" ? "2026-12-04T01:00:00Z" : null };
}
function fixture({ blind = false, permissions = ["shifts.close"], shifts = [shift("open"), shift("closed", "closed")], error = null } = {}) {
  const state = { permissions, calls: [], tables: [], context: { organization: { id: "org", currency_code: "PHP", timezone: "Asia/Manila" }, employee: { id: "cashier" }, storeIds: ["store"] } };
  state.client = {
    from(table) {
      state.tables.push(table);
      const data = { stores: [{ id: "store", name: "Main" }], registers: [{ id: "register", store_id: "store", name: "Till", code: "T1" }], shifts, organizations: { show_expected_cash_before_close: !blind }, cash_movements: [] }[table];
      const query = { then(resolve, reject) { return Promise.resolve({ data, error: null }).then(resolve, reject); } };
      for (const method of ["select", "eq", "in", "order", "limit", "single"]) query[method] = () => query;
      return query;
    },
    async rpc(name, args) {
      state.calls.push({ name, args });
      if (name === "get_shift_audit_history") return { data: [], error: null };
      if (error) return { data: null, error: { message: error } };
      const record = shifts.find(row => row.id === args.target_shift_id);
      const hidden = blind && record.status === "open";
      if (name === "get_shift_cash_summary") return { data: [{ shift_id: record.id, opening_cash_minor: hidden ? null : 500, cash_sales_minor: hidden ? null : 2000, cash_refunds_minor: hidden ? null : 300, pay_ins_minor: hidden ? null : 100, pay_outs_minor: hidden ? null : 50, expected_cash_minor: hidden ? null : 2250 }], error: null };
      assert.equal(name, "get_pos_shift_operational_summary");
      return { data: { shift: { id: record.id, status: record.status, startingCashMinor: 500 }, cash: { cashPaymentsMinor: 2000, cashRefundsMinor: 300, paidInMinor: 100, paidOutMinor: 50, expectedCashMinor: hidden ? null : 2250 }, sales: { grossSalesMinor: 2000, refundsMinor: 300, discountsMinor: 0, netSalesMinor: 1700 } }, error: null };
    },
  };
  globalThis.shiftWorkspaceProbe = state;
  return state;
}
function manager(element) {
  if (!element || typeof element !== "object") return undefined;
  if (element.type === "ShiftManager") return element.props;
  const children = element.props?.children;
  return (Array.isArray(children) ? children : [children]).map(manager).find(Boolean);
}
test.afterEach(() => { delete globalThis.shiftWorkspaceProbe; });

test("operations reuse authoritative cash values with one summary request per visible shift", async () => {
  const state = fixture();
  const props = manager(await ShiftWorkspacePage({ mode: "operations" }));
  assert.deepEqual(props.summaries, [{ shiftId: "open", openingCashMinor: 500, cashSalesMinor: 2000, cashRefundsMinor: 300, payInsMinor: 100, payOutsMinor: 50, expectedCashMinor: 2250 }]);
  assert.deepEqual(state.calls.map(call => call.name), ["get_pos_shift_operational_summary", "get_pos_shift_operational_summary"]);
  assert.ok(state.calls.every(call => call.args.target_organization_id === "org"));
  assert.equal(props.operationalSummaries.length, 2);
});
test("blind open shifts keep every cash-summary field null", async () => {
  const state = fixture({ blind: true });
  const props = manager(await ShiftWorkspacePage({ mode: "operations" }));
  assert.deepEqual(props.summaries, [{ shiftId: "open", openingCashMinor: null, cashSalesMinor: null, cashRefundsMinor: null, payInsMinor: null, payOutsMinor: null, expectedCashMinor: null }]);
  assert.equal(props.showExpectedCashBeforeClose, false);
  assert.equal(state.calls.filter(call => call.name === "get_shift_cash_summary").length, 0);
});
test("POS summaries stay scoped to the cashier's open shifts and visible closed shifts", async () => {
  const state = fixture({ shifts: [shift("mine"), shift("other", "open", "another"), shift("closed", "closed")] });
  const props = manager(await ShiftWorkspacePage({ mode: "operations", operationalWorkspace: "pos" }));
  assert.deepEqual(props.openShifts.map(row => row.id), ["mine"]);
  assert.deepEqual(props.summaries.map(row => row.shiftId), ["mine"]);
  assert.deepEqual(state.calls.map(call => call.args.target_shift_id), ["mine", "closed"]);
});
test("forty visible open shifts need forty summary requests instead of eighty", async () => {
  const state = fixture({ shifts: Array.from({ length: 40 }, (_, index) => shift(`shift-${index}`)) });
  const props = manager(await ShiftWorkspacePage({ mode: "operations" }));
  assert.equal(props.summaries.length, 40);
  assert.equal(state.calls.length, 40);
});
test("reports use audit history without operational summaries or cash reads", async () => {
  const state = fixture({ permissions: ["shifts.view_history"] });
  const props = manager(await ShiftWorkspacePage({ mode: "reports" }));
  assert.deepEqual(state.calls.map(call => call.name), ["get_shift_audit_history"]);
  assert.deepEqual(props.summaries, []);
  assert.deepEqual(props.operationalSummaries, []);
  assert.ok(!state.tables.includes("cash_movements"));
});
test("missing shift permission prevents all database access", async () => {
  const state = fixture({ permissions: [] });
  assert.equal(manager(await ShiftWorkspacePage({ mode: "operations" })), undefined);
  assert.deepEqual(state.calls, []);
  assert.deepEqual(state.tables, []);
});
test("operational summary errors still stop rendering", async () => {
  fixture({ error: "permission denied" });
  await assert.rejects(ShiftWorkspacePage({ mode: "operations" }), /Unable to calculate register cash: permission denied/);
});
