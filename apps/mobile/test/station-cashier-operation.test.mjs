import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { createStationCashierOperationGate } from "../src/features/station/station-cashier-operation.ts";

// Render the production handlers with controlled hooks and deferred services.
// Keeping an old render's handlers reproduces taps before React renders disabled.
const moduleSource = {
  './station-outage-recovery':'export const recoverStationOutagePermits=async()=>({ready:false,message:""});',
  './station-full-cashier':'export const StationFullCashier=()=>null;',
  './station-workspace-api':'export const stationWorkspace=async()=>null;',
  './station-workspace-store':'export const readWorkspaceState=async()=>null;',
  '../offline/transaction-custody':'export const canReleaseTransactionCustody=async()=>({ok:true});',
  './station-discount-approval':'export const StationDiscountApprovalPanel=p=>{globalThis.cashierOperationHarness.review=p;return null;};',
  '../session/owner-access-api':'export const ownerAccess=async()=>({ok:false,reason:"NO_ACCOUNT"});',
  "../cashier/cashier-editors": "export const VariablePriceEditor=()=>null,ModifierPicker=()=>null;",
  "./station-overlay": "export const StationOverlay=p=>p.visible?p.children:null;",
  react: `export const useState = initial => globalThis.cashierOperationHarness.useState(initial);
    export const useRef = initial => globalThis.cashierOperationHarness.useRef(initial);
    export const useCallback = fn => fn; export const useEffect = () => {}; export const useLayoutEffect = () => {};`,
  "react/jsx-runtime": `export const jsx = (type, props) => typeof type === "function" ? type(props) : type === "Modal" && !props.visible ? null : ({type, props});
    export const jsxs = jsx; export const Fragment = 'Fragment';`,
  "react-native": `export const Pressable='Pressable', Text='Text', TextInput='TextInput', View='View', Modal='Modal', ScrollView='ScrollView', StyleSheet={create:s=>s};`,
  "react-native-safe-area-context": "export const SafeAreaView='SafeAreaView';",
  "expo-router": "export const useLocalSearchParams=()=>({section:'sell'});",
  "../../ui/tindio-responsive": "export const useTindioResponsiveLayout=()=>({allowsColumns:true});",
  "../../ui/theme": "export const tindioTheme={color:{content:{secondary:'gray'},surface:{card:'white',app:'white'},status:{success:{surface:'green'}},border:{default:'gray'},brand:{primary:'green'}}};",
  "../../ui/tindio-button": "export const TindioButton=p=>({type:'Pressable',props:p});",
  "../cashier/cashier-cart-workspace": "export const CashierCartWorkspace=()=>null;",
  "../cashier/cashier-pos-frame": "export const CashierShiftGate=()=>null;",
  "../cashier/cashier-tender-panel": "export const CashierTenderPanel=p=>({type:'Pressable',props:{accessibilityLabel:'Complete cash sale',onPress:p.onCompleteOnline}});",
  "./station-product-browser": "export const StationProductBrowser=p=>({type:'Pressable',props:{accessibilityLabel:'Search catalog',onPress:()=>p.onAdd({productId:'other',variantId:null,name:'Other',priceMinor:100,quantity:1})}});",
  "./station-operations": "export const StationOperations=()=>null;",
  "./station-recent-receipts": "export const StationRecentReceipts=()=>null;",
  "./station-delivery-custody": "export const assertStationDeliveryReady=async()=>{};",
  "./station-pay-in-store": "export const stationPayInStore=()=>({read:async()=>null});",
  "../outbox/outbox-sync": "export const syncStationOfflineOutboxBatches=async()=>{};",
  "expo-crypto": `export const randomUUID = () => globalThis.cashierOperationHarness.uuid();`,
  "./station-api": ["stationOperation", "stationCashCatalog", "stationCashCheckout", "stationCashCheckoutOutcome", "stationReceiptDetail", "stationOpenShift", "stationCloseShift", "stationShiftStatus"]
    .map(name => `export const ${name} = (...args) => globalThis.cashierOperationHarness.services.${name}(...args);`).join("\n"),
  "./station-cash-custody": ["loadStationCartState","acknowledgeStationCashIntent", "completeStationCashIntent", "loadStationCart", "loadUnresolvedStationCashIntent", "markStationCashIntent", "prepareStationCashIntent", "saveStationCart"]
    .map(name => `export const ${name} = (...args) => globalThis.cashierOperationHarness.services.${name}(...args);`).join("\n"),
};
moduleSource['./station-cash-custody']=moduleSource['./station-cash-custody'].replace('globalThis.cashierOperationHarness.services.loadStationCartState(...args)','Promise.resolve(globalThis.cashierOperationHarness.services.loadStationCart(...args)).then(items=>({items,pricing:{discountId:null,taxRateId:null}}))');
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith("/station-cashier.tsx")) {
      if (moduleSource[specifier]) return { shortCircuit: true,
        url: "data:text/javascript," + encodeURIComponent(moduleSource[specifier]) };
      if (specifier.startsWith("./") || specifier === "../local-first/local-cart") return { shortCircuit: true, url: new URL(specifier + ".ts", context.parentURL).href };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/station-cashier.tsx")) return { shortCircuit: true, format: "module",
      source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8").replace("function LegacyStationCashier(","export function LegacyStationCashier("), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
      }).outputText };
    return nextLoad(url, context);
  },
});
// This suite retains the legacy cashier concurrency checks. The wrapper and full workspace have their own production-component suite.
const { LegacyStationCashier: StationCashier } = await import("../src/features/station/station-cashier.tsx");
hooks.deregister();

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const flush = () => new Promise(resolve => setImmediate(resolve));
const item = { productId: "product", variantId: null, name: "Item", priceMinor: 100, quantity: 1 };
const catalog = { currencyCode: "PHP", items: [item], cashPaymentMethods: [{ id: "cash" }] };
const grant = { sessionId: "session", expiresAt: "2099-01-01T00:00:00Z",
  operator: { kind: "INDIVIDUAL_OPERATOR", employeeId: "employee" } };
