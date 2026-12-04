import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { isStationOfflineOperatorEvent } from "../src/features/outbox/outbox-types.ts";

function event(operatorManifest) {
  return {
    payload: {
      offline: {
        ...(operatorManifest ? { operatorManifest } : {}),
      },
    },
  };
}

test("ordinary account sync identifies station-attributed offline events", () => {
  assert.equal(isStationOfflineOperatorEvent(event(undefined)), false);
  assert.equal(isStationOfflineOperatorEvent(event({ manifestId: "manifest" })), true);
});

test("station cash acceptance consumes native trusted time and immutable custody", async () => {
  const source = await readFile(new URL(
    "../src/features/station/station-offline-cash-custody.ts", import.meta.url,
  ), "utf8");
  assert.match(source, /consumeOfflineTrustedTimeProof\(input\.verifierScope\)/);
  assert.match(source, /authorizeOfflineCashSale\(session,/);
  assert.match(source, /enqueueSaleCompletedEvent\(/);
  assert.match(source, /employeeId: session\.employeeId/);
  assert.match(source, /paymentKind: "CASH"/);
  assert.doesNotMatch(source, /paymentKind:\s*"ELECTRONIC"/);
});

test("station-attributed events use dedicated replay instead of account push", async () => {
  const source = await readFile(new URL(
    "../src/features/outbox/outbox-sync.ts", import.meta.url,
  ), "utf8");
  const boundary = source.indexOf("events.findIndex(isStationOfflineOperatorEvent)");
  const replay = source.indexOf("replayStationOfflineCashSale(identity, replay!)");
  const accountPush = source.indexOf("await pushWithTimeout(");
  assert.ok(boundary >= 0 && replay > boundary && accountPush > replay);
  assert.match(source, /Waiting for station-authorized replay/);
});
