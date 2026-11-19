import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL(
  "../../../database/migrations/0055_tso_sales_refund_operator_reporting.sql", import.meta.url,
), "utf8");
const reporting = await readFile(new URL(
  "../../../src/features/reports/reporting.ts", import.meta.url,
), "utf8");
const attribution = await readFile(new URL(
  "../../../src/features/audit/operator-attribution.ts", import.meta.url,
), "utf8");
const exportRoute = await readFile(new URL(
  "../../../src/app/api/reports/export/route.ts", import.meta.url,
), "utf8");

test("TSO-8 report enrichment preserves the authorized financial snapshot", () => {
  assert.match(migration, /get_reporting_snapshot_pre_tso8_v1/);
  assert.match(migration, /snapshot := private\.get_reporting_snapshot_pre_tso8_v1/);
  assert.match(migration, /resolve_sale_operator_attribution_v1/);
  assert.match(migration, /resolve_pos_operator_attribution_v1/);
  assert.match(migration, /jsonb_set\(snapshot, '\{sales_by_employee\}'/);
  assert.match(migration, /jsonb_set\(snapshot, '\{refunds_by_operator\}'/);
  assert.doesNotMatch(migration, /update public\.|delete from public\.|insert into public\./i);
});

test("TSO-8 report contracts distinguish operator mode and integrity", () => {
  for (const value of ["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR",
    "LEGACY_EMPLOYEE", "LEGACY_UNATTRIBUTED", "VERIFIED", "LEGACY", "BROKEN"]) {
    assert.match(`${reporting}\n${attribution}`, new RegExp(value));
  }
  assert.match(reporting, /refunds_by_operator: z\.array/);
  assert.match(reporting, /operator_session_count/);
});

test("TSO-8 exports carry sales and refund attribution evidence", () => {
  assert.match(exportRoute, /"attribution_kind", "attribution_integrity"/);
  assert.match(exportRoute, /snapshot\.sales_by_employee/);
  assert.match(exportRoute, /snapshot\.refunds_by_operator/);
  assert.match(exportRoute, /operator\.employee_id \?\? ""/);
});
