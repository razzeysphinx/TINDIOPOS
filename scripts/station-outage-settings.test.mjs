import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(file, mocks = {}) {
  const output = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, fileName: file,
  }).outputText;
  const compiled = { exports: {} };
  new Function("require", "module", "exports", output)(name => name in mocks ? mocks[name] : require(name), compiled, compiled.exports);
  return compiled.exports;
}
const contract = load("packages/contracts/src/station-outage-settings.ts");
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const input = {
  operation: "configure", storeId: uuid(1), policyId: uuid(2), policyVersion: 3, expectedConfigVersion: null,
  enabled: true, currencyCode: "PHP", ttlSeconds: 300, maxSales: 10, maxSaleMinor: 10000, maxTotalMinor: 50000,
};
const context = { organization: { id: uuid(3) }, permissions: ["settings.manage"], storeIds: [uuid(1)], requestAuth: { transport: "cookie", authorizationHeader: "Bearer isolated-user" } };
const response = () => ({ ok: true, organizationId: uuid(3), storeId: uuid(1), currencyCode: "PHP",
  policy: { id: uuid(2), version: 3, eligible: true }, configuration: {
    policyId: uuid(2), policyVersion: 3, configVersion: 1, enabled: true,
    currencyCode: "PHP", ttlSeconds: 300, maxSales: 10, maxSaleMinor: 10000, maxTotalMinor: 50000,
  } });
let calls = [], invalidations = [], authCalls = 0, reply = response();
const actions = load("src/features/pos/station-outage-settings-actions.ts", {
  "next/cache": { revalidatePath: path => invalidations.push(path) },
  "@tindio/contracts/station-outage-settings": contract,
  "@/lib/auth/dal": {
    requireBackOfficePermission: async permission => { assert.equal(permission, "settings.manage"); authCalls++; return context; },
    hasStoreAccess: (ctx, store) => ctx.permissions.includes("stores.manage") || ctx.storeIds.includes(store),
  },
  "@/lib/database/context-client": { createBusinessContextClient: async ctx => {
    assert.equal(ctx, context);
    return { rpc: async (name, args) => { calls.push({ name, args }); return { data: reply, error: null }; } };
  } },
});
function reset() { calls = []; invalidations = []; authCalls = 0; reply = response(); process.env.TINDIO_STATION_OUTAGE_SETTINGS_ENABLED = "true"; }

