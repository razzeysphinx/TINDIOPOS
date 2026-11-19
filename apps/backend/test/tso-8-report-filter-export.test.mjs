import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readRoot = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const reporting = readRoot("src/features/reports/reporting.ts");
const reportFilter = readRoot("src/features/reports/report-filter-form.tsx");
const reportExport = readRoot("src/app/api/reports/export/route.ts");
const organizationExport = readRoot("src/app/api/organization-export/route.ts");
const migration = readRoot("database/migrations/0058_tso_organization_export_attribution.sql");

test("report operator filtering is limited to canonical attribution breakdowns", () => {
  assert.match(reporting, /filterOperatorBreakdowns/);
  assert.match(reporting, /sales_by_employee: snapshot\.sales_by_employee\.filter/);
  assert.match(reporting, /refunds_by_operator: snapshot\.refunds_by_operator\.filter/);
  const filterImplementation = reporting.slice(
    reporting.indexOf("function filterOperatorBreakdowns"),
    reporting.indexOf("function mergeReportingSnapshots"),
  );
  assert.doesNotMatch(filterImplementation, /summary/);
  assert.match(reportFilter, /Breakdown rows only; headline totals stay unchanged\./);
  assert.match(reportExport, /operator: request\.nextUrl\.searchParams\.get\("operator"\)/);
});

test("organization export retains non-secret operator attribution dependencies", () => {
  for (const section of [
    "pos_devices",
    "pos_access_policies",
    "pos_shared_permission_profiles",
    "pos_operator_sessions",
    "pos_access_events",
    "shifts",
    "cash_movements",
    "audit_logs",
  ]) {
    assert.match(organizationExport, new RegExp(`"${section}"`));
    assert.match(migration, new RegExp(`when '${section}'`));
  }
  assert.doesNotMatch(organizationExport, /pos_shared_pin_credentials|pos_offline_unlock_grants/);
  assert.doesNotMatch(migration, /source_table := 'private\.pos_shared_pin_credentials'|source_table := 'private\.pos_offline_unlock_grants'/);
  assert.match(migration, /private\.has_organization_export_access/);
  assert.match(migration, /grant execute[\s\S]*to tindio_authenticated/);
  assert.doesNotMatch(migration, /grant execute[\s\S]*to tindio_station_api/);
});
