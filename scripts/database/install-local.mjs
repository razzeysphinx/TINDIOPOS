import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { connectLocalDatabase, localDatabaseUrl } from "./local-postgres.mjs";
import { loadCanonicalInstall, providerSql } from "./canonical-install-core.mjs";

async function main() {
  assert.equal(
    process.env.TINDIO_DATABASE_INSTALL,
    "YES",
    "Set TINDIO_DATABASE_INSTALL=YES to reset the disposable local database.",
  );

  const url = localDatabaseUrl();
  const parsed = new URL(url);
  assert.ok(
    ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname.toLowerCase()),
    "Canonical local installation requires a loopback database target.",
  );

  const install = await loadCanonicalInstall();

  // Guarded disposable PostgreSQL test fixture only.
  const client = await connectLocalDatabase();
  try {
  await client.query( `
    drop schema if exists private cascade;
    drop schema if exists public cascade;
    drop schema if exists auth cascade;
    create schema public;
  `);
  await client.query(await readFile(new URL("./local-fixture.sql", import.meta.url), "utf8"));
  await client.query( await providerSql("local", "00_extensions.sql"));
  await client.query( install.baseline);
  await client.query( await providerSql("local", "00_roles.sql"));
  for (const migration of install.migrations) await client.query( migration.sql);
  await client.query( await providerSql("local", "01_identity.sql"));

  console.log(JSON.stringify({
    provider: "local",
    host: parsed.hostname,
    baselineSha256: install.baselineSha256,
    migrations: install.migrations.map(({ name }) => name),
  }, null, 2));
  console.log("TINDIO CANONICAL LOCAL INSTALL: PASS");
  } finally { await client.end(); }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exit(1);
});