test("configuration has no invented allowance and rejects unsafe money, count, lifetime and actor fields", () => {
  assert.equal(contract.stationOutageSettingsSaveInputSchema.safeParse(input).success, true);
  for (const patch of [{ ttlSeconds: 0 }, { ttlSeconds: 901 }, { ttlSeconds: 1.5 }, { maxSales: 0 }, { maxSales: 10001 },
    { maxSaleMinor: 0 }, { maxTotalMinor: 9_999_999_999_999 + 1 }, { maxSaleMinor: 50001 }, { maxTotalMinor: Infinity },
    { policyVersion: Number.MAX_SAFE_INTEGER + 1 }, { expectedConfigVersion: 0 }, { currencyCode: "php" }, { employeeId: uuid(4) }]) {
    assert.equal(contract.stationOutageSettingsSaveInputSchema.safeParse({ ...input, ...patch }).success, false, JSON.stringify(patch));
  }
  for (const key of ["currencyCode", "ttlSeconds", "maxSales", "maxSaleMinor", "maxTotalMinor"]) {
    const missing = { ...input }; delete missing[key];
    assert.equal(contract.stationOutageSettingsSaveInputSchema.safeParse(missing).success, false, key);
  }
});
test("cash text preserves exact hundredths and refuses rounding, exponents and ambiguous input", () => {
  for (const [text, amount] of [["0.01", 1], ["0.29", 29], ["100", 10000], ["1.2", 120], ["99999999999.99", 9_999_999_999_999]]) {
    assert.equal(contract.parseStationOutageAmount(text), amount);
    assert.equal(contract.parseStationOutageAmount(contract.formatStationOutageAmount(amount)), amount);
  }
  for (const text of ["", "0", "0.001", "1.999", "1e2", "-1", "1,000", " 1", "1.", ".5", "100000000000"]) assert.equal(contract.parseStationOutageAmount(text), null, text);
});
test("disable requires a previously observed config version and no monetary replacement", () => {
  const disabled = { operation: "disable", storeId: null, policyId: uuid(2), policyVersion: 4, expectedConfigVersion: 2 };
  assert.equal(contract.stationOutageSettingsSaveInputSchema.safeParse(disabled).success, true);
  assert.equal(contract.stationOutageSettingsSaveInputSchema.safeParse({ ...disabled, expectedConfigVersion: null }).success, false);
  assert.equal(contract.stationOutageSettingsSaveInputSchema.safeParse({ ...disabled, maxSales: 999 }).success, false);
});
test("settings response preserves stale policy binding for review but rejects a foreign policy", () => {
  const stale = response(); stale.configuration.policyVersion = 2;
  assert.equal(contract.stationOutageSettingsResponseSchema.safeParse(stale).success, true);
  stale.configuration.policyId = uuid(8);
  assert.equal(contract.stationOutageSettingsResponseSchema.safeParse(stale).success, false);
});
test("default-off action does no authentication or database work", async () => {
  reset(); delete process.env.TINDIO_STATION_OUTAGE_SETTINGS_ENABLED;
  assert.equal((await actions.saveStationOutageSettingsAction(input)).ok, false);
  assert.equal(authCalls, 0); assert.equal(calls.length, 0);
});
test("direct action callers cannot change unassigned stores or organization defaults", async () => {
  reset();
  for (const storeId of [uuid(8), null]) assert.equal((await actions.saveStationOutageSettingsAction({ ...input, storeId })).ok, false);
  assert.equal(calls.length, 0);
  assert.equal((await actions.saveStationOutageSettingsAction({ ...input, employeeId: uuid(9) })).ok, false);
  assert.equal(calls.length, 0);
});
test("action derives organization from authenticated context and forwards exact compare-and-set versions", async () => {
  reset();
  assert.equal((await actions.saveStationOutageSettingsAction(input)).ok, true);
  assert.deepEqual(calls, [{ name: "save_pos_outage_settings_v1", args: {
    target_organization_id: uuid(3), target_store_id: uuid(1), target_policy_id: uuid(2), target_policy_version: 3,
    target_expected_config_version: null, target_change: { operation: "configure", enabled: true,
      currencyCode: "PHP", ttlSeconds: 300, maxSales: 10, maxSaleMinor: 10000, maxTotalMinor: 50000 },
  } }]);
  assert.deepEqual(invalidations, ["/back-office/station-access"]);
});
test("action rejects owner denial, stale writes and changed/foreign RPC responses", async () => {
  for (const reason of ["ACCESS_FORBIDDEN", "STORE_SCOPE_INVALID", "CONFIG_VERSION_CONFLICT", "POLICY_VERSION_CONFLICT", "CURRENCY_CHANGED"]) {
    reset(); reply = { ok: false, reason };
    assert.equal((await actions.saveStationOutageSettingsAction(input)).ok, false); assert.equal(invalidations.length, 0);
  }
  for (const mutate of [value => value.organizationId = uuid(9), value => value.storeId = null,
    value => value.policy.version++, value => value.configuration.configVersion++,
    value => value.configuration.maxTotalMinor++, value => value.configuration.currencyCode = "USD"]) {
    reset(); mutate(reply);
    assert.equal((await actions.saveStationOutageSettingsAction(input)).ok, false); assert.equal(invalidations.length, 0);
  }
});
test("disable forwards no quota edits and accepts preserved stale policy/currency snapshots", async () => {
  reset(); reply.configuration = { ...reply.configuration, enabled: false, policyVersion: 2, currencyCode: "USD", configVersion: 2 };
  assert.equal((await actions.saveStationOutageSettingsAction({ operation: "disable", storeId: uuid(1), policyId: uuid(2), policyVersion: 3, expectedConfigVersion: 1 })).ok, true);
  assert.deepEqual(calls[0].args.target_change, { operation: "disable" });
});
test("SQL source repeats strong owner and scope checks, serializes edits, audits, and leaves issued authority untouched", () => {
  const sql = readFileSync("database/migrations/0081_upx_outage_limit_configuration.sql", "utf8");
  assert.equal(sql.match(/private\.pos_employee_is_owner\(target_organization_id,actor\)/g)?.length, 2);
  assert.equal(sql.match(/private\.current_employee_id\(target_organization_id\)/g)?.length, 2);
  assert.equal(sql.match(/private\.has_permission\(target_organization_id,'settings.manage'\)/g)?.length, 2);
  assert.equal(sql.match(/private\.has_permission\(target_organization_id,'stores.manage'\)/g)?.length, 2);
  assert.equal(sql.match(/private\.has_store_read_scope\(target_organization_id,s.id\)/g)?.length, 2);
  assert.match(sql, /p\.id=target_policy_id and p\.store_id is not distinct from target_store_id for update/);
  assert.match(sql, /limits\.config_version is distinct from target_expected_config_version/);
  assert.match(sql, /policy\.policy_version is distinct from target_policy_version/);
  assert.match(sql, /private\.write_audit_log\(target_organization_id,'STATION_OUTAGE_LIMITS_CHANGED'/);
  assert.match(sql, /to tindio_authenticated/);
  assert.doesNotMatch(sql, /(?:update|insert into|delete from) private\.pos_outage_(?:permits|sales)/i);
  assert.doesNotMatch(sql, /set_config|target_actor|target_employee|create or replace function/i);
});
