import { GlobalFilterBar } from "@/components/back-office/global-filter-bar";
import { Label } from "@/components/ui/label";
import { ReportExportActions } from "@/features/reports/report-export-actions";
import type { ReportFilter } from "@/features/reports/reporting";
import type { BusinessReportSection } from "@/features/reports/report-sections";

export function ReportFilterForm({
  action,
  filter,
  stores,
  showExports = false,
  allowAllStores = true,
  section,
  timezone,
}: {
  action: string;
  filter: ReportFilter;
  stores: Array<{ id: string; name: string }>;
  showExports?: boolean;
  allowAllStores?: boolean;
  section?: BusinessReportSection;
  timezone: string;
}) {
  const query = new URLSearchParams({ start: filter.startDate, end: filter.endDate });
  if (filter.storeId) query.set("store", filter.storeId);
  if (filter.operatorKind) query.set("operator", filter.operatorKind);
  const exportQuery = query.toString();

  return (
    <GlobalFilterBar
      action={action}
      allowAllStores={allowAllStores}
      additionalFields={(
        <div className="grid min-w-0 gap-1.5 lg:min-w-52 lg:flex-none">
          <Label htmlFor="report-filter-operator">Operator breakdown</Label>
          <select
            className="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            defaultValue={filter.operatorKind ?? ""}
            id="report-filter-operator"
            name="operator"
          >
            <option value="">All operator modes</option>
            <option value="INDIVIDUAL_OPERATOR">Individual operator</option>
            <option value="SHARED_LOCATION_OPERATOR">Shared location</option>
            <option value="LEGACY_EMPLOYEE">Legacy employee</option>
            <option value="LEGACY_UNATTRIBUTED">Legacy unattributed</option>
          </select>
          <span className="text-xs text-muted-foreground">Breakdown rows only; headline totals stay unchanged.</span>
        </div>
      )}
      fromDate={filter.startDate}
      hiddenFields={section ? { section } : undefined}
      namePrefix="report-filter"
      storeId={filter.storeId}
      stores={stores}
      toDate={filter.endDate}
      trailing={showExports ? (
        <ReportExportActions exportQuery={exportQuery} section={section} />
      ) : undefined}
      timezone={timezone}
    />
  );
}
