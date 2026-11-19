import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL(
  "../../../database/migrations/0056_tso_cash_shift_operator_reporting.sql", import.meta.url,
), "utf8");
const data = await readFile(new URL(
  "../../../src/features/shifts/data.ts", import.meta.url,
), "utf8");
const manager = await readFile(new URL(
  "../../../src/features/shifts/shift-manager.tsx", import.meta.url,
), "utf8");

test("TSO-8 shift enrichment preserves the guarded audit report", () => {
  assert.match(migration, /get_shift_audit_report_internal_pre_tso8_v1/);
  assert.match(migration, /report := public\.get_shift_audit_report_internal_pre_tso8_v1/);
  assert.match(migration, /openingOperator/);
  assert.match(migration, /closingOperator/);
  assert.match(migration, /movement\.operator_session_id/);
  assert.doesNotMatch(migration, /update public\.|delete from public\.|insert into public\./i);
});

test("TSO-8 shift contracts expose lifecycle and cash-movement evidence", () => {
  assert.match(data, /export type ShiftOperatorAttribution/);
  assert.match(data, /openingOperator: ShiftOperatorAttribution/);
  assert.match(data, /closingOperator: ShiftOperatorAttribution/);
  assert.match(data, /operator: ShiftOperatorAttribution/);
});

test("TSO-8 shift UI labels mode and integrity", () => {
  assert.match(manager, /Opening operator/);
  assert.match(manager, /Closing operator/);
  assert.match(manager, /shiftOperatorEvidence\(movement\.operator\)/);
  assert.match(manager, /operator\.integrity\.toLowerCase\(\)/);
});
