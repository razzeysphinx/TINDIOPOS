import assert from "node:assert/strict";
import { createRequire } from "node:module";

export function localDatabaseUrl(value = process.env.TINDIO_LOCAL_DATABASE_URL) {
  assert.ok(value, "BLOCKED: set TINDIO_LOCAL_DATABASE_URL to a disposable loopback PostgreSQL database named tindio_test_*.");
  const url = new URL(value);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol), "PostgreSQL URL required.");
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname), "Local certification rejects non-loopback targets.");
  assert.equal(url.search, "", "Local certification rejects connection URL overrides.");
  assert.ok(/^\/tindio_test_[a-z0-9_]+$/u.test(url.pathname), "Disposable database name must start with tindio_test_.");
  return value;
}

export async function connectLocalDatabase() {
  const connectionString = localDatabaseUrl();
  const require = createRequire(new URL("../../apps/backend/package.json", import.meta.url));
  const { Client } = require("pg");
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    // Validate the actual TCP peer. A loopback-published CI service can report
    // its container address from inet_server_addr(), which is not the peer.
    assert.ok(["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(client.connection.stream.remoteAddress), "Connected TCP peer must be loopback.");
    const { rows: [target] } = await client.query("select current_database() as name");
    assert.ok(/^tindio_test_[a-z0-9_]+$/u.test(target.name), "Connected database is not disposable.");
    const { rows } = await client.query("select name from pg_available_extensions where name in ('pgtap', 'pgcrypto', 'pg_trgm')");
    assert.equal(rows.length, 3, "BLOCKED: local PostgreSQL requires installed pgTAP, pgcrypto and pg_trgm extension packages.");
    return client;
  } catch (error) {
    await client.end().catch(() => {});
    // Do not echo driver errors that might contain connection details.
    throw new Error(`BLOCKED: local PostgreSQL prerequisites unavailable (${error.code ?? "target or extension validation failed"}).`);
  }
}
