import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [runbook, report, progress] = await Promise.all([
  read("docs/mobile-program/TSO_STATION_SUPPORT_RUNBOOK.md"),
  read("docs/mobile-program/TSO_9_GO_NO_GO_REPORT.md"),
  read("docs/mobile-program/TSO_9_RELEASE_CERTIFICATION_PROGRESS.md"),
]);
const webEvidenceRunner = await read("scripts/tso9-web-responsive-evidence.mjs");

test("TSO support preserves secrets, financial custody, and honest shared attribution", () => {
  assert.match(runbook, /Never request or record an operator PIN/);
  assert.match(runbook, /Never clear app data, uninstall the app, delete an outbox event, edit SQLite/);
  assert.match(runbook, /UNKNOWN.*CONFLICT.*financial custody/s);
  assert.match(runbook, /Shared mode is not a human employee/);
  assert.match(runbook, /shared row attributed to the enrolling owner is a release-blocking incident/i);
  assert.match(runbook, /Account sync must not claim station-attributed events/);
});

test("TSO release decision fails closed while exact-artifact gates remain open", () => {
  assert.match(report, /Decision: \*\*NO-GO FOR TSO ROLLOUT\*\*/);
  assert.match(report, /b5e1228ba35d3c4c745dbd9268dc8d74a8c40f3e/);
  assert.match(report, /No production-signed Android release artifact/);
  assert.match(report, /dpl_7QxopiUN1tNL9ZsLLegzY7DDpJFk/);
  assert.match(report, /TSO-7 trusted-time hardware gate blocked/);
  assert.match(report, /Canonical database intentionally unchanged/);
  assert.match(report, /TSO-10 controlled rollout must not begin/);
  assert.match(progress, /IN PROGRESS \/ NO-GO FOR ROLLOUT/);
});

test("TSO web evidence is reproducible, responsive, and backend-write-free", () => {
  assert.match(progress, /390×844 compact and 1280×900 desktop/);
  assert.match(progress, /local Next\.js production build/);
  assert.match(progress, /synthetic Playwright route interception and performs no backend writes/);
  assert.match(webEvidenceRunner, /page\.route\("\*\*\/api\/pos\/v2\/station\/\*\*"/);
  assert.match(webEvidenceRunner, /horizontal overflow/);
  assert.match(webEvidenceRunner,
    /dataMode: "synthetic Playwright route interception; no backend writes"/);
});

test("TSO static certification retains the genuine performance blocker", () => {
  assert.match(progress, /274\/276 commands pass after harness recertification/);
  assert.match(progress, /same intentional J1 performance-baseline gate/);
  assert.match(progress, /Rebaseline J1 only after sustained low-end hardware performance evidence passes/);
  assert.match(report, /only J1 and its aggregate Phase-J command fail/);
});
