import { openLocalConcurrency } from "./database/concurrency-local.mjs";
import { randomUUID } from "node:crypto";
import process from "node:process";

import { reconcileInventoryState } from "./lib/inventory-reconciliation.mjs";

const UUID = /^[0-9a-f-]{36}$/i;
const fail = (message) => { throw new Error(message); };
const assert = (condition, message) => { if (!condition) fail(message); };

function sqlUuid(value) { if (!UUID.test(value)) fail("Invalid UUID in evidence query."); return `'${value}'::uuid`; }

async function rpc(client, name, args, label) {
  const { data, error } = await client.rpc(name, args);
  if (error) fail(`${label}: ${error.code ?? "unknown"}: ${error.message}`);
  return data;
}

async function main() {
  console.log("TINDIO ADJUSTMENT CONCURRENCY EVIDENCE");
  console.log("======================================");
  const local = await openLocalConcurrency("phase07");
  try {
    const { runId, clientA, clientB, number, json } = local;

    const bootstrapRaw = await rpc(clientA, "bootstrap_organization", {
      organization_name: `Phase 07 Adjustment ${runId.slice(0, 8)}`,
      register_name: "Phase 07 Register", store_name: "Phase 07 Store",
    }, "Organization bootstrap failed");
    const bootstrap = Array.isArray(bootstrapRaw) ? bootstrapRaw[0] : bootstrapRaw;
    const organizationId = bootstrap.organization_id;
    const storeId = bootstrap.store_id;
    await rpc(clientA, "create_inventory_adjustment_reason", {
      target_code: "PHASE07_CORRECTION", target_movement_type: "ADJUSTMENT",
      target_name: "Phase 07 correction", target_organization_id: organizationId,
    }, "Adjustment reason creation failed");
    const productId = await rpc(clientA, "create_catalog_product", {
      target_barcode: `7${Date.now().toString().slice(-12)}`, target_category_id: null,
      target_cost_minor: 500, target_description: "Adjustment concurrency fixture",
      target_name: "Phase 07 Adjustment Item", target_organization_id: organizationId,
      target_price_minor: 1000, target_product_type: "simple", target_sku: `P07-${runId.slice(0, 8)}`,
      target_store_ids: [storeId], target_track_inventory: true, target_unit: "each", target_variants: [],
    }, "Product creation failed");

    const operationId = randomUUID();
    const args = {
      target_approval_request_id: null, target_note: "Concurrent shelf correction",
      target_operation_id: operationId, target_organization_id: organizationId,
      target_product_id: productId, target_quantity_delta: 9,
      target_reason_code: "PHASE07_CORRECTION", target_store_id: storeId, target_variant_id: null,
    };
    const results = await Promise.all([
      rpc(clientA, "record_inventory_adjustment_v3", args, "Concurrent adjustment A failed"),
      rpc(clientB, "record_inventory_adjustment_v3", args, "Concurrent adjustment B failed"),
    ]);
    assert(new Set(results).size === 1, "Concurrent exact retries did not return one movement identity.");
    assert((await number(`select count(*) from public.inventory_adjustments where organization_id=${sqlUuid(organizationId)} and operation_id=${sqlUuid(operationId)}`)) === 1, "Concurrent retry created multiple adjustment documents.");
    assert((await number(`select count(*) from public.inventory_movements where organization_id=${sqlUuid(organizationId)} and operation_id=(select id from public.inventory_adjustments where operation_id=${sqlUuid(operationId)})`)) === 1, "Concurrent retry created multiple movements.");
    const finalQuantity = (await number(`select quantity from public.inventory_levels where organization_id=${sqlUuid(organizationId)} and store_id=${sqlUuid(storeId)} and product_id=${sqlUuid(productId)} and variant_id is null`));
    assert(finalQuantity === 9, "Concurrent retry applied quantity more than once.");

    const levels = (await json("select coalesce(jsonb_agg(to_jsonb(x)),'[]')::text from (select organization_id,store_id,product_id,variant_id,quantity from public.inventory_levels) x"));
    const movements = (await json("select coalesce(jsonb_agg(to_jsonb(x) order by created_at,id),'[]')::text from (select id,organization_id,store_id,product_id,variant_id,quantity_before,quantity_delta,quantity_after,created_at,operation_id,source_id,source_type from public.inventory_movements) x"));
    const reconciliation = reconcileInventoryState({ levels, movements });
    assert(reconciliation.ok, `Adjustment concurrency left ${reconciliation.anomalyCount} reconciliation anomalies.`);

    console.log(JSON.stringify({ successfulCallers: 2, replayedCallers: 1, physicalMutations: 1,
      finalQuantity, reconciliation: { anomalyCount: reconciliation.anomalyCount, movementCount: reconciliation.movementCount } }, null, 2));
    console.log("ADJUSTMENT CONCURRENCY EVIDENCE: PASS");
  } finally { await local.close(); }
}

try { await main(); } catch (error) {
  console.error(error instanceof Error ? error.message : "Phase 07 adjustment concurrency failed.");
  process.exit(1);
}
