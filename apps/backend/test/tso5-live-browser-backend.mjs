// Isolated live proof server. All fixture and checkout writes stay inside one
// transaction, executed as tindio_station_api, then roll back on completion.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

import pg from "pg";

import { createStationDiscoveryDependencies,
  createStationCashCatalogDependencies,
  createStationCashCheckoutDependencies,
  createStationCheckoutOutcomeDependencies,
  createStationReceiptDependencies } from
  "../dist/src/pos/station-discovery-runtime.js";
import { handleOwnedStationDiscovery } from
  "../dist/src/pos/station-discovery-owned.js";
import { handleOwnedStationUnlock } from
  "../dist/src/pos/station-unlock-owned.js";
import { handleOwnedStationOperatorControl } from
  "../dist/src/pos/station-operator-control-owned.js";
import { handleOwnedStationCashCatalog } from
  "../dist/src/pos/station-cash-catalog-owned.js";
import { handleOwnedStationCashCheckout } from
  "../dist/src/pos/station-cash-checkout-owned.js";
import { handleOwnedStationCheckoutOutcome } from
  "../dist/src/pos/station-checkout-outcome-owned.js";
import { handleOwnedStationReceipt } from
  "../dist/src/pos/station-receipt-owned.js";

const databaseUrl = process.env.TSO5_PROOF_DATABASE_URL;
if (!databaseUrl) throw new Error("TSO5_PROOF_DATABASE_URL is required");
const client = new pg.Client({ connectionString: databaseUrl,
  connectionTimeoutMillis: 10_000, statement_timeout: 10_000 });
let transactionOpen = false;
let finished = false;
let server;

async function rollback() {
  if (transactionOpen) {
    await client.query("rollback");
    transactionOpen = false;
  }
}

async function shutdown() {
  if (finished) return;
  finished = true;
  try { await rollback(); }
  finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await client.end();
  }
}

