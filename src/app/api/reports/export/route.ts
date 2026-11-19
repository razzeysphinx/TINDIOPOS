import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { loadReportStores } from "@/features/reports/data";
import {
  canQueryReportingScope,
  getReportingSnapshot,
  hasAuthorizedReportStoreSelection,
  resolveScopedReportFilter,
  type ReportSnapshot,
} from "@/features/reports/reporting";
import { getBusinessContext, hasPermission } from "@/lib/auth/dal";
import { csvExportResponse, type ExportDefinitionId } from "@/lib/export-framework";

const exportKindSchema = z.enum([
  "sales",
  "inventory",
  "employees",
  "payments",
  "registers",
  "customers",
  "products",
  "security",
]);

type StoreSnapshot = {
  store: { id: string; name: string };
  snapshot: ReportSnapshot;
};

const exportDefinitionByKind = {
  customers: "reports-customers",
  employees: "reports-employees",
  inventory: "reports-inventory",
  payments: "reports-payments",
  products: "reports-products",
  registers: "reports-registers",
  sales: "reports-sales",
  security: "reports-security",
} as const satisfies Record<z.infer<typeof exportKindSchema>, ExportDefinitionId>;

/** Every exported row has a store identifier. Consolidated totals are
 * intentionally represented by multiple, branch-specific rows instead of an
 * ambiguous organization-wide total. */
function rowsForExport(kind: z.infer<typeof exportKindSchema>, storeSnapshots: StoreSnapshot[]) {
  switch (kind) {
    case "sales":
      return [
        ["store_id", "store_name", "gross_sales_minor", "completed_sales_minor", "refunds_minor", "net_sales_minor", "discounts_minor", "taxes_minor", "transactions", "average_order_minor"],
        ...storeSnapshots.map(({ store, snapshot }) => [store.id, store.name, snapshot.summary.gross_sales_minor, snapshot.summary.sales_total_minor, snapshot.summary.refunds_minor, snapshot.summary.net_sales_minor, snapshot.summary.discounts_minor, snapshot.summary.taxes_minor, snapshot.summary.transaction_count, snapshot.summary.average_order_minor]),
      ];
    case "inventory":
      return [
        ["store_id", "store_name", "metric", "value"],
        ...storeSnapshots.flatMap(({ store, snapshot }) => [
          [store.id, store.name, "Stock positions", snapshot.inventory.stock_item_count],
          [store.id, store.name, "Units on hand", snapshot.inventory.on_hand_quantity],
          [store.id, store.name, "Low stock", snapshot.inventory.low_stock_count],
          [store.id, store.name, "Out of stock", snapshot.inventory.out_of_stock_count],
          [store.id, store.name, "Negative stock", snapshot.inventory.negative_stock_count],
          [store.id, store.name, "Dead stock", snapshot.inventory.dead_stock_count],
          [store.id, store.name, "Inventory valuation (minor units)", snapshot.inventory.inventory_valuation_minor ?? ""],
          ...snapshot.inventory.movement_by_type.map((movement) => [store.id, store.name, `Movement: ${movement.movement_type}`, movement.quantity_delta]),
        ]),
      ];
    case "products":
      return [
        ["store_id", "store_name", "product_id", "variant_id", "product", "quantity_sold", "quantity_refunded", "net_sales_minor"],
        ...storeSnapshots.flatMap(({ store, snapshot }) => snapshot.top_products.map((product) => [store.id, store.name, product.product_id, product.variant_id ?? "", product.name, product.quantity_sold, product.quantity_refunded, product.net_sales_minor])),
      ];
    case "employees":
      return [
        ["store_id", "store_name", "operator", "attribution_kind", "attribution_integrity", "employee_id", "attribution_store_id", "operator_session_count", "transactions", "sales_minor"],
        ...storeSnapshots.flatMap(({ store, snapshot }) => snapshot.sales_by_employee.map((operator) => [store.id, store.name, operator.name, operator.attribution_kind, operator.attribution_integrity, operator.employee_id ?? "", operator.store_id ?? "", operator.operator_session_count, operator.transaction_count, operator.sales_minor])),
      ];
    case "payments":
      return [
        ["store_id", "store_name", "payment_method", "payment_type", "payment_count", "amount_minor"],
        ...storeSnapshots.flatMap(({ store, snapshot }) => snapshot.payments.map((payment) => [store.id, store.name, payment.name, payment.type, payment.payment_count, payment.amount_minor])),
      ];
    case "registers":
      return [
        ["store_id", "store_name", "register_id", "register", "transactions", "sales_minor"],
        ...storeSnapshots.flatMap(({ store, snapshot }) => snapshot.sales_by_register.map((register) => [store.id, store.name, register.register_id, register.name, register.transaction_count, register.sales_minor])),
      ];
    case "customers":
      return [
        ["store_id", "store_name", "customer_id", "customer", "transactions", "sales_minor"],
        ...storeSnapshots.flatMap(({ store, snapshot }) => snapshot.sales_by_customer.map((customer) => [store.id, store.name, customer.customer_id, customer.name, customer.transaction_count, customer.sales_minor])),
      ];
    case "security":
      return [
        ["store_id", "store_name", "metric", "count", "amount_minor", "operator", "attribution_kind", "attribution_integrity", "employee_id", "attribution_store_id", "operator_session_count"],
        ...storeSnapshots.flatMap(({ store, snapshot }) => [
          [store.id, store.name, "Refunds", snapshot.security.refund_count, snapshot.summary.refunds_minor],
          [store.id, store.name, "Voids", snapshot.security.void_count, ""],
          [store.id, store.name, "Price overrides", snapshot.security.price_override_count, ""],
          [store.id, store.name, "High discounts", snapshot.security.high_discount_count, ""],
          [store.id, store.name, "Manager approvals", snapshot.security.manager_approval_count, ""],
          [store.id, store.name, "Cash discrepancies", snapshot.security.cash_discrepancy_count, snapshot.security.cash_discrepancy_minor],
          ...snapshot.refunds_by_operator.map((operator) => [store.id, store.name, "Refunds by operator", operator.refund_count, operator.refunds_minor, operator.name, operator.attribution_kind, operator.attribution_integrity, operator.employee_id ?? "", operator.store_id ?? "", operator.operator_session_count]),
          ...snapshot.security.events.map((event) => [store.id, store.name, `Audit event: ${event.event_type}`, event.event_count, ""]),
        ]),
      ];
  }
}

