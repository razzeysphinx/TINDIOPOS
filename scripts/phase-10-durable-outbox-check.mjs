import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { assertLocalSchemaEvolution } from "./lib/local-schema-contract.mjs";

const read = (path) => fs.readFileSync(path, "utf8");

test("Phase 10 durable outbox contract", () => {
  const schema = read("apps/mobile/src/db/schema.ts");
  const outbox = read("apps/mobile/src/db/outbox.ts");
  const acceptance = read("apps/mobile/src/features/outbox/create-offline-sale.ts");
  const sync = read("apps/mobile/src/features/outbox/outbox-sync.ts");
  const pos = read("apps/mobile/app/(app)/pos.tsx");
  const tender = read("apps/mobile/src/features/cashier/cashier-tender-panel.tsx");
  const cacheAdmin = read("apps/mobile/src/db/cache-admin.ts");

  assertLocalSchemaEvolution(schema, 17);
  for (const text of ["outbox_events", "SALE_COMPLETED", "idx_outbox_pending"]) assert.ok(schema.includes(text));
  for (const text of ["withExclusiveTransactionAsync", "LOCAL_PENDING", "recoverInterruptedOutboxEvents", "getOldestUnresolvedOutboxEvent"]) assert.ok(outbox.includes(text));
  for (const text of ["validateOfflineAuthorizationGrant", "ELIGIBLE_CASH_PAYMENT_METHOD_REQUIRED", "Crypto.randomUUID", "OFF-"]) assert.ok(acceptance.includes(text));
  for (const text of ["pushPosV2SyncBatch", "runOutboxSingleFlight", "for (const event of events)", "loadMobileDeviceIdentity", "SYNCING", "CONFLICT", "FAILED"]) assert.ok(sync.includes(text));
  assert.match(pos, /createOfflineCashSale/);
  assert.match(tender, /Sale saved on this device/);
  assert.match(tender, /durably accepted on this register/);
  for (const text of ["outbox_events", "local_receipts", "device_sync_state", "sync_cursors", "intentionally excluded"]) assert.ok(cacheAdmin.includes(text));
  for (const text of ["device_sequence", "server_checkpoint", "sync_cursors"]) assert.ok(schema.includes(text));
  assert.doesNotMatch(sync, /Promise\.all/);
});
