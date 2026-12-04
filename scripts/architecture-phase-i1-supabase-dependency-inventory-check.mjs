import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { classifySupabaseDependency, phaseI1CanonicalDependencies } from "./phase-i-supabase-dependency-inventory.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("I1 classifier separates active code from evidence", () => {
  assert.equal(classifySupabaseDependency("src/lib/database/server.ts"), "ACTIVE_RUNTIME");
  assert.equal(classifySupabaseDependency("apps/mobile/src/features/session/auth-provider.ts"), "ACTIVE_RUNTIME");
  assert.equal(classifySupabaseDependency("package.json"), "ACTIVE_BUILD_OR_CONFIGURATION");
  assert.equal(classifySupabaseDependency("supabase/migrations/001.sql"), "HISTORICAL_EVIDENCE_PRESERVE");
  assert.equal(classifySupabaseDependency("archive/database/supabase-migrations/001.sql"), "HISTORICAL_EVIDENCE_PRESERVE");
  assert.equal(classifySupabaseDependency("scripts\\recovery\\r8\\proof.mjs"), "HISTORICAL_EVIDENCE_PRESERVE");
  assert.equal(classifySupabaseDependency("scripts/phase-e-supabase-rollback-proof.mjs"), "TRANSITION_OR_CERTIFICATION");
  assert.equal(classifySupabaseDependency("unknown.txt"), "REVIEW_REQUIRED");
});

test("I1 current provider boundaries exist without direct Supabase SDK dependencies", async () => {
  for (const entry of phaseI1CanonicalDependencies.filter(({ classification }) => classification !== "HISTORICAL_EVIDENCE_PRESERVE")) {
    await access(new URL(entry.path, root));
    if (entry.classification === "ACTIVE_RUNTIME") {
      assert.doesNotMatch(await read(entry.path), /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']@supabase\//, entry.path);
    }
  }
  for (const path of ["package.json", "apps/backend/package.json", "apps/mobile/package.json", "packages/contracts/package.json"]) {
    const manifest = JSON.parse(await read(path));
    for (const dependencies of [manifest.dependencies, manifest.devDependencies, manifest.optionalDependencies]) {
      assert.equal(Object.keys(dependencies ?? {}).some((name) => name.startsWith("@supabase/")), false, path);
    }
  }
});

test("I1 preserves historical H5 and inventory evidence without authorizing decommission", async () => {
  const [inventory, h5] = await Promise.all([
    read("docs/architecture/TINDIO_PHASE_I1_SUPABASE_DEPENDENCY_INVENTORY.json").then(JSON.parse),
    read("docs/architecture/TINDIO_PHASE_H5_GO_NO_GO.json").then(JSON.parse)
  ]);
  assert.equal(inventory.activeRuntimeDependency, true);
  assert.equal(inventory.retirementAllowed, false);
  assert.equal(h5.decision, "NO_GO");
  assert.equal(h5.phaseIRetirementAllowed, false);
});
