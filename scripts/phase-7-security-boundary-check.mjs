import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

async function findBackOfficePages(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return findBackOfficePages(entryPath);
    return entry.isFile() && entry.name === "page.tsx" ? [entryPath] : [];
  }));
  return nested.flat();
}

const [
  checkoutAction,
  checkoutService,
  checkoutRoute,
  authDal,
  workspaceAuthorization,
  backOfficeStoreScope,
  receiptActions,
  shiftActions,
  inventoryActions,
  catalogActions,
  catalogService,
  managementActions,
  paymentActions,
  businessProfileActions,
  deviceActions,
  deviceRoute,
  deviceContract,
  advancedSalesActions,
  posPage,
  posEntry,
  posV2CoreRoute,
  posCapabilities,
  posData,
  ticketActions,
  posTerminal,
  posDrawer,
  posCatalogRoute,
  posModifiersRoute,
  posCustomersRoute,
  posCustomerDisplayRoute,
  customerDisplayContract,
  offlineCheckoutRoute,
  offlineCheckoutService,
  reportsExportRoute,
  catalogExportRoute,
  customersExportRoute,
  suppliersExportRoute,
  organizationExportRoute,
  taxBoundaryTest,
  checkoutTest,
  refundTest,
  shiftTest,
  inventoryTest,
  deviceTest,
  paymentTest,
  featureTest,
  rlsTest,
] = await Promise.all([
  source("../src/features/checkout/actions.ts"),
  source("../src/features/checkout/checkout-service.ts"),
  source("../src/app/api/pos/v2/checkout/route.ts"),
  source("../src/lib/auth/dal.ts"),
  source("../database/migrations/0059_tso_neon_workspace_authorization_context.sql"),
  source("../src/lib/server/back-office-store-scope.ts"),
  Promise.all([source("../src/features/receipts/actions.ts"), source("../src/features/receipts/service.ts")]).then((sources) => sources.join("\n")),
  Promise.all([source("../src/features/shifts/actions.ts"), source("../src/features/shifts/service.ts")]).then((sources) => sources.join("\n")),
  Promise.all([source("../src/features/inventory/advanced-inventory-actions.ts"), source("../src/features/inventory/pos-transfer-service.ts")]).then((sources) => sources.join("\n")),
  source("../src/features/catalog/actions.ts"),
  source("../src/features/catalog/service.ts"),
  source("../src/features/management/actions.ts"),
  source("../src/features/payments/actions.ts"),
  source("../src/features/business-profile/actions.ts"),
  source("../src/features/devices/actions.ts"),
  source("../src/app/api/pos/v2/device/route.ts"),
  source("../packages/contracts/src/device.ts"),
  source("../src/features/advanced-sales/actions.ts"),
  source("../src/app/(pos)/pos/page.tsx"),
  source("../src/features/pos/pos-entry.tsx"),
  source("../src/app/api/pos/v2/bootstrap/route.ts"),
  source("../src/features/pos/pos-capabilities.ts"),
  source("../src/features/pos/data.ts"),
  Promise.all([source("../src/features/advanced-sales/ticket-actions.ts"), source("../src/features/advanced-sales/ticket-service.ts")]).then((sources) => sources.join("\n")),
  source("../src/features/pos/pos-terminal.tsx"),
  source("../src/features/pos/pos-operational-drawer.tsx"),
  source("../src/app/api/pos/v2/catalog/route.ts"),
  source("../src/app/api/pos/v2/modifiers/route.ts"),
  source("../src/app/api/pos/v2/customers/route.ts"),
  source("../src/app/api/pos/v2/customer-display/route.ts"),
  source("../packages/contracts/src/customer-display.ts"),
  source("../src/app/api/pos/v2/offline-checkout/route.ts"),
  source("../src/features/offline/pos-v2-offline-checkout-service.ts"),
  source("../src/app/api/reports/export/route.ts"),
  source("../src/app/api/catalog/export/route.ts"),
  source("../src/app/api/customers/export/route.ts"),
  source("../src/app/api/inventory/suppliers/export/route.ts"),
  source("../src/app/api/organization-export/route.ts"),
  source("../database/tests/phase_7_security_boundary_hardening.test.sql"),
  source("../database/tests/phase_4_cash_checkout.test.sql"),
  source("../database/tests/phase_5_receipts_refunds.test.sql"),
  source("../database/tests/phase_6_register_shifts.test.sql"),
  source("../database/tests/phase_2_rls.test.sql"),
  source("../database/tests/improvement_12_device_register_management.test.sql"),
  source("../database/tests/improvement_5_payment_configuration.test.sql"),
  source("../database/tests/improvement_11_business_profile_features.test.sql"),
  source("../database/tests/phase_1_rls.test.sql"),
]);

