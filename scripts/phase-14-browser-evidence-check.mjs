import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile, rm, rmdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("./phase-14-browser-evidence.mjs", import.meta.url));
const rows = Array.from({ length: 20 }, (_, index) => ({
  id: `P14-BR-${String(index + 1).padStart(2, "0")}`, runId: "current-fixture-run",
  status: "PASS", evidence: "Simulated fixture evidence used only to test report validation.",
}));
async function materialize(records, expectedStatus) {
  const root = await mkdtemp(path.join(os.tmpdir(), "tindio-browser-evidence-"));
  const evidenceDirectory = path.join(root, "test-results", "phase-14");
  const manualDirectory = path.join(root, "docs", "recovery");
  const evidence = path.join(evidenceDirectory, "browser-evidence.json");
  const manual = path.join(manualDirectory, "phase-14-manual-certification.md");
  const before = "FINAL_MANUAL_STATUS: PENDING\n" + rows.map((row) => `| ${row.id} | PENDING |`).join("\n");
  try {
    await mkdir(evidenceDirectory, { recursive: true });
    await mkdir(manualDirectory, { recursive: true });
    await writeFile(evidence, JSON.stringify(records));
    await writeFile(manual, before);
    const result = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8", env: { ...process.env, TINDIO_E2E_RUN_ID: "current-fixture-run" } });
    assert.equal(result.status, expectedStatus, result.stderr);
    const after = await readFile(manual, "utf8");
    if (expectedStatus === 0) {
      assert.match(after, /FINAL_MANUAL_STATUS: PASS/);
      assert.match(after, /BROWSER_EVIDENCE_RUN_ID: current-fixture-run/);
    }
    else assert.equal(after, before, "Rejected evidence must leave the handover unchanged.");
  } finally {
    for (const file of [evidence, manual]) await rm(file, { force: true });
    for (const directory of [evidenceDirectory, path.dirname(evidenceDirectory), manualDirectory, path.dirname(manualDirectory), root]) await rmdir(directory);
  }
}

test("fresh complete browser evidence can update the isolated report fixture", () => materialize(rows, 0));
test("stale-run evidence cannot update a report", () => materialize(rows.map((row) => ({ ...row, runId: "previous-fixture-run" })), 1));
test("duplicate or incomplete browser evidence cannot update a report", async () => {
  await materialize([...rows.slice(0, 19), rows[0]], 1);
  await materialize(rows.slice(0, 19), 1);
});
