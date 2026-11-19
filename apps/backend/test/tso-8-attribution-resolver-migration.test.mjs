import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL(
  "../../../database/migrations/0053_tso_operator_attribution_resolver.sql", import.meta.url,
), "utf8");

test("TSO-8 resolver keeps shared attribution employee-free", () => {
  assert.match(source, /session_row\.operator_kind = 'SHARED_LOCATION_OPERATOR'/);
  assert.match(source, /'employeeId', null/);
  assert.match(source, /target_legacy_employee_id is not null[\s\S]*'integrity', 'BROKEN'/);
  assert.match(source, /Shared sessions never inherit a legacy employee or enrolling owner/);
});

test("TSO-8 resolver distinguishes verified, legacy, and broken records", () => {
  for (const value of ["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR",
    "LEGACY_EMPLOYEE", "LEGACY_UNATTRIBUTED", "VERIFIED", "LEGACY", "BROKEN"]) {
    assert.match(source, new RegExp(value));
  }
  assert.match(source, /revoke all on function private\.resolve_pos_operator_attribution_v1/);
});
