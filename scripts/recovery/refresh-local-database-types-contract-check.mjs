import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const script = readFileSync("scripts/recovery/refresh-local-database-types-contract.mjs", "utf8");

test("database type refresh uses the guarded disposable PostgreSQL connection", () => {
  assert.match(script, /connectLocalDatabase/);
  assert.match(script, /await assertLocalDatabaseTarget\(\)/);
  assert.doesNotMatch(script, /parseAndValidateLocalSupabaseStatus|exec.*supabase/);
  assert.match(script, /"lib", "database", "database.types.ts"/);
});

test("database type refresh uses the canonical generator", () => {
  assert.match(script, /scripts\/generate-local-database-types\.mjs/);
});

test("database type refresh preserves key TINDIO contracts", () => {
  for (const marker of [
    "current_profile_id", "organizations:", "stores:", "employees:", "products:",
    "inventory_levels:", "inventory_movements:", "sales:", "payments:", "receipts:",
    "get_pos_device_sync_checkpoint",
  ]) {
    assert.match(script, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("database type refresh does not bypass certification", () => {
  assert.doesNotMatch(script, /certification-contract\.mjs/);
  assert.doesNotMatch(script, /verifyGeneratedTextContract/);
});

test("failed generation or validation restores the previous type file", () => {
  assert.match(script, /catch \(error\)\s*\{\s*await writeFile\(TYPE_FILE, before, "utf8"\);\s*throw error;/);
});
