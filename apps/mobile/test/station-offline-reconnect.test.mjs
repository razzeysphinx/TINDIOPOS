import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("offline reconnect revocation cannot mutate financial custody", async () => {
  const source = await readFile(new URL(
    "../src/features/station/station-offline-reconnect.ts", import.meta.url,
  ), "utf8");
  const clearIndex = source.indexOf("await clearPreparedStationOfflineManifest");
  const deleteIndex = source.indexOf("deleteOfflineVerifier(prepared.scope.verifierId)");
  assert.ok(clearIndex >= 0 && deleteIndex > clearIndex,
    "the reachable manifest pointer must be removed before native cleanup");
  assert.doesNotMatch(source, /\b(?:DELETE|UPDATE|INSERT)\s+(?:FROM|INTO)?\s*(?:outbox|receipt|checkout|recovery)/i);
  assert.doesNotMatch(source, /\.(?:runAsync|execAsync|withExclusiveTransactionAsync)\s*\(/);
  assert.match(source, /getTransactionCustodySummary\(identity\.organizationId\)/);
});
