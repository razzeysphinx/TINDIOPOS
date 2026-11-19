import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL(
  "../../../database/migrations/0054_tso_receipt_operator_attribution.sql", import.meta.url,
), "utf8");
const contracts = await readFile(new URL(
  "../../../packages/contracts/src/receipts.ts", import.meta.url,
), "utf8");
const receiptDocument = await readFile(new URL(
  "../../../src/features/receipts/receipt-document.tsx", import.meta.url,
), "utf8");

test("TSO-8 receipt reads use the canonical attribution resolver", () => {
  assert.match(migration, /resolve_sale_operator_attribution_v1/);
  assert.match(migration, /resolve_pos_operator_attribution_v1/);
  assert.match(migration, /\{sale,operator\}/);
  assert.match(migration, /\{detail,sale,operator\}/);
  assert.match(migration, /as operator_attribution/);
  assert.match(migration, /to_jsonb\(attribution ->> 'label'\)/);
});

test("TSO-8 receipt contracts preserve cashierName while exposing integrity", () => {
  assert.match(contracts, /export type PosReceiptOperatorAttribution/);
  assert.match(contracts, /"SHARED_LOCATION_OPERATOR"/);
  assert.match(contracts, /integrity: "VERIFIED" \| "LEGACY" \| "BROKEN"/);
  assert.match(contracts, /cashierName: string;\s+operator: PosReceiptOperatorAttribution/);
});

test("TSO-8 receipt print surface labels the canonical operator", () => {
  assert.match(receiptDocument, /Operator: \{operator\?\.label \?\? cashierName\}/);
  assert.match(receiptDocument, /data-operator-kind=\{operator\?\.kind\}/);
  assert.doesNotMatch(receiptDocument, />Cashier: \{cashierName\}</);
});