test("checkout keeps session-derived organization scope and capability-derived store validation on every entry point", () => {
  assert.match(checkoutAction, /requireBusinessContext\(\)/);
  assert.match(checkoutRoute, /getPosV2BusinessContext\(request\)/);
  assert.match(checkoutRoute, /completeCheckout\(context, input\)/);
  assert.match(checkoutService, /context\.storeIds\.includes\(parsed\.storeId\)/);
  assert.match(checkoutService, /target_organization_id: context\.organization\.id/);
  assert.match(checkoutService, /\.rpc\("checkout_advanced_sale"/);
  assert.match(checkoutService, /hasPermission\(context, "pos\.access"/);
  assert.match(checkoutService, /hasPermission\(context, "payments\.accept"/);
  assert.match(checkoutService, /data\.discountId && !hasPermission\(context, "discounts\.apply"/);
  assert.match(checkoutService, /data\.openTicketId && !hasPermission\(context, "tickets\.manage"/);
  assert.match(authDal, /export function hasOrganizationWideStoreScope/);
  assert.match(authDal, /context\.permissions\.includes\("stores\.manage"\)/);
  assert.match(authDal, /\.rpc\("get_current_workspace_authorization_v1",\s*\{\s*target_organization_id: employee\.organization_id/);
  assert.match(authDal, /authorizationError\s*\|\| !isWorkspaceAuthorizationResult\(authorizationData\)\s*\|\| authorizationData\.employeeId !== employee\.id/);
  assert.match(authDal, /isStringArray\(result\.storeIds\)/);
  assert.match(authDal, /const\s*\{[^}]*storeIds,\s*\}\s*= authorizationData/);
  assert.match(workspaceAuthorization, /current_profile_id uuid := private\.current_profile_id\(\)/);
  assert.match(workspaceAuthorization, /organization\.status = 'active'/);
  assert.match(workspaceAuthorization, /employee\.organization_id = target_organization_id\s*and employee\.profile_id = current_profile_id\s*and employee\.status = 'active'/);
  assert.match(workspaceAuthorization, /if current_employee_id is null then\s*return jsonb_build_object\('ok', false, 'reason', 'ACTIVE_MEMBERSHIP_REQUIRED'\)/);
  assert.match(
    workspaceAuthorization,
    /if 'stores\.manage' = any\(permission_codes\) then\s*select coalesce\(array_agg\(store\.id order by store\.id\), '\{\}'::uuid\[\]\)\s*into store_ids\s*from public\.stores store\s*where store\.organization_id = target_organization_id;/,
    "organization-wide store scope remains derived from organization stores",
  );
  assert.match(workspaceAuthorization, /else\s*select coalesce\(\s*array_agg\(distinct employee_store\.store_id order by employee_store\.store_id\),\s*'\{\}'::uuid\[\]\s*\)\s*into store_ids\s*from public\.employee_stores employee_store\s*where employee_store\.organization_id = target_organization_id\s*and employee_store\.employee_id = current_employee_id;/);
  assert.match(workspaceAuthorization, /'storeIds', to_jsonb\(store_ids\)/);
  assert.match(workspaceAuthorization, /security definer\s*set search_path = ''/i);
  assert.match(workspaceAuthorization, /revoke all on function public\.get_current_workspace_authorization_v1\(uuid\)\s*from public, anon, authenticated, service_role, tindio_anon,\s*tindio_authenticated, tindio_service, tindio_station_api;/);
  assert.deepEqual([...workspaceAuthorization.matchAll(/grant execute on function public\.get_current_workspace_authorization_v1\(uuid\)\s*to ([^;]+);/g)].map((match) => match[1]), ["tindio_authenticated"]);
  assert.match(backOfficeStoreScope, /hasOrganizationWideStoreScope\(context\)/);
});

test("POS capability gates are enforced consistently in the UI, server actions, and API routes", () => {
  assert.match(posPage, /<PosEntry\s+stationFirst=/);
  assert.match(posEntry, /return <PosV2TerminalShell\s*\/>/);
  assert.match(posV2CoreRoute, /permissions\.includes\("pos\.access"\)/);
  assert.match(posV2CoreRoute, /permissions\.includes\("sales\.create"\)/);
  assert.match(posV2CoreRoute, /POS_ACCESS_FORBIDDEN/);
  assert.match(posCapabilities, /canAcceptPayments: canCreateSales && has\("payments\.accept"\)/);
  assert.match(posCapabilities, /canApplyDiscounts: canCreateSales && has\("discounts\.apply"\)/);
  assert.match(posCapabilities, /features\.open_tickets && canCreateSales && has\("tickets\.manage"\)/);
  assert.match(posData, /hasPermission\(context, "tickets\.manage"/);
  assert.match(ticketActions, /hasPermission\(context, "pos\.access"/);
  assert.match(ticketActions, /hasPermission\(context, "tickets\.manage"/);
  assert.match(posTerminal, /canApplyDiscounts/);
  assert.match(posTerminal, /canEditQuantity/);
  assert.match(posTerminal, /canRemoveItems/);
  assert.match(posDrawer, /canCreateSales/);
  assert.match(posDrawer, /canViewReceipts/);
  assert.match(posDrawer, /canUseShiftControls/);

  assert.match(posCustomersRoute, /getPosV2BusinessContext/, "customer API resolves V2 command context");
  assert.match(posCustomersRoute, /hasPermission\(context, "pos\.access"/, "customer API requires POS access");
  assert.match(posCustomersRoute, /hasPermission\(context, "sales\.create"/, "customer API requires sales authority");

  assert.match(posCustomerDisplayRoute, /getPosV2BusinessContext/, "customer display API resolves V2 command context");
  assert.match(posCustomerDisplayRoute, /CUSTOMER_DISPLAY_UPDATE_PERMISSIONS\[0\]/, "customer display API requires its first shared permission");
  assert.match(posCustomerDisplayRoute, /CUSTOMER_DISPLAY_UPDATE_PERMISSIONS\[1\]/, "customer display API requires its second shared permission");
  assert.match(customerDisplayContract, /CUSTOMER_DISPLAY_UPDATE_PERMISSIONS\s*=\s*\["pos\.access", "sales\.create"\]/, "customer display permissions remain POS access plus sales authority");

  assert.match(posCatalogRoute, /getPosV2Catalog/);
  assert.match(posModifiersRoute, /getPosV2Modifiers/);
});

test("sensitive server actions require a business context and their established permission boundary", () => {
  for (const [name, content, permission] of [
    ["refund", receiptActions, "sales.refund"],
    ["cash movement and shift close", shiftActions, "shifts.close"],
    ["catalog price override", catalogActions, "products.manage"],
    ["role management", managementActions, "roles.manage"],
    ["employee management", managementActions, "employees.manage"],
    ["store management", managementActions, "stores.manage"],
    ["payment configuration", paymentActions, "settings.manage"],
    ["feature settings", businessProfileActions, "settings.manage"],
    ["device operations", deviceActions, "devices.manage"],
    ["discount and tax settings", advancedSalesActions, "products.manage"],
  ]) {
    assert.match(content, /requireBusinessContext\(\)/, `${name} requires an authenticated workspace`);
    assert.match(content, new RegExp(`hasPermission\\(context, "${permission.replace(".", "\\.")}"`, "i"), `${name} checks ${permission}`);
  }

  // Inventory adjustments were intentionally narrowed from the legacy
  // inventory.manage proxy to the granular adjustment capability catalogue.
  // Keep this security gate aligned with the canonical controlled-adjustment
  // command instead of forcing the application back onto a retired RPC.
  assert.match(inventoryActions, /async function requireInventoryAdjuster\(\)/);
  assert.match(inventoryActions, /requireBusinessContext\(\)/, "inventory adjustment requires an authenticated workspace");
  assert.match(
    inventoryActions,
    /hasAnyInventoryCapability\(context,\s*\[[\s\S]*?"inventory\.adjust\.create"[\s\S]*?"inventory\.adjust\.post"[\s\S]*?\]\)/,
    "inventory adjustment checks the granular create/post capability boundary",
  );
  assert.match(
    inventoryActions,
    /\.rpc\("record_inventory_adjustment_v3"\s*,/,
    "inventory adjustment uses the current v3 command contract",
  );

  assert.doesNotMatch(
    inventoryActions,
    /\.rpc\("record_inventory_adjustment"\s*,/,
    "retired base inventory adjustment RPC must not be called",
  );

  assert.doesNotMatch(
    inventoryActions,
    /\.rpc\("record_inventory_adjustment_v2"\s*,/,
    "retired v2 inventory adjustment RPC must not be called",
  );
  assert.match(catalogService, /price_override_minor/);
  assert.match(catalogService, /organization_id: context\.organization\.id/);
});

test("device validation rejects a caller-supplied organization that differs from the active workspace", () => {
  assert.match(deviceRoute, /input\.data\.organizationId !== context\.organization\.id/);
  assert.match(deviceRoute, /target_organization_id: context\.organization\.id/);
  assert.match(deviceRoute, /\.rpc\(POS_DEVICE_VALIDATION_RPC/);
  assert.match(deviceContract, /POS_DEVICE_VALIDATION_RPC\s*=\s*"validate_pos_device"/);
});

test("every authenticated export and offline API has its capability or service authorization boundary", () => {
  assert.match(
    offlineCheckoutRoute,
    /getPosV2BusinessContext\(\s*request\s*,?\s*\)/,
    "offline checkout resolves the authenticated POS V2 business context",
  );
  assert.match(offlineCheckoutRoute, /processPosV2OfflineCheckout/);
  assert.match(offlineCheckoutService, /completeCheckout\(context,input,\{guardOfflineTotal:true\}\)/, "offline checkout keeps the authoritative total guard enabled");

  for (const [name, content, capability] of [
    ["report export", reportsExportRoute, "reports.view"],
    ["catalog export", catalogExportRoute, "products.manage"],
    ["customer export", customersExportRoute, "customers.manage"],
    ["supplier export", suppliersExportRoute, "inventory.manage"],
  ]) {
    assert.match(content, /getBusinessContext\(\)/, `${name} resolves the active organization`);
    assert.match(content, new RegExp(`hasPermission\\(context, "${capability.replace(".", "\\.")}"`), `${name} checks ${capability}`);
  }

  assert.match(organizationExportRoute, /getBusinessContext\(\)/);
  assert.match(organizationExportRoute, /context\.tenantReadiness\.canExport/);
  assert.match(organizationExportRoute, /\.rpc\("prepare_organization_export"/);
});

test("the database attack suite covers every Phase 7 negative path", () => {
  assert.match(rlsTest, /an admin cannot assign a role containing permissions they do not hold/);
  assert.match(taxBoundaryTest, /cashier administrative role changes are rejected by RLS/);
  assert.match(rlsTest, /cross-organization inserts are rejected/);
  assert.match(checkoutTest, /another organization cannot charge this store/);
  assert.match(checkoutTest, /cashier cannot insert sales outside the checkout routine/);
  assert.match(refundTest, /cashiers without sales\.refund cannot process refunds/);
  assert.match(shiftTest, /direct checkout is rejected after the current shift closes/);
  assert.match(inventoryTest, /cashier cannot adjust inventory/);
  assert.match(deviceTest, /a revoked device credential is rejected/);
  assert.match(paymentTest, /a cashier cannot reconfigure payment methods/);
  assert.match(featureTest, /an unrelated user cannot update business features/);
  assert.match(taxBoundaryTest, /cashier tax-rate changes are rejected by RLS/);
});

test("every Back Office page declares or delegates to a server-side authorization boundary", async () => {
  const pages = await findBackOfficePages(
    path.resolve(process.cwd(), "src/app/(back-office)/back-office"),
  );
  assert.ok(pages.length > 0, "Back Office pages were found");

  const sharedInventoryPagePath = path.resolve(
    process.cwd(),
    "src/app/(back-office)/back-office/inventory/page.tsx",
  );
  const sharedInventoryPage = await readFile(sharedInventoryPagePath, "utf8");
  assert.match(
    sharedInventoryPage,
    /requireBackOfficeContext\(\)/,
    "shared Inventory workspace loader declares a server-side authorization boundary",
  );

  await Promise.all(pages.map(async (page) => {
    const content = await readFile(page, "utf8");
    if (/requireBackOffice(?:Permission|Context)\(/.test(content)) return;

    // Purchasing is intentionally a route wrapper around the canonical
    // InventoryWorkspacePage server loader. Accept that delegation only when
    // the wrapper both imports and renders that exact guarded loader.
    assert.match(
      content,
      /from "@\/app\/\(back-office\)\/back-office\/inventory\/page"/,
      `${path.relative(process.cwd(), page)} imports a guarded shared Back Office loader`,
    );
    assert.match(
      content,
      /<InventoryWorkspacePage\b/,
      `${path.relative(process.cwd(), page)} renders the guarded shared Back Office loader`,
    );
  }));
});
