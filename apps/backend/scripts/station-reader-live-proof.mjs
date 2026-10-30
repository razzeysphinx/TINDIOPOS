// Run only against the disposable TSO proof branch with a short-lived Auth JWT.
// The test account must be linked to a store-assigned employee in that branch.
import assert from "node:assert/strict";

const base = process.env.TINDIO_PROOF_DATA_API_URL;
const jwt = process.env.TINDIO_PROOF_AUTH_JWT;
assert.equal(base,
  "https://ep-long-flower-b500svcc.apirest.c-7.us-east-2.aws.neon.tech/neondb/rest/v1");
assert.ok(jwt?.length > 100);
const mode = process.argv[2];
assert.ok(mode === "reader" || mode === "restricted");

const org = "13000000-0000-4000-8000-000000000001";
const store = "13000000-0000-4000-8000-000000000004";
async function rpc(name, args) {
  const response = await fetch(`${base}/rpc/${name}`, { method: "POST",
    headers: { authorization: `Bearer ${jwt}`, "content-type": "application/json" },
    body: JSON.stringify(args),
  });
  return { status: response.status, result: await response.json() };
}
const report = await rpc("get_reports_snapshot", {
  target_organization_id: org, target_start_date: "2026-10-30",
  target_end_date: "2026-10-30", target_store_id: store,
});
const individual = await rpc("get_pos_receipt_detail", {
  target_organization_id: org,
  target_receipt_id: "1bb97648-8215-4998-8800-11c1de2ae79b",
});
const shared = await rpc("get_pos_receipt_detail", {
  target_organization_id: org,
  target_receipt_id: "1548846e-0185-4c50-a714-0fe5889f2e89",
});

if (mode === "reader") {
  assert.equal(report.status, 200, JSON.stringify(report.result));
  assert.equal(report.result.summary.transaction_count, 2);
  assert.equal(report.result.summary.sales_total_minor, 300);
  const rows = report.result.sales_by_employee;
  assert.deepEqual(rows.map((row) => [row.attribution_kind,
    row.employee_id, row.store_id, row.sales_minor]), [
    ["EMPLOYEE", "13000000-0000-4000-8000-000000000003", null, 200],
    ["SHARED_LOCATION_OPERATOR", null, store, 100],
  ]);
  assert.equal(individual.status, 200, JSON.stringify(individual.result));
  assert.equal(shared.status, 200, JSON.stringify(shared.result));
  assert.equal(individual.result.sale.cashierName, "TSO Cashier");
  assert.equal(shared.result.sale.cashierName, "Shared location");
} else {
  assert.equal(report.status, 403);
  assert.equal(individual.status, 403);
  assert.equal(shared.status, 403);
  assert.equal(shared.result.message,
    "Receipt access is not permitted for this POS employee.");
}
console.log(JSON.stringify({ mode, reportStatus: report.status,
  individualReceiptStatus: individual.status, sharedReceiptStatus: shared.status }));
