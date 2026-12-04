import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/features/offline/offline-service-worker.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;

function fixture({ failure = false, ready = true, supported = true } = {}) {
  const warnings = [], registrations = [], listeners = new Map(), exports = {};
  let cleanup;
  const navigator = supported ? { serviceWorker: { register(...args) {
    registrations.push(args);
    const result = failure ? Promise.reject(new Error("private certificate diagnostics")) : Promise.resolve({});
    // Observe the mock rejection independently so the red test can assert the
    // component's handling without terminating the Node test worker.
    result.catch(() => {});
    return result;
  } } } : {};
  runInNewContext(compiled, {
    exports, navigator, document: { readyState: ready ? "complete" : "loading" },
    require: name => { assert.equal(name, "react"); return { useEffect: effect => { cleanup = effect(); } }; },
    console: { warn: (...args) => warnings.push(args) },
    window: {
      addEventListener: (name, callback) => listeners.set(name, callback),
      removeEventListener: (name, callback) => { if (listeners.get(name) === callback) listeners.delete(name); },
    },
  });
  exports.OfflineServiceWorker();
  return { warnings, registrations, listeners, cleanup };
}

test("registration rejection is handled and reported without raw diagnostics", async () => {
  const state = fixture({ failure: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.warnings.length, 1);
  assert.match(state.warnings[0][0], /offline.*unavailable/i);
  assert.ok(!JSON.stringify(state.warnings).includes("private certificate diagnostics"));
});

test("successful registration retains the existing script and root scope", async () => {
  const state = fixture();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(JSON.stringify(state.registrations), '[["/service-worker.js",{"scope":"/"}]]');
  assert.equal(state.warnings.length, 0);
});

test("registration waits for load and removes the pending listener on unmount", () => {
  const state = fixture({ ready: false });
  assert.equal(state.registrations.length, 0);
  state.listeners.get("load")();
  assert.equal(state.registrations.length, 1);
  state.cleanup();
  assert.equal(state.listeners.size, 0);
});

test("unsupported browsers do not register a worker", () => {
  const state = fixture({ supported: false });
  assert.equal(state.registrations.length, 0);
  assert.equal(state.warnings.length, 0);
});
