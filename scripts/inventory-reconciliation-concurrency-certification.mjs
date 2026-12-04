import { openLocalConcurrency } from "./database/concurrency-local.mjs";
import { randomUUID, } from "node:crypto";
import process from "node:process";
import { reconcileInventoryState, } from "./lib/inventory-reconciliation.mjs";
const REQUEST_TIMEOUT_MS = 20000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function fail(message) {
    throw new Error(message);
}
function assertCondition(condition, message) {
    if (!condition) {
        fail(message);
    }
}
function safeErrorMessage(error) {
    if (!error
        || typeof error
            !== "object") {
        return "unknown failure";
    }
    const code = typeof error.code
        === "string"
        ? error.code
        : "unknown";
    const message = typeof error.message
        === "string"
        ? error.message
        : "request failed";
    return (`${code}: ${message}`);
}
async function withTimeout(promise, label) {
    let timeout;
    try {
        return await Promise.race([
            promise,
            new Promise((_resolve, reject) => {
                timeout =
                    setTimeout(() => {
                        reject(new Error(`${label} timed out.`));
                    }, REQUEST_TIMEOUT_MS);
            }),
        ]);
    }
    finally {
        if (timeout) {
            clearTimeout(timeout);
        }
    }
}
async function localReadOnlySql(evidence, sql) { return String(await evidence.scalar(sql)).trim(); }
function sqlUuid(value, label) {
    if (typeof value
        !== "string"
        || !UUID_PATTERN.test(value)) {
        fail(`${label} is not a valid UUID.`);
    }
    return (`'${value}'::uuid`);
}
async function localJsonQuery(evidence, sql, label) {
    const output = (await localReadOnlySql(evidence, sql));
    if (output === "") {
        fail(`${label} returned no JSON payload.`);
    }
    try {
        const parsed = JSON.parse(output);
        if (!Array.isArray(parsed)) {
            fail(`${label} did not return a JSON array.`);
        }
        return parsed;
    }
    catch (error) {
        if (error instanceof Error
            && error.message
                .includes("did not return")) {
            throw error;
        }
        fail(`${label} returned invalid JSON.`);
    }
}
async function localScalarNumber(evidence, sql, label) {
    const output = (await localReadOnlySql(evidence, sql));
    const lines = output
        .split(/\r?\n/)
        .map((value) => value.trim())
        .filter(Boolean);
    if (lines.length
        !== 1) {
        fail(`${label} did not return exactly one row.`);
    }
    const value = Number(lines[0]);
    if (!Number.isFinite(value)) {
        fail(`${label} returned a non-numeric value.`);
    }
    return value;
}
async function rpc(client, functionName, args, label) {
    const { data, error, } = await client.rpc(functionName, args);
    if (error) {
        const wrapped = new Error(`${label}: ${safeErrorMessage(error)}`);
        wrapped.code =
            error.code;
        throw wrapped;
    }
    return data;
}
async function projectedQuantity({ evidence, organizationId, storeId, productId, }) {
    return (await localScalarNumber(evidence, `
      select level.quantity::text
      from public.inventory_levels level
      where level.organization_id = ${sqlUuid(organizationId, "organizationId")}
        and level.store_id = ${sqlUuid(storeId, "storeId")}
        and level.product_id = ${sqlUuid(productId, "productId")}
        and level.variant_id is null
      limit 2
    `, "Fixture stock projection"));
}
async function adjustmentHeadersForOperations({ evidence, organizationId, operationIds, }) {
    assertCondition(Array.isArray(operationIds)
        && operationIds.length
            > 0, "At least one operation ID is required.");
    const operationList = operationIds
        .map((value, index) => sqlUuid(value, `operationIds[${index}]`))
        .join(", ");
    return (await localJsonQuery(evidence, `
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id',
            adjustment.id,
            'operation_id',
            adjustment.operation_id
          )
          order by adjustment.id
        ),
        '[]'::jsonb
      )::text
      from public.inventory_adjustments adjustment
      where adjustment.organization_id = ${sqlUuid(organizationId, "organizationId")}
        and adjustment.operation_id in (${operationList})
    `, "Adjustment operation evidence"));
}
async function movementCountForAdjustment({ evidence, organizationId, adjustmentId, }) {
    return (await localScalarNumber(evidence, `
      select count(*)::text
      from public.inventory_movements movement
      where movement.organization_id = ${sqlUuid(organizationId, "organizationId")}
        and movement.source_type = 'inventory_adjustment'
        and movement.source_id = ${sqlUuid(adjustmentId, "adjustmentId")}
    `, "Adjustment ledger movement count"));
}
async function allReconciliationRows(evidence) {
    const levels = (await localJsonQuery(evidence, `
        select coalesce(
          jsonb_agg(
            to_jsonb(snapshot)
            order by
              snapshot.organization_id,
              snapshot.store_id,
              snapshot.product_id,
              snapshot.variant_id nulls first
          ),
          '[]'::jsonb
        )::text
        from (
          select
            level.organization_id,
            level.store_id,
            level.product_id,
            level.variant_id,
            level.quantity
          from public.inventory_levels level
        ) snapshot
      `, "Inventory projection snapshot"));
    const movements = (await localJsonQuery(evidence, `
        select coalesce(
          jsonb_agg(
            to_jsonb(snapshot)
            order by
              snapshot.organization_id,
              snapshot.store_id,
              snapshot.product_id,
              snapshot.variant_id nulls first,
              snapshot.created_at,
              snapshot.id
          ),
          '[]'::jsonb
        )::text
        from (
          select
            movement.id,
            movement.organization_id,
            movement.store_id,
            movement.product_id,
            movement.variant_id,
            movement.quantity_before,
            movement.quantity_delta,
            movement.quantity_after,
            movement.created_at,
            movement.operation_id,
            movement.source_id,
            movement.source_type
          from public.inventory_movements movement
        ) snapshot
      `, "Inventory ledger snapshot"));
    return {
        levels,
        movements,
    };
}
function adjustmentArgs({ organizationId, storeId, productId, quantityDelta, operationId, note, }) {
    return {
        target_approval_request_id: null,
        target_note: note,
        target_operation_id: operationId,
        target_organization_id: organizationId,
        target_product_id: productId,
        target_quantity_delta: quantityDelta,
        target_reason_code: "PHASE03_DAMAGE",
        target_store_id: storeId,
        target_variant_id: null,
    };
}
async function main() {
    console.log("TINDIO INVENTORY RECONCILIATION & CONCURRENCY EVIDENCE");
    console.log("======================================================");
    const local = await openLocalConcurrency("phase03");
    try {
        const { runId, clientA, clientB } = local;
        const evidence = local;
        const bootstrapData = await rpc(clientA, "bootstrap_organization", {
            organization_name: `Phase 03 Concurrency ${runId.slice(0, 8)}`,
            register_name: "Phase 03 Register",
            store_name: "Phase 03 Store",
        }, "Unable to bootstrap the Phase 03 organization");
        const bootstrap = Array.isArray(bootstrapData)
            ? bootstrapData[0]
            : bootstrapData;
        assertCondition(Boolean(bootstrap
            && bootstrap
                .organization_id
            && bootstrap
                .store_id), "Bootstrap did not return organization/store identifiers.");
        const organizationId = bootstrap
            .organization_id;
        const storeId = bootstrap
            .store_id;
        await rpc(clientA, "create_inventory_adjustment_reason", {
            target_code: "PHASE03_DAMAGE",
            target_movement_type: "DAMAGE",
            target_name: "Phase 03 concurrency adjustment",
            target_organization_id: organizationId,
        }, "Unable to create the Phase 03 adjustment reason");
        await rpc(clientA, "update_organization_inventory_policy", {
            target_organization_id: organizationId,
            target_negative_stock_policy: "block",
        }, "Unable to force the local fixture negative-stock policy to block");
        const uniqueDigits = Date.now()
            .toString()
            .slice(-12);
        const productId = await rpc(clientA, "create_catalog_product", {
            target_barcode: `9${uniqueDigits}`,
            target_category_id: null,
            target_cost_minor: 500,
            target_description: "Phase 03 same-key concurrency fixture.",
            target_name: "Phase 03 Concurrency Item",
            target_organization_id: organizationId,
            target_price_minor: 1000,
            target_product_type: "simple",
            target_sku: `PHASE03-${runId.slice(0, 8)}`,
            target_store_ids: [
                storeId,
            ],
            target_track_inventory: true,
            target_unit: "each",
            target_variants: [],
        }, "Unable to create the Phase 03 tracked product");
        assertCondition(typeof productId
            === "string", "Catalog creation did not return a product ID.");
        await rpc(clientA, "record_inventory_adjustment_v3", adjustmentArgs({
            organizationId,
            storeId,
            productId,
            quantityDelta: 10,
            operationId: randomUUID(),
            note: "Phase 03 opening stock fixture.",
        }), "Unable to seed Phase 03 opening stock");
        assertCondition((await projectedQuantity({
            evidence,
            organizationId,
            storeId,
            productId,
        })) === 10, "Opening stock projection is not ten.");
        /*
         * Scenario 1:
         *
         * Two separate authenticated database sessions decrement the same stock key
         * simultaneously. Starting stock is 10. Each requests -6.
         *
         * Correct serialized result:
         *
         *   exactly one succeeds
         *   exactly one rejects
         *   final stock = 4
         *   one adjustment document
         *   one ledger movement
         */
        const collisionOperationA = randomUUID();
        const collisionOperationB = randomUUID();
        const collisionResults = await Promise.allSettled([
            withTimeout(rpc(clientA, "record_inventory_adjustment_v3", adjustmentArgs({
                organizationId,
                storeId,
                productId,
                quantityDelta: -6,
                operationId: collisionOperationA,
                note: "Phase 03 simultaneous decrement A.",
            }), "Simultaneous decrement A failed"), "Simultaneous decrement A"),
            withTimeout(rpc(clientB, "record_inventory_adjustment_v3", adjustmentArgs({
                organizationId,
                storeId,
                productId,
                quantityDelta: -6,
                operationId: collisionOperationB,
                note: "Phase 03 simultaneous decrement B.",
            }), "Simultaneous decrement B failed"), "Simultaneous decrement B"),
        ]);
        const collisionSuccesses = collisionResults.filter((result) => result.status
            === "fulfilled");
        const collisionFailures = collisionResults.filter((result) => result.status
            === "rejected");
        assertCondition(collisionSuccesses.length
            === 1
            && collisionFailures.length
                === 1, "Same-key concurrent decrements must produce exactly one success and one rejection.");
        assertCondition((await projectedQuantity({
            evidence,
            organizationId,
            storeId,
            productId,
        })) === 4, "Concurrent decrement serialization produced the wrong stock projection.");
        const collisionHeaders = (await adjustmentHeadersForOperations({
            evidence,
            organizationId,
            operationIds: [
                collisionOperationA,
                collisionOperationB,
            ],
        }));
        assertCondition(collisionHeaders.length
            === 1, "Concurrent decrements created an unexpected number of adjustment headers.");
        assertCondition((await movementCountForAdjustment({
            evidence,
            organizationId,
            adjustmentId: collisionHeaders[0]
                .id,
        })) === 1, "Concurrent decrements created an unexpected number of ledger movements.");
        /*
         * Scenario 2:
         *
         * Two separate authenticated sessions submit the exact same operation ID
         * simultaneously.
         *
         * Correct result:
         *
         *   both callers resolve successfully/replay
         *   both resolve to the same document
         *   stock changes once
         *   one adjustment document
         *   one ledger movement
         */
        const duplicateOperationId = randomUUID();
        const duplicateArgs = adjustmentArgs({
            organizationId,
            storeId,
            productId,
            quantityDelta: -1,
            operationId: duplicateOperationId,
            note: "Phase 03 concurrent duplicate replay.",
        });
        const duplicateResults = await Promise.allSettled([
            withTimeout(rpc(clientA, "record_inventory_adjustment_v3", duplicateArgs, "Concurrent duplicate request A failed"), "Concurrent duplicate request A"),
            withTimeout(rpc(clientB, "record_inventory_adjustment_v3", duplicateArgs, "Concurrent duplicate request B failed"), "Concurrent duplicate request B"),
        ]);
        assertCondition(duplicateResults.every((result) => result.status
            === "fulfilled"), "Concurrent exact retries must both resolve successfully.");
        const duplicateValues = duplicateResults.map((result) => result.status
            === "fulfilled"
            ? result.value
            : null);
        assertCondition(new Set(duplicateValues).size
            === 1, "Concurrent exact retries did not resolve to one adjustment identity.");
        assertCondition((await projectedQuantity({
            evidence,
            organizationId,
            storeId,
            productId,
        })) === 3, "Concurrent idempotent replay changed stock more than once.");
        const duplicateHeaders = (await adjustmentHeadersForOperations({
            evidence,
            organizationId,
            operationIds: [
                duplicateOperationId,
            ],
        }));
        assertCondition(duplicateHeaders.length
            === 1, "Concurrent idempotent replay created duplicate adjustment headers.");
        assertCondition((await movementCountForAdjustment({
            evidence,
            organizationId,
            adjustmentId: duplicateHeaders[0]
                .id,
        })) === 1, "Concurrent idempotent replay created duplicate ledger movements.");
        /*
         * Global reconciliation.
         *
         * No writer is active at this point. The local certification database is
         * quiescent, so a read-only PostgreSQL snapshot is sufficient evidence.
         *
         * The evidence channel is separate from the authenticated application role:
         *
         *   - RPC behavior is exercised as an authenticated application user.
         *   - evidence inspection is a local-only, read-only PostgreSQL session.
         *
         * No production permission is widened merely for certification.
         */
        const { levels, movements, } = (await allReconciliationRows(evidence));
        const reconciliation = reconcileInventoryState({
            levels,
            movements,
        });
        if (!reconciliation.ok) {
            const sample = reconciliation
                .anomalies
                .slice(0, 10);
            console.error(JSON.stringify({
                anomalyCount: reconciliation
                    .anomalyCount,
                anomalyCounts: reconciliation
                    .anomalyCounts,
                sample,
            }, null, 2));
            fail("Inventory ledger/projection reconciliation found structural anomalies.");
        }
        console.log(JSON.stringify({
            sameKeyCollision: {
                successes: collisionSuccesses
                    .length,
                rejections: collisionFailures
                    .length,
                finalQuantity: 4,
                adjustmentHeaders: collisionHeaders
                    .length,
            },
            concurrentReplay: {
                successfulCallers: duplicateResults
                    .length,
                finalQuantity: 3,
                adjustmentHeaders: duplicateHeaders
                    .length,
            },
            reconciliation: {
                projectionKeyCount: reconciliation
                    .projectionKeyCount,
                ledgerKeyCount: reconciliation
                    .ledgerKeyCount,
                movementCount: reconciliation
                    .movementCount,
                anomalyCount: reconciliation
                    .anomalyCount,
            },
        }, null, 2));
        console.log("INVENTORY RECONCILIATION & CONCURRENCY EVIDENCE: PASS");
    }
    finally {
        await local.close();
    }
}
try {
    await main();
}
catch (error) {
    console.error(error instanceof Error
        ? error.message
        : "Phase 03 inventory evidence failed.");
    process.exit(1);
}