const intent = { originalSessionId: "session", operatorKind: "INDIVIDUAL_OPERATOR", employeeId: "employee",
  organizationId: "org", deviceId: "device", storeId: "store", registerId: "register",
  idempotencyKey: "original-key", state: "UNKNOWN", payload: { idempotencyKey: "original-key",
    cash: { paymentMethodId: "cash", tenderedMinor: 100 } } };
const completion = { saleId: "sale", receiptId: "receipt", receiptNumber: 1, totalMinor: 100, changeMinor: 0,
  operator: { kind: "INDIVIDUAL_OPERATOR", employeeId: "employee", sessionId: "session" } };

function harness(savedIntent = null) {
  const state = [!savedIntent,false,catalog,true,false,null,"","","",false,[],[item],savedIntent,"1.00","0.00","cash",false,false,null,null,createStationCashierOperationGate(),null,false];
  const calls = [];
  let index = 0;
  const h = {
    state, calls, services: {},
    useState(initial) {
      const slot = index++;
      if (!(slot in state)) state[slot] = typeof initial === "function" ? initial() : initial;
      return [state[slot], value => { state[slot] = typeof value === "function" ? value(state[slot]) : value; }];
    },
    useRef(initial) {
      const slot = index++;
      if (!(slot in state)) state[slot] = { current: initial };
      return state[slot];
    },
    uuid() { calls.push("uuid"); return "new-key"; },
    render() {
      index = 0;
      return StationCashier({ identity: h.identity??{ organizationId: "org", credential: { deviceId: "device" } },
        station: h.station??{ storeId: "store", registerId: "register", deviceName:"Register", policy:{version:1} }, grant:h.grant??grant,
        pane:"cart", onPaneChange() {}, onCartSummary() {}, onActivity() {}, onSaleCompleted() { calls.push("completed"); } });
    },
  };
  for (const name of ["stationCashCatalog", "stationCashCheckout", "stationCashCheckoutOutcome", "stationReceiptDetail", "stationOpenShift",
    "stationShiftStatus", "acknowledgeStationCashIntent", "completeStationCashIntent", "loadStationCart", "loadUnresolvedStationCashIntent",
    "markStationCashIntent", "prepareStationCashIntent", "saveStationCart"]) {
    h.services[name] = async () => { calls.push(name); };
  }
  globalThis.cashierOperationHarness = h;
  h.services.stationCashCheckout = async () => { calls.push("stationCashCheckout"); return completion; };
  return h;
}
function button(tree, label) {
  const text = node => typeof node === "string" ? node : Array.isArray(node)
    ? node.map(text).join("") : node?.props ? text(node.props.children) : "";
  function find(node) {
    if (Array.isArray(node)) return node.map(find).find(Boolean);
    if (!node?.props) return null;
    if (node.type === "Pressable" && (node.props.accessibilityLabel === label || text(node) === label)) return node;
    return find(node.props.children);
  }
  const result = find(tree);
  assert.ok(result, `Missing button: ${label}`);
  return result.props.onPress;
}

