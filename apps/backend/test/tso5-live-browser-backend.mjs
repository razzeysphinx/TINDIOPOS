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
  createStationReceiptDependencies,
  createStationShiftDependencies } from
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
import { handleOwnedStationShift } from
  "../dist/src/pos/station-shift-owned.js";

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
  for (const name of ["0045_tso_station_receipt_recovery.sql",
    "0046_tso_station_checkout_reconciliation.sql",
    "0047_tso_station_checkout_fence_outcome.sql",
    "0048_tso_station_shift_control.sql"]) {
    const migration = await readFile(new URL(`../../../database/migrations/${name}`,
      import.meta.url), "utf8");
    await client.query(migration.replace(/^--[^\n]*\n(?:--[^\n]*\n)*begin;\s*/i,
      (prefix) => prefix.replace(/begin;\s*$/i, ""))
      .replace(/\s*commit;\s*$/i, ""));
  }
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
  const shifts = createStationShiftDependencies(options);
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
    ["shifts/status", (request) => handleOwnedStationShift(request, "status", shifts)],
    ["shifts/open", (request) => handleOwnedStationShift(request, "open", shifts)],
    ["shifts/close", (request) => handleOwnedStationShift(request, "close", shifts)],
  ]);
  const optionsWithRpc = { ...discovery, signingKeyHex: options.signingKeyHex };

  server = createServer(async (incoming, outgoing) => {
    if (incoming.url === "/__proof/finish" && incoming.method === "POST") {
      try {
        await client.query("reset role");
        const report = await client.query(`
          select sale.id as sale_id, sale.operator_session_id, sale.shift_id,
            sale.cashier_employee_id, sale.operator_kind,
            sale.total_minor, receipt.id as receipt_id,
            receipt.receipt_number,
            payment.payment_method_type_snapshot,
            payment.amount_tendered_minor, payment.change_given_minor,
            request.id as checkout_request_id,
            request.idempotency_key,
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
        const currentSession = await client.query(`
          select id from public.pos_operator_sessions
          where organization_id = '17000000-0000-4000-8000-000000000001'
            and id <> $1::uuid and locked_at is null and revoked_at is null
          order by opened_at desc limit 1`, [row.operator_session_id]);
        assert.equal(currentSession.rows.length, 1);
        const shifts = await client.query(`select id, status,
          opening_operator_session_id, closing_operator_session_id,
          counted_cash_minor, expected_cash_minor
          from public.shifts where organization_id =
            '17000000-0000-4000-8000-000000000001'
          order by opened_at`);
        assert.equal(shifts.rows.length, 2);
        const closedShift = shifts.rows.find((shift) => shift.id === row.shift_id);
        const reopenedShift = shifts.rows.find((shift) => shift.id !== row.shift_id);
        assert.equal(closedShift?.status, "closed");
        assert.equal(closedShift?.closing_operator_session_id,
          currentSession.rows[0].id);
        assert.equal(Number(closedShift?.counted_cash_minor), 200);
        assert.equal(Number(closedShift?.expected_cash_minor), 200);
        assert.equal(reopenedShift?.status, "open");
        assert.equal(reopenedShift?.opening_operator_session_id,
          currentSession.rows[0].id);
        const cancelledKey = "17000000-0000-4000-8000-000000000011";
        await client.query(`grant tindio_authenticated to
          tindio_r6_recovery_owner with set true`);
        await client.query(`create or replace function private.current_employee_id(
          target_organization_id uuid) returns uuid language sql stable
          security definer set search_path = '' as $$
          select case when target_organization_id =
            '17000000-0000-4000-8000-000000000001'::uuid then
            nullif(current_setting('tso5.proof_employee_id', true), '')::uuid
            else null::uuid end $$`);
        await client.query(`select set_config('tso5.proof_employee_id',
          '17000000-0000-4000-8000-000000000013', true)`);
        await client.query("set local role tindio_authenticated");
        const unauthorized = await client.query(`select public.
          reconcile_pos_station_cash_checkout_v1($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text)
          as result`, ["17000000-0000-4000-8000-000000000001",
          row.operator_session_id, "17000000-0000-4000-8000-000000000014",
          "Unprivileged employee must not close a sale key",
          "TSO5_LIMITED", "123456"]);
        assert.equal(unauthorized.rows[0].result.reason, "OPERATOR_UNAUTHORIZED");
        await client.query(`select set_config('tso5.proof_employee_id',
          '17000000-0000-4000-8000-000000000016', true)`);
        const badPin = await client.query(`select public.
          reconcile_pos_station_cash_checkout_v1($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text)
          as result`, ["17000000-0000-4000-8000-000000000001",
          row.operator_session_id, "17000000-0000-4000-8000-000000000014",
          "Wrong manager PIN must not close a sale key",
          "TSO5_MANAGER", "654321"]);
        assert.equal(badPin.rows[0].result.reason, "PIN_INVALID");
        await client.query("reset role");
        const attempts = await client.query(`select failed_attempts
          from private.employee_pin_credentials where employee_id =
            '17000000-0000-4000-8000-000000000016'`);
        assert.equal(attempts.rows[0].failed_attempts, 1);
        await client.query("set local role tindio_authenticated");
        const completed = await client.query(`select public.
          reconcile_pos_station_cash_checkout_v1($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text)
          as result`, ["17000000-0000-4000-8000-000000000001",
          row.operator_session_id, row.idempotency_key,
          "Reviewed completed cash sale and matching receipt",
          "TSO5_MANAGER", "246810"]);
        assert.equal(completed.rows[0].result.status, "COMPLETED");
        assert.equal(completed.rows[0].result.saleId, row.sale_id);
        await client.query("reset role");
        const attemptsAfterSuccess = await client.query(`select failed_attempts
          from private.employee_pin_credentials where employee_id =
            '17000000-0000-4000-8000-000000000016'`);
        assert.equal(attemptsAfterSuccess.rows[0].failed_attempts, 0);
        await client.query("set local role tindio_authenticated");
        const cancelled = await client.query(`select public.
          reconcile_pos_station_cash_checkout_v1($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text)
          as result`, ["17000000-0000-4000-8000-000000000001",
          row.operator_session_id, cancelledKey,
          "Reviewed drawer and payment; no sale was recorded",
          "TSO5_MANAGER", "246810"]);
        assert.equal(cancelled.rows[0].result.status, "CANCELLED");
        await client.query("reset role");
        const managerEvidence = await client.query(`select
          (select reconciled_by_employee_id from private.pos_station_checkout_fences
            where organization_id = '17000000-0000-4000-8000-000000000001'
              and idempotency_key = $1::uuid) as fence_manager_id,
          (select count(*)::integer from public.audit_logs
            where organization_id = '17000000-0000-4000-8000-000000000001'
              and event_type = 'STATION_CHECKOUT_RECONCILIATION_REVIEW'
              and actor_employee_id = '17000000-0000-4000-8000-000000000016')
            as manager_reviews`, [cancelledKey]);
        assert.equal(managerEvidence.rows[0].fence_manager_id,
          "17000000-0000-4000-8000-000000000016");
        assert.equal(managerEvidence.rows[0].manager_reviews, 2);
        await client.query("set local role tindio_authenticated");
        for (let attempt = 1; attempt <= 5; attempt += 1) {
          const invalid = await client.query(`select public.
            reconcile_pos_station_cash_checkout_v1($1::uuid,$2::uuid,$3::uuid,
              $4::text,$5::text,$6::text) as result`, [
            "17000000-0000-4000-8000-000000000001",
            row.operator_session_id, "17000000-0000-4000-8000-000000000014",
            "Repeated invalid manager PIN must not close a key",
            "TSO5_MANAGER", "654321"]);
          assert.equal(invalid.rows[0].result.reason,
            attempt === 5 ? "PIN_LOCKED" : "PIN_INVALID");
        }
        const locked = await client.query(`select public.
          reconcile_pos_station_cash_checkout_v1($1::uuid,$2::uuid,$3::uuid,
            $4::text,$5::text,$6::text) as result`, [
          "17000000-0000-4000-8000-000000000001",
          row.operator_session_id, "17000000-0000-4000-8000-000000000014",
          "Locked manager PIN must reject the correct value",
          "TSO5_MANAGER", "246810"]);
        assert.equal(locked.rows[0].result.reason, "PIN_LOCKED");
        await client.query("reset role");
        const lockedCredential = await client.query(`select failed_attempts,
          locked_until from private.employee_pin_credentials where employee_id =
            '17000000-0000-4000-8000-000000000016'`);
        assert.equal(lockedCredential.rows[0].failed_attempts, 5);
        assert.ok(lockedCredential.rows[0].locked_until);
        await client.query("set local role tindio_station_api");
        const fencedOutcome = await client.query(`select public.
          get_pos_station_cash_checkout_outcome_v1($1::uuid,$2::uuid,$3::text,
            $4::text,$5::uuid,$6::uuid) as result`, [
          "17000000-0000-4000-8000-000000000001",
          "17000000-0000-4000-8000-000000000006", "e".repeat(64),
          "1.0.0", currentSession.rows[0].id, cancelledKey]);
        assert.equal(fencedOutcome.rows[0].result.status, "CANCELLED");
        assert.equal(fencedOutcome.rows[0].result.originalOperatorSessionId,
          row.operator_session_id);
        await client.query("reset role");
        await client.query("savepoint before_late_checkout");
        let lateCheckoutRejected = false;
        try {
          await client.query(`insert into public.checkout_requests
            (organization_id, actor_employee_id, operator_session_id,
              idempotency_key, request_payload) values
            ($1::uuid,$2::uuid,$3::uuid,$4::uuid,'{}'::jsonb)`, [
            "17000000-0000-4000-8000-000000000001",
            "17000000-0000-4000-8000-000000000003",
            row.operator_session_id, cancelledKey]);
        } catch (error) {
          lateCheckoutRejected = String(error).includes("reconciled and closed");
        }
        await client.query("rollback to savepoint before_late_checkout");
        assert.equal(lateCheckoutRejected, true);
        const privileges = await client.query(`select
          has_function_privilege('tindio_station_api',
            'public.reconcile_pos_station_cash_checkout_v1(uuid,uuid,uuid,text,text,text)',
            'EXECUTE') as station_can_reconcile,
          has_table_privilege('tindio_station_api',
            'private.pos_station_checkout_fences', 'SELECT') as station_can_read_fences`);
        assert.equal(privileges.rows[0].station_can_reconcile, false);
        assert.equal(privileges.rows[0].station_can_read_fences, false);
        await rollback();
        const cleanup = await client.query(
          "select count(*)::integer as count from public.organizations where id = '17000000-0000-4000-8000-000000000001'");
        assert.equal(cleanup.rows[0].count, 0);
        const result = { ok: true, saleId: row.sale_id,
          receiptId: row.receipt_id, receiptNumber: Number(row.receipt_number),
          totalMinor: Number(row.total_minor), cashPayment: true,
          operatorAttributed: true, inventoryRemaining: 8,
          managerReconciliationFencedLateCheckout: true,
          shiftClosedAndReopenedByOperator: true, rolledBack: true };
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
