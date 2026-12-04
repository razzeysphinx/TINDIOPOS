import assert from "node:assert/strict";
import { runCommand } from "../lib/run-command.mjs";

const commands = [
  ["--test", "scripts/database/concurrency-integration-check.mjs"],
  ["scripts/inventory-adjustment-concurrency-certification.mjs"],
  ["scripts/inventory-count-concurrency-certification.mjs"],
  ["scripts/product-unit-concurrency-certification.mjs"],
  ["scripts/purchase-order-receipt-concurrency-certification.mjs"],
  ["scripts/supplier-return-concurrency-certification.mjs"],
  ["scripts/inventory-reconciliation-concurrency-certification.mjs"],
  ["scripts/inventory-transfer-concurrency-certification.mjs"],
  ["scripts/inventory-request-transfer-concurrency-certification.mjs"],
  ["scripts/inventory-replenishment-settings-concurrency-certification.mjs"],
  ["scripts/composite-production-concurrency-certification.mjs"],
];
for (const args of commands) {
  const result = runCommand("node", args, { cwd: process.cwd(), env: process.env, capture: false });
  assert.ok(!result.error && result.status === 0, `Local concurrency batch failed at ${args.at(-1)}.`);
}
console.log("LOCAL CONCURRENCY BATCH: PASS (10 business runners plus authenticated-session/RLS regression; HTTP and managed Auth require separate verification).");