test.afterEach(() => { delete globalThis.cashierOperationHarness; });

test("checkout holds one gate from preparation through send, blocking taps, refresh and search", async () => {
  const h = harness(), prepared = deferred(), sent = deferred();
  h.services.prepareStationCashIntent = async () => { h.calls.push("prepare"); await prepared.promise; };
  h.services.stationCashCheckout = async () => { h.calls.push("send"); return sent.promise; };
  const tree = h.render(), checkout = button(tree, "Complete cash sale");
  checkout(); checkout(); button(tree, "Refresh cashier")(); button(tree, "Search catalog")();
  assert.deepEqual(h.calls, ["uuid", "prepare"]);
  prepared.resolve(); await flush();
  assert.equal(h.calls.filter(call => call === "send").length, 1);
  const pending = h.render();
  button(pending, "Retry same sale")(); button(pending, "Check sale outcome")();
  assert.equal(h.calls.includes("stationCashCheckoutOutcome"), false);
  assert.equal(h.calls.filter(call => call === "send").length, 1);
  sent.resolve(completion); await flush();
  assert.equal(h.calls.filter(call => call === "completeStationCashIntent").length, 1);
  assert.equal(h.state[17], false);
});

test("outcome lookup blocks retry until failure releases the gate", async () => {
  const h = harness(intent), outcome = deferred();
  h.services.stationCashCheckoutOutcome = async () => { h.calls.push("outcome"); return outcome.promise; };
  const tree = h.render();
  button(tree, "Check sale outcome")(); button(tree, "Retry same sale")();
  assert.deepEqual(h.calls, ["outcome"]);
  outcome.reject(new Error("Disconnected")); await flush();
  assert.equal(h.state[17], false);
  button(h.render(), "Retry same sale")(); await flush();
  assert.equal(h.calls.filter(call => call === "stationCashCheckout").length, 1);
});

test("retry and failed custody writes cannot overlap or leave the cashier locked", async () => {
  const h = harness(intent), sent = deferred();
  h.services.stationCashCheckout = async () => { h.calls.push("send"); return sent.promise; };
  h.services.markStationCashIntent = async (_identity, _key, state) => {
    if (state === "UNKNOWN") throw new Error("Storage unavailable");
  };
  const tree = h.render(), retry = button(tree, "Retry same sale");
  retry(); retry(); await flush();
  assert.deepEqual(h.calls, ["send"]);
  sent.reject(new Error("Disconnected")); await flush();
  assert.equal(h.state[17], false);
  assert.match(h.state[19], /unconfirmed/);
  retry(); await flush();
  assert.equal(h.calls.filter(call => call === "send").length, 2);
});

