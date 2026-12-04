import {calculateLocalCartTotals} from "../apps/mobile/src/features/local-first/local-cart.ts";import {assertLocalSchemaEvolution} from "./lib/local-schema-contract.mjs";import assert from "node:assert/strict";import fs from "node:fs";import test from "node:test";const r=p=>fs.readFileSync(p,"utf8");test("Phase 09 local-first architecture",()=>{const schema=r("apps/mobile/src/db/schema.ts"),catalog=r("apps/mobile/src/features/local-first/local-catalog.ts"),cart=r("apps/mobile/src/features/local-first/local-cart.ts"),stock=r("apps/mobile/src/features/local-first/local-stock.ts"),pos=r("apps/mobile/app/(app)/pos.tsx");assertLocalSchemaEvolution(schema,17);for(const x of["modifier_snapshots","stock_estimates","search_text","idx_catalog_search_text"])assert.ok(schema.includes(x));for(const x of["getTindioDatabase","lookupLocalBarcode","lookupLocalSku","category_id"])assert.ok(catalog.includes(x));assert.match(cart,/calculatePosTotals\(subtotalMinor,discount,tax\)/);assert.ok(stock.includes("UNKNOWN"));assert.ok(!pos.includes("fetchPosV2CatalogPage"));assert.match(schema,/outbox_events/);});


test("local totals retain percentage discounts and inclusive/exclusive tax through the shared calculator", () => {
 const lines = [{ priceMinor: 1100, manualPriceMinor: null, quantity: 1, modifiers: [] }];
 const discount = { discountType: "percentage", percentageBps: 1000, amountMinor: null };
 const inclusive = calculateLocalCartTotals(lines, discount, { rateBps: 1000, isInclusive: true });
 assert.deepEqual(inclusive, { subtotalMinor: 1100, discountMinor: 110, taxMinor: 90, taxInclusive: true, totalMinor: 990 });
 const exclusive = calculateLocalCartTotals(lines, discount, { rateBps: 1000, isInclusive: false });
 assert.deepEqual(exclusive, { subtotalMinor: 1100, discountMinor: 110, taxMinor: 99, taxInclusive: false, totalMinor: 1089 });
});
