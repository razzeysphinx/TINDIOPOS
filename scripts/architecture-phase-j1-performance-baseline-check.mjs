import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mkdtempSync, mkdirSync, writeFileSync, unlinkSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { collectPerformanceBaseline } from "./phase-j-performance-baseline.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("J1 baseline measures present tracked and nonignored untracked source", () => {
  const fixture = mkdtempSync(join(tmpdir(), "tindio-performance-"));
  try {
    execFileSync("git", ["init", "--quiet"], { cwd: fixture });
    mkdirSync(join(fixture, "src"));
    writeFileSync(join(fixture, ".gitignore"), "src/ignored.ts\n");
    writeFileSync(join(fixture, "src/tracked.ts"), "client.from('sales');\n");
    writeFileSync(join(fixture, "src/deleted.ts"), "createClient();\n");
    execFileSync("git", ["add", "."], { cwd: fixture });
    unlinkSync(join(fixture, "src/deleted.ts"));
    const added = "Promise.all([]); createClient();\n";
    writeFileSync(join(fixture, "src/new # source.ts"), added);
    writeFileSync(join(fixture, "src/ignored.ts"), "client.rpc('ignored');\n");
    const baseline = collectPerformanceBaseline(fixture);
    assert.deepEqual(baseline, {
      runtimeSourceFiles: 2,
      webSourceBytes: Buffer.byteLength("client.from('sales');\n" + added),
      backendSourceBytes: 0,
      mobileSourceBytes: 0,
      databaseQueryCallsites: 1,
      explicitParallelGroups: 1,
      runtimeClientFactories: 1,
    });
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("J1 baseline is reproducible from the working tree", () => {
  const first = collectPerformanceBaseline();
  const second = collectPerformanceBaseline();
  assert.deepEqual(first, second);
  for (const value of Object.values(first)) assert.equal(Number.isInteger(value) && value > 0, true);
});

test("J1 baseline remains a valid lower-risk reference after later slices", async () => {
  const artifact = JSON.parse(await read("docs/architecture/TINDIO_PHASE_J1_PERFORMANCE_BASELINE.json"));
  const current = collectPerformanceBaseline();
  assert.equal(current.databaseQueryCallsites <= artifact.measurements.databaseQueryCallsites, true);
  assert.equal(current.runtimeClientFactories <= artifact.measurements.runtimeClientFactories, true);
  assert.equal(current.explicitParallelGroups >= artifact.measurements.explicitParallelGroups, true);
  assert.equal(current.runtimeSourceFiles, artifact.measurements.runtimeSourceFiles);
  assert.equal(artifact.productionDatabaseInspected, false);
  assert.equal(artifact.productionTrafficGenerated, false);
  assert.equal(artifact.status, "REPOSITORY_BASELINE_RECORDED_LIVE_MEASUREMENT_DEFERRED");
});

test("J1 preserves the open production performance evidence gate", async () => {
  const deferred = await read("docs/architecture/TINDIO_DEFERRED_COMPLETION_REGISTER.md");
  assert.match(deferred, /J-01[\s\S]*REPOSITORY_PACKAGE_COMPLETE_EXTERNAL_EVIDENCE_OPEN/);
});