test("releasing an old operation twice cannot release a newer operation", () => {
  const gate = createStationCashierOperationGate();
  const first = gate.tryAcquire();
  assert.equal(gate.tryAcquire(), null);
  first();
  const second = gate.tryAcquire();
  first();
  assert.equal(gate.tryAcquire(), null);
  second();
  assert.equal(typeof gate.tryAcquire(), "function");
});

test("failed preparation releases the gate without sending a payment", async () => {
  const h = harness();
  h.services.prepareStationCashIntent = async () => { throw new Error("Storage unavailable"); };
  button(h.render(), "Complete cash sale")(); await flush();
  assert.equal(h.calls.includes("stationCashCheckout"), false);
  assert.equal(h.state[17], false);
  assert.match(h.state[19], /Storage unavailable/);
  h.services.prepareStationCashIntent = async () => {};
  button(h.render(), "Complete cash sale")(); await flush();
  assert.equal(h.calls.filter(call => call === "stationCashCheckout").length, 1);
});

const recoveredOutcome = { organizationId: "org", deviceId: "device", storeId: "store", registerId: "register",
  currentOperatorSessionId: "session", idempotencyKey: "original-key", originalOperatorSessionId: "session",
  status: "COMPLETED", operatorKind: "INDIVIDUAL_OPERATOR", employeeId: "employee",
  paymentMethodId: "cash", tenderedMinor: 100, totalMinor: 100, changeMinor: 0, receiptNumber: 1 };

test("mismatched completed or cancelled outcome cannot clear intent or cart", async () => {
  for (const status of ["COMPLETED", "CANCELLED"]) {
    const h = harness(intent);
    h.services.stationCashCheckoutOutcome = async () => ({ ...recoveredOutcome, status, originalOperatorSessionId: "other" });
    button(h.render(), "Check sale outcome")(); await flush();
    assert.equal(h.state[12], intent);
    assert.deepEqual(h.state[11], [item]);
    assert.equal(h.calls.includes("completeStationCashIntent"), false);
    assert.equal(h.calls.includes("markStationCashIntent"), false);
    assert.equal(h.calls.includes("completed"), false);
    assert.match(h.state[19], /does not match/);
  }
});

test("mismatched direct completion retains original intent and cart for recovery", async () => {
  const h = harness(intent);
  h.services.stationCashCheckout = async () => ({ ...completion, changeMinor: 1 });
  button(h.render(), "Retry same sale")(); await flush();
  assert.equal(h.calls.includes("completeStationCashIntent"), false);
  assert.equal(h.state[12].idempotencyKey, intent.idempotencyKey);
  assert.deepEqual(h.state[11], [item]);
  assert.match(h.state[19], /unconfirmed/);
});

test("matching terminal outcome remains pending acknowledgement and preserves the correct draft", async () => {
  for (const status of ["COMPLETED", "CANCELLED"]) {
    const h = harness(intent);
    h.services.stationCashCheckoutOutcome = async () => ({ ...recoveredOutcome, status });
    button(h.render(), "Check sale outcome")(); await flush();
    assert.equal(h.state[12].state, status);
    assert.equal(h.calls.includes("completeStationCashIntent"), status === "COMPLETED");
    assert.deepEqual(h.state[11], status === "COMPLETED" ? [] : [item]);
  }
});

test("saved checkout cannot be submitted under a different station binding", async () => {
  const h = harness({ ...intent, storeId: "other-store" });
  button(h.render(), "Retry same sale")(); await flush();
  assert.equal(h.calls.includes("stationCashCheckout"), false);
  assert.equal(h.calls.includes("markStationCashIntent"), false);
  assert.equal(h.state[12].storeId, "other-store");
});

