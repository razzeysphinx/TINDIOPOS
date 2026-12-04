import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { neonMobileAuthEnabled } from "../src/features/session/neon-mobile-auth.ts";
import { inspectMobileAuthTransition } from "../src/features/session/auth-transition.ts";

const environmentSource = ts.transpileModule(readFileSync(new URL("../src/lib/env.ts", import.meta.url), "utf8")
  .replace("export const mobileEnvironment =", "globalThis.result ="), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const configuration = {
  provider: "neon", cutoverMode: "enabled", proofMode: undefined,
  baseUrl: "https://mobile.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth",
  origin: "https://mobile.example.com", productionBuild: true,
};
function environment(overrides = {}) {
  const context = { URL, process: { env: {
    EXPO_PUBLIC_TINDIO_API_URL: "https://api.example.com",
    EXPO_PUBLIC_NEON_AUTH_BASE_URL: configuration.baseUrl,
    EXPO_PUBLIC_TINDIO_AUTH_ORIGIN: configuration.origin,
    ...overrides,
  } } };
  runInNewContext(environmentSource, context);
  return context.result;
}

test("Mobile defaults to Neon and rejects the retired provider or missing Auth configuration", () => {
  assert.equal(environment().authProvider, "neon");
  assert.equal(environment().authCutoverMode, "enabled");
  assert.throws(() => environment({ EXPO_PUBLIC_TINDIO_AUTH_PROVIDER: "supabase" }), /only Neon/);
  assert.throws(() => environment({ EXPO_PUBLIC_NEON_AUTH_BASE_URL: "" }), /incomplete/);
  assert.throws(() => environment({ EXPO_PUBLIC_TINDIO_AUTH_ORIGIN: "" }), /incomplete/);
});

test("Mobile validates managed Neon endpoints and HTTPS production origins", () => {
  assert.equal(neonMobileAuthEnabled(configuration), true);
  for (const override of [
    { provider: "supabase" }, { baseUrl: "https://attacker.invalid/auth" },
    { origin: "http://localhost:3000" }, { origin: "https://mobile.example.com/path" },
  ]) assert.equal(neonMobileAuthEnabled({ ...configuration, ...override }), false);
});

test("Neon reauthentication inspection never clears saved sessions or financial custody", async () => {
  const values = new Map([["legacy", "old-session"], ["outbox", "pending-sale"], ["offline-grant", "grant"]]);
  const snapshot = await inspectMobileAuthTransition({
    neonStorageKey: "neon", supabaseStorageKey: "legacy", targetProvider: "neon",
    storage: { async getItem(key) { return values.get(key) ?? null; }, async setItem() { assert.fail("inspection must not write"); } },
  });
  assert.equal(snapshot.state, "NEON_REAUTHENTICATION_REQUIRED");
  assert.equal(snapshot.preservesFinancialCustody, true);
  assert.equal(values.get("legacy"), "old-session");
  assert.equal(values.get("outbox"), "pending-sale");
});
