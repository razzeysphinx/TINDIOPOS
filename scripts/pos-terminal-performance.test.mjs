import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import ts from "typescript";

// Execute the actual component with deterministic hooks and external boundaries.
// This exercises its effects and event handlers, not React scheduling or the DOM.
const terminalUrl = new URL("../src/features/pos/pos-terminal.tsx", import.meta.url).href;
const source = readFileSync(new URL(terminalUrl), "utf8");
const syntax = ts.createSourceFile("terminal.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const imports = new Map();
for (const statement of syntax.statements) {
  if (!ts.isImportDeclaration(statement) || statement.importClause?.isTypeOnly) continue;
  const clause = statement.importClause;
  const names = clause?.namedBindings && ts.isNamedImports(clause.namedBindings)
    ? clause.namedBindings.elements.filter(item => !item.isTypeOnly).map(item => item.propertyName?.text ?? item.name.text)
    : [];
  imports.set(statement.moduleSpecifier.text, { names, hasDefault: Boolean(clause?.name) });
}
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL !== terminalUrl || specifier === "react/jsx-runtime") return next(specifier, context);
    if (specifier === "react") return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(
      ["useState", "useRef", "useMemo", "useCallback", "useEffect", "useTransition"].map(name => `export const ${name}=(...args)=>globalThis.posTerminalProbe.hooks.${name}(...args);`).join("\n"),
    )}` };
    const imported = imports.get(specifier);
    if (!imported) return next(specifier, context);
    const moduleSource = imported.names.map(name => `export const ${name}=(...args)=>globalThis.posTerminalProbe.boundary(${JSON.stringify(name)},args);`).join("\n")
      + (imported.hasDefault ? "\nexport default function Stub(){}" : "");
    return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(moduleSource)}` };
  },
  load(url, context, next) {
    if (url !== terminalUrl) return next(url, context);
    return { shortCircuit: true, format: "module", source: ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText };
  },
});
const { PosTerminal } = await import(terminalUrl);
hooks.deregister();

function fixture({ active = true } = {}) {
  const slots = [], timers = new Map(), writes = [], requests = [];
  let cursor = 0, effects = [], timerId = 0, tree;
  const changed = (a, b) => !a || !b || a.length !== b.length || a.some((value, index) => !Object.is(value, b[index]));
  const memo = (create, deps) => {
    const index = cursor++, previous = slots[index];
    if (!previous || changed(previous.deps, deps)) slots[index] = { value: create(), deps };
    return slots[index].value;
  };
  const props = {
    activeShift: active ? { id: "shift", storeId: "main", registerId: "till", openedAt: "2026-12-04T00:00:00Z" } : null,
    stores: [{ id: "main", name: "Main" }], registers: [{ id: "till", storeId: "main", name: "Till" }],
    paymentMethods: [{ id: "cash", storeId: "main", name: "Cash" }, { id: "other", storeId: "other", name: "Other" }],
    categories: [], customerDisplaySessions: [], diningOptions: [], discounts: [], incomingTransfers: [], openTickets: [],
    taxRates: [], ticketAssignees: [], ticketTemplates: [], offlineScope: "org:cashier", organizationId: "org",
    currencyCode: "PHP", employeeName: "Cashier", organizationName: "Shop", timezone: "Asia/Manila",
  };
  globalThis.window = { setTimeout: callback => { timers.set(++timerId, callback); return timerId; }, clearTimeout: id => timers.delete(id), addEventListener() {}, removeEventListener() {} };
  globalThis.posTerminalProbe = {
    hooks: {
      useState(initial) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = { value: typeof initial === "function" ? initial() : initial };
        return [slots[index].value, value => { slots[index].value = typeof value === "function" ? value(slots[index].value) : value; }];
      },
      useRef: initial => memo(() => ({ current: initial }), []),
      useMemo: memo,
      useCallback: (callback, deps) => memo(() => callback, deps),
      useEffect(callback, deps) {
        const index = cursor++, previous = slots[index];
        if (!previous || changed(previous.deps, deps)) effects.push(() => {
          previous?.cleanup?.();
          slots[index] = { deps, cleanup: callback() };
        });
      },
      useTransition: () => [false, callback => callback()],
    },
    boundary(name, args) {
      if (name === "usePosDevice") return { state: "disabled" };
      if (name === "useAccountApprovedCheckoutRecovery") return { screen: null };
      if (name === "readPosWorkspacePreferences") return { itemLayout: "grid" };
      if (name === "calculatePosTotals") return { subtotalMinor: args[0], totalMinor: args[0], discountMinor: 0, taxMinor: 0 };
      if (name === "cachePosRuntimeSnapshot") { writes.push(args[0]); return Promise.resolve(); }
      if (name === "fetchPosV2Catalog") { requests.push(args[1]); return Promise.resolve({ items: [], hasMore: false }); }
      if (name === "cachePosCatalog") return Promise.resolve();
      if (name === "cn") return args.filter(Boolean).join(" ");
      if (name === "formatMinorMoney") return String(args[0]);
      if (name === "posItemKey") return args[0].productId;
      return undefined;
    },
  };
  function render() {
    cursor = 0; effects = [];
    tree = PosTerminal(props);
    for (const effect of effects) effect();
    return tree;
  }
  async function settle() {
    const pending = [...timers.values()]; timers.clear();
    for (const callback of pending) callback();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  }
  return { props, writes, requests, render, settle, find: predicate => find(tree, predicate) };
}
function find(tree, predicate) {
  if (!tree || typeof tree !== "object") return undefined;
  if (predicate(tree)) return tree;
  return [tree.props?.children].flat(Infinity).map(child => find(child, predicate)).find(Boolean);
}
test.afterEach(() => { delete globalThis.posTerminalProbe; delete globalThis.window; });

test("typing in product search does not rewrite an unchanged offline runtime snapshot", async () => {
  const probe = fixture();
  probe.render(); await probe.settle(); probe.render();
  const baseline = probe.writes.length;
  probe.find(element => element.props?.id === "pos-search").props.onChange({ target: { value: "milk" } });
  probe.render(); await probe.settle(); probe.render();
  assert.equal(probe.writes.length, baseline, "search and its results must not persist unrelated runtime data");
  assert.deepEqual(probe.writes[0].paymentMethods.map(method => method.id), ["cash"]);
});

test("payment reference and tax updates still refresh the offline runtime snapshot", async () => {
  const probe = fixture(); probe.render(); await probe.settle();
  const baseline = probe.writes.length;
  probe.props.paymentMethods = [{ id: "card", storeId: "main", name: "Card" }];
  probe.render();
  assert.equal(probe.writes.length, baseline + 1);
  assert.deepEqual(probe.writes.at(-1).paymentMethods.map(method => method.id), ["card"]);
  probe.props.taxRates = [{ id: "tax", name: "Tax", isDefault: false }];
  probe.render();
  assert.equal(probe.writes.length, baseline + 2);
  assert.equal(probe.writes.at(-1).taxRates[0].id, "tax");
});

test("operational startup fetches searchable products and favorites without an unused recent read", async () => {
  const probe = fixture(); probe.render(); await probe.settle();
  assert.deepEqual(probe.requests.map(request => request.mode).sort(), ["favorites", "search"]);
  assert.ok(probe.requests.every(request => request.store === "main" && request.limit === 24));
});

test("a closed shift does not persist runtime data or request the operational catalog", async () => {
  const probe = fixture({ active: false }); probe.render(); await probe.settle();
  assert.equal(probe.writes.length, 0);
  assert.equal(probe.requests.length, 0);
});