test("terminal result blocks another checkout until durable acknowledgement succeeds", async () => {
  const h = harness({ ...intent, state: "COMPLETED", completion });
  let tree = h.render();
  assert.throws(() => button(tree, "Complete cash sale"), /Missing button/);
  assert.throws(() => button(tree, "Retry same sale"), /Missing button/);
  const saved = h.state[12];
  h.services.acknowledgeStationCashIntent = async () => { throw new Error("Storage unavailable"); };
  button(tree, "Acknowledge and start next sale")(); await flush();
  assert.equal(h.state[12], saved);
  assert.match(h.state[19], /Could not acknowledge/);
  h.services.acknowledgeStationCashIntent = async () => { h.calls.push("ack"); };
  tree = h.render();
  button(tree, "Acknowledge and start next sale")(); await flush();
  assert.equal(h.state[12], null);
  assert.equal(h.calls.filter(call => call === "ack").length, 1);
});

test("repeated acknowledgement taps write once and cannot submit payment", async () => {
  const h = harness({ ...intent, state: "CANCELLED" }), acknowledged = deferred();
  h.services.acknowledgeStationCashIntent = async () => { h.calls.push("ack"); await acknowledged.promise; };
  const tree = h.render(), acknowledge = button(tree, "Acknowledge reconciled key");
  acknowledge(); acknowledge();
  assert.deepEqual(h.calls, ["ack"]);
  acknowledged.resolve(); await flush();
  assert.equal(h.state[12], null);
  assert.deepEqual(h.state[11], [item]);
});

test("another operator or station binding cannot see or acknowledge terminal receipt details", () => {
  for (const change of [{ employeeId: "other" }, { storeId: "other" }]) {
    const h = harness({ ...intent, ...change, state: "COMPLETED", completion });
    const tree = h.render();
    assert.throws(() => button(tree, "Acknowledge and start next sale"), /Missing button/);
    assert.doesNotMatch(JSON.stringify(tree), /Receipt /);
    assert.equal(h.calls.length, 0);
  }
});

test("terminal receipt uses saved currency and never guesses from the current catalogue", () => {
  const saved = { ...intent, state: "COMPLETED", completion };
  const withCurrency = harness({ ...saved, currencyCode: "USD" });
  const known = JSON.stringify(withCurrency.render());
  assert.match(known, /USD 1\.00/);
  assert.doesNotMatch(known, /PHP/);
  const legacy = JSON.stringify(harness(saved).render());
  assert.match(legacy, /100 minor units \(currency unavailable\)/);
  assert.doesNotMatch(legacy, /PHP/);
});

const receipt = { receipt: { id: "receipt", number: 1 },
  sale: { id: "sale", storeId: "store", registerId: "register", totalMinor: 100, currencyCode: "PHP",
    cashierName: "Operator", operator: { kind: "INDIVIDUAL_OPERATOR", integrity: "VERIFIED",
      operatorSessionId: "session", employeeId: "employee", label: "Verified operator" } },
  items: [{ id: "line", name: "Receipt item", quantity: 1, lineTotalMinor: 100 }],
  payments: [{ id: "payment", name: "Cash", amountMinor: 100, tenderedMinor: 100, changeMinor: 0 }] };

test("verified receipt renders items/payments while the operation gate blocks acknowledgement during loading", async () => {
  const saved = { ...intent, state: "COMPLETED", completion, currencyCode: "PHP" };
  const h = harness(saved), response = deferred();
  h.services.stationReceiptDetail = async () => { h.calls.push("receipt"); return response.promise; };
  const tree = h.render(), load = button(tree, "View receipt detail");
  load(); load(); button(tree, "Acknowledge and start next sale")();
  assert.deepEqual(h.calls, ["receipt"]);
  assert.equal(h.state[12], saved);
  response.resolve(receipt); await flush();
  const rendered = JSON.stringify(h.render());
  assert.match(rendered, /Receipt item/);
  assert.match(rendered, /Verified operator/);
  assert.match(rendered, /Received PHP 1\.00/);
  assert.equal(h.state[12], saved);
  button(h.render(), "Acknowledge and start next sale")(); await flush();
  assert.equal(h.state[12], null);
  assert.equal(h.state[21], null);
});

