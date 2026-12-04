import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile, rename, rm } from "node:fs/promises";
import { connectLocalDatabase } from "./database/local-postgres.mjs";
import { readDatabaseCatalog, renderDatabaseTypes } from "./database/database-types.mjs";

const outputFile = new URL("../src/lib/database/database.types.ts", import.meta.url);
const client = await connectLocalDatabase();
try {
  await client.query("begin isolation level repeatable read read only");
  await client.query("set local statement_timeout = '30s'");
  const catalog = await readDatabaseCatalog(client);
  assert.ok(catalog.routines.some((routine) => routine.schema === "public" && routine.name === "current_profile_id"), "Canonical identity routine is missing; no type file was changed.");
  const generated = renderDatabaseTypes(catalog, await readFile(outputFile, "utf8"));
  const temporary = new URL(`./database.types.${randomUUID()}.tmp`, outputFile);
  try {
    await writeFile(temporary, generated, { encoding: "utf8", flag: "wx" });
    await rename(temporary, outputFile);
  } finally { await rm(temporary, { force: true }); }
  console.log("Generated Database and TableRow contracts from guarded local PostgreSQL catalogs.");
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}
