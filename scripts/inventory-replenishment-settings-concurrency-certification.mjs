import { openLocalConcurrency } from "./database/concurrency-local.mjs";
import process from "node:process";
import { reconcileInventoryState } from "./lib/inventory-reconciliation.mjs";
const fail = (message) => { throw new Error(message); };
const assert = (condition, message) => { if (!condition)
    fail(message); };
function sqlUuid(value) { if (!/^[0-9a-f-]{36}$/i.test(value))
    fail("Invalid UUID."); return `'${value}'::uuid`; }
async function rpc(client, name, args) { const { data, error } = await client.rpc(name, args); if (error)
    fail(`${name}: ${error.code}: ${error.message}`); return data; }
function ruleArgs(org, store, product, reorder, target) { return { target_organization_id: org, target_store_id: store, target_product_id: product, target_reorder_point: reorder, target_target_stock: target }; }
async function main() {
    console.log("TINDIO REPLENISHMENT SETTINGS CONCURRENCY EVIDENCE");
    const local = await openLocalConcurrency("phase13");
    try {
        const { runId, clientA: a, clientB: b, number, json } = local;
        const raw = await rpc(a, "bootstrap_organization", { organization_name: `Phase 13 ${runId.slice(0, 8)}`, register_name: "Register", store_name: "Store" });
        const boot = Array.isArray(raw) ? raw[0] : raw;
        const organizationId = boot.organization_id, storeId = boot.store_id;
        const productId = await rpc(a, "create_catalog_product_v3", { target_allow_fractional_quantity: false, target_barcode: `P13${runId.replaceAll("-", "").slice(0, 10)}`, target_category_id: null, target_composite_inventory_mode: "made_to_order", target_cost_minor: 500, target_description: "Concurrency fixture", target_image_url: "", target_is_variable_price: false, target_name: "Phase 13 Item", target_organization_id: organizationId, target_price_minor: 1000, target_product_type: "simple", target_sku: `P13-${runId.slice(0, 8)}`, target_store_ids: [storeId], target_track_inventory: true, target_unit: "each", target_variants: [] });
        const beforeMovements = (await number(`select count(*) from public.inventory_movements where organization_id=${sqlUuid(organizationId)}`));
        console.log("Scenario A: same position, same payload");
        await Promise.all([rpc(a, "upsert_inventory_replenishment_rule_v2", ruleArgs(organizationId, storeId, productId, 2, 8)), rpc(b, "upsert_inventory_replenishment_rule_v2", ruleArgs(organizationId, storeId, productId, 2, 8))]);
        assert((await number(`select count(*) from public.inventory_replenishment_rules where organization_id=${sqlUuid(organizationId)} and store_id=${sqlUuid(storeId)} and product_id=${sqlUuid(productId)} and variant_id is null`)) === 1, "Same-payload saves duplicated the rule.");
        console.log("Scenario B: same position, different valid payloads");
        await Promise.all([rpc(a, "upsert_inventory_replenishment_rule_v2", ruleArgs(organizationId, storeId, productId, 3, 9)), rpc(b, "upsert_inventory_replenishment_rule_v2", ruleArgs(organizationId, storeId, productId, 4, 12))]);
        const finalRule = (await json(`select json_build_object('reorder',reorder_point,'target',target_stock)::text from public.inventory_replenishment_rules where organization_id=${sqlUuid(organizationId)} and store_id=${sqlUuid(storeId)} and product_id=${sqlUuid(productId)} and variant_id is null`));
        assert((Number(finalRule.reorder) === 3 && Number(finalRule.target) === 9) || (Number(finalRule.reorder) === 4 && Number(finalRule.target) === 12), "Concurrent saves produced a torn payload.");
        console.log("Scenario C: legacy low-stock write race");
        (await local.fixture(`alter table public.product_store_settings disable trigger product_store_settings_guard_legacy_low_stock_level; update public.product_store_settings set low_stock_level=5 where organization_id=${sqlUuid(organizationId)} and store_id=${sqlUuid(storeId)} and product_id=${sqlUuid(productId)}; alter table public.product_store_settings enable trigger product_store_settings_guard_legacy_low_stock_level;`));
        const rejected = await Promise.all([
            a.query("update public.product_store_settings set low_stock_level=$1 where organization_id=$2 and store_id=$3 and product_id=$4", [6, organizationId, storeId, productId]),
            b.query("update public.product_store_settings set low_stock_level=$1 where organization_id=$2 and store_id=$3 and product_id=$4", [7, organizationId, storeId, productId]),
        ]);
        assert(rejected.every((result) => result.error), "A legacy threshold mutation was accepted.");
        assert((await number(`select low_stock_level from public.product_store_settings where organization_id=${sqlUuid(organizationId)} and store_id=${sqlUuid(storeId)} and product_id=${sqlUuid(productId)}`)) === 5, "Historical legacy threshold changed.");
        assert((await number(`select count(*) from public.inventory_movements where organization_id=${sqlUuid(organizationId)}`)) === beforeMovements, "Settings concurrency created stock movements.");
        const levels = (await json("select coalesce(jsonb_agg(to_jsonb(x)),'[]')::text from (select organization_id,store_id,product_id,variant_id,quantity from public.inventory_levels) x"));
        const movements = (await json("select coalesce(jsonb_agg(to_jsonb(x) order by created_at,id),'[]')::text from (select id,organization_id,store_id,product_id,variant_id,quantity_before,quantity_delta,quantity_after,created_at,operation_id,source_id,source_type from public.inventory_movements) x"));
        const reconciliation = reconcileInventoryState({ levels, movements });
        assert(reconciliation.ok, `Settings concurrency left ${reconciliation.anomalyCount} reconciliation anomalies.`);
        console.log(JSON.stringify({ ruleRows: 1, finalRule, legacyWritesRejected: 2, stockMovementsCreated: 0, reconciliationAnomalies: reconciliation.anomalyCount }, null, 2));
        console.log("REPLENISHMENT SETTINGS CONCURRENCY EVIDENCE: PASS");
    }
    finally {
        await local.close();
    }
}
try {
    await main();
}
catch (error) {
    console.error(error instanceof Error ? error.message : "Phase 13 concurrency failed.");
    process.exit(1);
}
