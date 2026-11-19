import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL(
  "../../../database/migrations/0057_tso_audit_operator_history.sql", import.meta.url,
), "utf8");
const securityData = await readFile(new URL(
  "../../../src/features/approvals/data.ts", import.meta.url,
), "utf8");
const stationSchema = await readFile(new URL(
  "../../../src/features/devices/station-access-history-schema.ts", import.meta.url,
), "utf8");

test("TSO-8 audit readers enforce permission and store scope", () => {
  assert.match(migration, /has_permission\(target_organization_id, 'audit\.view'\)/g);
  assert.match(migration, /has_store_read_scope/g);
  assert.match(migration, /list_security_audit_history_v1/);
  assert.match(migration, /list_pos_access_history_back_office_v2/);
  assert.match(migration, /revoke all on function public\.list_security_audit_history_v1/);
});

test("TSO-8 audit readers resolve and filter canonical operators", () => {
  assert.match(migration, /resolve_pos_operator_attribution_v1/g);
  assert.match(migration, /target_operator_kind/);
  for (const value of ["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR",
    "LEGACY_EMPLOYEE", "LEGACY_UNATTRIBUTED"]) {
    assert.match(migration, new RegExp(value));
  }
});

test("TSO-8 web audit consumers validate operator evidence", () => {
  assert.match(securityData, /list_security_audit_history_v1/);
  assert.match(securityData, /operatorAttributionSchema/);
  assert.match(stationSchema, /operator: operatorAttributionSchema/);
  assert.match(stationSchema, /operatorKind: operatorAttributionKindSchema\.nullable/);
});