export async function GET(request: NextRequest) {
  const context = await getBusinessContext();
  if (!context) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  if (!hasPermission(context, "reports.view")) return NextResponse.json({ error: "Reporting access is not permitted." }, { status: 403 });

  const kind = exportKindSchema.safeParse(request.nextUrl.searchParams.get("kind"));
  if (!kind.success) return NextResponse.json({ error: "Choose a supported report export." }, { status: 400 });
  if (!canQueryReportingScope(context)) return NextResponse.json({ error: "An assigned store is required for reporting." }, { status: 403 });

  const requestedScope = { store: request.nextUrl.searchParams.get("store") ?? undefined };
  if (!hasAuthorizedReportStoreSelection(context, requestedScope)) {
    return NextResponse.json({ error: "The requested store is not available to this employee." }, { status: 403 });
  }

  const filter = resolveScopedReportFilter(context, {
    start: request.nextUrl.searchParams.get("start") ?? undefined,
    end: request.nextUrl.searchParams.get("end") ?? undefined,
    store: request.nextUrl.searchParams.get("store") ?? undefined,
    operator: request.nextUrl.searchParams.get("operator") ?? undefined,
  });
  const stores = (await loadReportStores(context)).filter((store) => !filter.storeId || store.id === filter.storeId);
  if (stores.length === 0) return NextResponse.json({ error: "No authorized store is available for this export." }, { status: 403 });

  const storeSnapshots = await Promise.all(stores.map(async (store) => ({
    store,
    snapshot: await getReportingSnapshot(context, { ...filter, storeId: store.id }, "reports"),
  })));
  return csvExportResponse(exportDefinitionByKind[kind.data], rowsForExport(kind.data, storeSnapshots), {
    date: `${filter.startDate}-to-${filter.endDate}`,
    scope: filter.storeId ? stores[0]?.name ?? "Assigned-Store" : "All-Stores",
  });
}
