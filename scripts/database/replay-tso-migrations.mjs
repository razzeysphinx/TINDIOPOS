import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const backendRequire = createRequire(new URL("../../apps/backend/package.json", import.meta.url));
const { Client } = backendRequire("pg");
const migrationPattern = /^(?<number>\d{4})_.+\.sql$/u;

const mode = process.env.TINDIO_TSO_MIGRATION_MODE;
assert.ok(
  ["ISOLATED_REPLAY", "CANONICAL_PROMOTION"].includes(mode),
  "Set TINDIO_TSO_MIGRATION_MODE to an explicitly approved migration mode.",
);
if (mode === "CANONICAL_PROMOTION") {
  assert.equal(
    process.env.TINDIO_TSO_CANONICAL_BRANCH_ID,
    "br-snowy-heart-b5nf6q3n",
    "Canonical promotion requires the explicitly approved branch ID.",
  );
}
assert.ok(process.env.DATABASE_URL_UNPOOLED, "DATABASE_URL_UNPOOLED is required.");

const target = new URL(process.env.DATABASE_URL_UNPOOLED);
assert.equal(target.protocol, "postgresql:", "A PostgreSQL URL is required.");
assert.ok(target.hostname.endsWith(".neon.tech"), "A Neon target is required.");
assert.ok(!target.hostname.includes("-pooler"), "Use a direct Neon endpoint.");
assert.equal(
  decodeURIComponent(target.pathname.slice(1)),
  "tindio_r6_recovery",
  "The TSO rehearsal must target tindio_r6_recovery.",
);

const directory = path.resolve("database/migrations");
const migrations = (await readdir(directory))
  .filter((name) => migrationPattern.test(name))
  .filter((name) => {
    const number = Number(migrationPattern.exec(name).groups.number);
    return number >= 20 && number <= 58;
  })
  .sort();

assert.equal(migrations.length, 39, "Expected the complete 0020-0058 migration sequence.");

const client = new Client({ connectionString: target.toString() });
await client.connect();

try {
  for (const migration of migrations) {
    const sql = await readFile(path.join(directory, migration), "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("commit");
      console.log(`APPLIED ${migration}`);
    } catch (error) {
      await client.query("rollback");
      throw new Error(`Migration failed: ${migration}`, { cause: error });
    }
  }
} finally {
  await client.end();
}

console.log(`TSO MIGRATION ${mode}: PASS (${migrations.length}/${migrations.length})`);