test("mismatched receipt is hidden and retains completed custody", async () => {
  const saved = { ...intent, state: "COMPLETED", completion };
  const h = harness(saved);
  h.services.stationReceiptDetail = async () => ({ ...receipt, sale: { ...receipt.sale,
    operator: { ...receipt.sale.operator, employeeId: "other" } } });
  button(h.render(), "View receipt detail")(); await flush();
  assert.equal(h.state[21], null);
  assert.equal(h.state[12], saved);
  assert.match(h.state[19], /could not be verified/);
  assert.doesNotMatch(JSON.stringify(h.render()), /Receipt item/);
});

test("receipt lookup failure removes stale detail and preserves acknowledgement recovery", async () => {
  const saved = { ...intent, state: "COMPLETED", completion };
  const h = harness(saved);
  h.render(); h.state[21] = receipt;
  h.services.stationReceiptDetail = async () => { throw new Error("Disconnected"); };
  button(h.render(), "View receipt detail")(); await flush();
  assert.equal(h.state[21], null);
  assert.equal(h.state[12], saved);
  assert.equal(h.state[17], false);
  assert.match(h.state[19], /unavailable/);
  assert.equal(h.calls.includes("acknowledgeStationCashIntent"), false);
});

test('acknowledging completed sale resets pricing before the next sale, cancellation retains it',async()=>{
 for(const status of ['COMPLETED','CANCELLED']){
  const h=harness({...intent,state:status,completion:status==='COMPLETED'?completion:undefined});h.render();
  const index=h.state.findIndex(value=>value&&typeof value==='object'&&'discountId' in value&&'taxRateId' in value);
  assert.ok(index>=0);const selected={discountId:'prior-discount',taxRateId:'prior-tax'};h.state[index]=selected;
  if(status==='COMPLETED')h.state[11]=[];
  button(h.render(),status==='COMPLETED'?'Acknowledge and start next sale':'Acknowledge reconciled key')();await flush();
  assert.deepEqual(h.state[index],status==='COMPLETED'?{discountId:null,taxRateId:null}:selected);
  if(status==='COMPLETED'){
   let saved;h.services.saveStationCart=async(...args)=>{saved=args;};
   button(h.render(),'Search catalog')();await flush();assert.deepEqual(saved[4],{discountId:null,taxRateId:null});
  }
 }
});