try {
  await client.connect();
  await client.query("begin"); transactionOpen = true;
  await client.query(
    "grant tindio_station_api to tindio_r6_recovery_owner with set true");
  const migration = await readFile(new URL(
    "../../../database/migrations/0045_tso_station_receipt_recovery.sql",
    import.meta.url), "utf8");
  await client.query(migration.replace(/^begin;\s*/i, "")
    .replace(/\s*commit;\s*$/i, ""));
  const fixture = await readFile(new URL("../../../database/tests/tso_5_live_browser_fixture.sql",
    import.meta.url), "utf8");
  await client.query(fixture);
  await client.query("set local role tindio_station_api");
  const role = await client.query("select current_user");
  assert.equal(role.rows[0].current_user, "tindio_station_api");

  const options = { connectionString:
    "postgresql://tindio_station_api:synthetic@localhost/neondb?sslmode=require",
    createRequestId: randomUUID, pool: client,
    signingKeyHex: randomBytes(32).toString("hex") };
  const discovery = createStationDiscoveryDependencies(options);
  const catalog = createStationCashCatalogDependencies(options);
  const checkout = createStationCashCheckoutDependencies(options);
  const outcome = createStationCheckoutOutcomeDependencies(options);
  const receipt = createStationReceiptDependencies(options);
  const routes = new Map([
    ["bootstrap", (request) => handleOwnedStationDiscovery(request, "bootstrap", discovery)],
    ["operators", (request) => handleOwnedStationDiscovery(request, "operators", discovery)],
    ["unlock/employee", (request) => handleOwnedStationUnlock(request, "employee", optionsWithRpc)],
    ["operator/lock", (request) => handleOwnedStationOperatorControl(request, "lock", optionsWithRpc)],
    ["operator/refresh", (request) => handleOwnedStationOperatorControl(request, "refresh", optionsWithRpc)],
    ["catalog/cash", (request) => handleOwnedStationCashCatalog(request, catalog)],
    ["checkout/cash", (request) => handleOwnedStationCashCheckout(request, checkout)],
    ["checkout/cash/outcome", (request) => handleOwnedStationCheckoutOutcome(request, outcome)],
    ["receipts/detail", (request) => handleOwnedStationReceipt(request, receipt)],
  ]);
  const optionsWithRpc = { ...discovery, signingKeyHex: options.signingKeyHex };

  server = createServer(async (incoming, outgoing) => {
    if (incoming.url === "/__proof/finish" && incoming.method === "POST") {
      try {
        await client.query("reset role");
        const report = await client.query(`
          select sale.id as sale_id, sale.operator_session_id,
            sale.cashier_employee_id, sale.operator_kind,
            sale.total_minor, receipt.id as receipt_id,
            receipt.receipt_number,
            payment.payment_method_type_snapshot,
            payment.amount_tendered_minor, payment.change_given_minor,
            request.id as checkout_request_id,
            inventory.quantity as remaining_inventory
          from public.sales sale
          join public.receipts receipt on receipt.organization_id = sale.organization_id
            and receipt.sale_id = sale.id
          join public.payments payment on payment.organization_id = sale.organization_id
            and payment.sale_id = sale.id
          join public.checkout_requests request
            on request.organization_id = sale.organization_id
            and request.sale_id = sale.id
          join public.inventory_levels inventory
            on inventory.organization_id = sale.organization_id
            and inventory.store_id = sale.store_id
            and inventory.product_id = '17000000-0000-4000-8000-000000000009'
          where sale.organization_id = '17000000-0000-4000-8000-000000000001'`);
        assert.equal(report.rows.length, 1);
        const row = report.rows[0];
        assert.equal(row.cashier_employee_id,
          "17000000-0000-4000-8000-000000000003");
        assert.equal(row.operator_kind, "INDIVIDUAL_OPERATOR");
        assert.ok(row.operator_session_id);
        assert.equal(Number(row.total_minor), 200);
        assert.equal(row.payment_method_type_snapshot, "CASH");
        assert.equal(Number(row.amount_tendered_minor), 250);
        assert.equal(Number(row.change_given_minor), 50);
        assert.equal(Number(row.remaining_inventory), 8);
        await rollback();
        const cleanup = await client.query(
          "select count(*)::integer as count from public.organizations where id = '17000000-0000-4000-8000-000000000001'");
        assert.equal(cleanup.rows[0].count, 0);
        const result = { ok: true, saleId: row.sale_id,
          receiptId: row.receipt_id, receiptNumber: Number(row.receipt_number),
          totalMinor: Number(row.total_minor), cashPayment: true,
          operatorAttributed: true, inventoryRemaining: 8, rolledBack: true };
        outgoing.writeHead(200, { "content-type": "application/json" });
        outgoing.end(JSON.stringify(result));
      } catch (error) {
        await rollback();
        outgoing.writeHead(500, { "content-type": "application/json" });
        outgoing.end(JSON.stringify({ ok: false, message: String(error) }));
      }
      setImmediate(() => { void shutdown(); });
      return;
    }
    const path = incoming.url?.replace(/^\/api\/pos\/v2\/station\//, "");
    const handler = path ? routes.get(path) : null;
    if (!handler || incoming.method !== "POST") {
      outgoing.writeHead(404); outgoing.end(); return;
    }
    try {
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const request = new Request(`http://127.0.0.1:3106${incoming.url}`,
        { method: "POST", headers: { "content-type": "application/json" },
          body: Buffer.concat(chunks) });
      const response = await handler(request);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    } catch {
      outgoing.writeHead(503, { "content-type": "application/json" });
      outgoing.end(JSON.stringify({ ok: false, reason: "SERVICE_UNAVAILABLE" }));
    }
  });
  server.listen(3106, "127.0.0.1", () => {
    process.stdout.write("TSO5_LIVE_PROOF_READY\n");
  });
  process.once("SIGINT", () => { void shutdown(); });
  process.once("SIGTERM", () => { void shutdown(); });
} catch (error) {
  await shutdown();
  throw error;
}
