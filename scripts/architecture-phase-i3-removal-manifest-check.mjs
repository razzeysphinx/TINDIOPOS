import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { retirementRequirements } from "./phase-i-retirement-gate.mjs";
import { planSupabaseRemoval } from "./phase-i-removal-planner.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const complete = () => Object.fromEntries(retirementRequirements.map((key) => [key, true]));

test("I3 planner refuses removal while retirement requirements are absent", () => {
  const plan = planSupabaseRemoval({}, ["src/lib/database/server.ts"]);
  assert.equal(plan.executable, false);
  assert.equal(plan.decision, "PLAN_ONLY_DO_NOT_EXECUTE");
});

test("I3 planner never treats historical evidence as a removal target", () => {
  const plan = planSupabaseRemoval(complete(), ["supabase/migrations/001.sql", "docs/archive/audit.md"]);
  assert.equal(plan.executable, false);
  assert.deepEqual(plan.protectedPaths, ["supabase/migrations/001.sql", "docs/archive/audit.md"]);
});

test("I3 protects current archive and recovery roots including directory targets", () => {
  const paths = [
    "archive", "archive/database/supabase-migrations/001.sql",
    "scripts/recovery", "scripts\\recovery\\r8\\proof.mjs",
    "docs/recovery/proof.json", "docs/mobile-program/evidence/proof.json",
    "apps/mobile/evidence/proof.json",
    "./archive/proof.json", "src/../archive/proof.json", "ARCHIVE/proof.json",
    "scripts/./recovery/proof.json", "../archive/proof.json", "C:\\archive\\proof.json",
    ".", "", "archive/..", "docs", "scripts", "apps/mobile", "supabase",
    "docs/", "scripts/", "apps/mobile/", "supabase/", "./", "/",
  ];
  const plan = planSupabaseRemoval(complete(), paths);
  assert.equal(plan.executable, false);
  assert.deepEqual(plan.protectedPaths, paths);
  assert.equal(planSupabaseRemoval(complete(), ["src/retired-client.ts"]).executable, true);
});

test("I3 manifest is ordered, non-destructive, and excludes project deletion", async () => {
  const manifest = JSON.parse(await read("docs/architecture/TINDIO_PHASE_I3_REMOVAL_MANIFEST.json"));
  assert.deepEqual(manifest.orderedOperations.map(({ order }) => order), [1, 2, 3, 4, 5]);
  assert.equal(manifest.removalExecuted, false);
  assert.equal(manifest.projectDeletionIncluded, false);
  assert.equal(manifest.currentDecision, "PLAN_ONLY_DO_NOT_EXECUTE");
});