const aid=n=>'d1000000-0000-4000-8000-'+String(n).padStart(12,'0');
function approvalHarness(){
 const h=harness();h.identity={organizationId:aid(1),credential:{deviceId:aid(2)}};h.station={storeId:aid(3),registerId:aid(4),policy:{version:1}};h.grant={...grant,sessionId:aid(5),operator:{kind:'INDIVIDUAL_OPERATOR',employeeId:aid(6)}};
 const line={...item,productId:aid(7),sku:null,unit:'each'};h.state[11]=[line];h.state[15]=aid(8);
 h.state[2]={...catalog,organizationId:aid(1),storeId:aid(3),registerId:aid(4),operatorSessionId:aid(5),items:[line],cashPaymentMethods:[{id:aid(8)}],pricing:{discounts:[{id:aid(9),name:'Ten percent',discountType:'percentage',percentageBps:1000,amountMinor:null}],taxRates:[],canApplyDiscounts:true}};
 h.render();const index=h.state.findIndex(value=>value&&typeof value==='object'&&'discountId' in value);h.state[index]={discountId:aid(9),taxRateId:null};
 let nonce=20;h.uuid=()=>{h.calls.push('uuid');return aid(nonce++);};return h;
}
const approvalResult=(key,decision='APPROVAL_REQUIRED')=>({ok:true,kind:'DISCOUNT_APPROVAL',organizationId:aid(1),deviceId:aid(2),storeId:aid(3),registerId:aid(4),employeeId:aid(6),currentOperatorSessionId:aid(5),originalSessionId:aid(5),checkoutKey:key,requestId:aid(10),decision,quote:{subtotalMinor:100,discountMinor:10,taxMinor:0,totalMinor:90,taxInclusive:false,currencyCode:'PHP'}});
test('discount review cannot reserve or send payment until approval, then uses original key and approval ID',async()=>{
 const h=approvalHarness();let requested,saved;
 h.services.stationOperation=async(_identity,_grant,operation)=>{requested=operation.checkout;return approvalResult(requested.idempotencyKey);};
 button(h.render(),'Complete cash sale')();await flush();h.render();
 assert.equal(h.calls.includes('prepareStationCashIntent'),false);assert.equal(h.calls.includes('stationCashCheckout'),false);assert.equal(h.review.initial.requestId,aid(10));
 h.services.prepareStationCashIntent=async(_i,_s,_g,payload)=>{h.calls.push('prepared');saved=payload;};
 h.services.stationCashCheckout=async()=>({...completion,operator:{kind:'INDIVIDUAL_OPERATOR',employeeId:aid(6),sessionId:aid(5)},totalMinor:90,changeMinor:10});
 h.review.onReady(approvalResult(requested.idempotencyKey,'APPROVED'));await flush();
 assert.equal(saved.idempotencyKey,requested.idempotencyKey);assert.equal(saved.approvalRequestId,aid(10));assert.equal(saved.configurationVersion,4);assert.equal(saved.expectedTotalMinor,90);
});
test('lost approval preparation preserves candidate key and never opens financial custody',async()=>{
 const h=approvalHarness();let requested;h.services.stationOperation=async(_i,_g,operation)=>{requested=operation.checkout;throw Error('Connection lost');};
 button(h.render(),'Complete cash sale')();await flush();h.render();
 assert.equal(h.review.candidate.idempotencyKey,requested.idempotencyKey);assert.equal(h.review.initial,null);
 button(h.render(),'Complete cash sale')();await flush();assert.equal(h.calls.filter(c=>c==='uuid').length,1);assert.equal(h.calls.includes('prepareStationCashIntent'),false);
 h.review.onCancel();h.render();assert.equal(h.state[12],null);assert.equal(h.state[11].length,1);
});
test('approval panel is withheld during preparation and starts with canonical response',async()=>{
 const h=approvalHarness(),prepared=deferred();let candidate;h.services.stationOperation=async(_i,_g,o)=>{candidate=o.checkout;return prepared.promise;};
 button(h.render(),'Complete cash sale')();h.render();assert.equal(h.review,undefined);
 prepared.resolve(approvalResult(candidate.idempotencyKey));await flush();h.render();assert.equal(h.review.initial.quote.totalMinor,90);
});
test('changed cart or wrong approval session cannot reserve payment',async()=>{
 const h=approvalHarness();h.services.stationOperation=async(_i,_g,o)=>approvalResult(o.checkout.idempotencyKey);
 button(h.render(),'Complete cash sale')();await flush();h.render();const candidate=h.review.candidate;
 h.review.onReady({...approvalResult(candidate.idempotencyKey,'APPROVED'),originalSessionId:aid(99)});await flush();assert.equal(h.calls.includes('prepareStationCashIntent'),false);
 h.state[11]=[{...h.state[11][0],quantity:2}];h.render();h.review.onReady(approvalResult(candidate.idempotencyKey,'APPROVED'));await flush();assert.equal(h.calls.includes('prepareStationCashIntent'),false);assert.equal(h.state[11][0].quantity,2);
});
test('role-allowed discount continues without a PIN review and keeps the new versioned key',async()=>{
 const h=approvalHarness();let saved;h.services.stationOperation=async(_i,_g,o)=>({...approvalResult(o.checkout.idempotencyKey,'ALLOWED'),requestId:null});
 h.services.prepareStationCashIntent=async(_i,_s,_g,payload)=>{saved=payload;};
 button(h.render(),'Complete cash sale')();await flush();assert.equal(saved.approvalRequestId,undefined);assert.equal(saved.configurationVersion,4);assert.equal(saved.expectedTotalMinor,90);
});
