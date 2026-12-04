import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { connectLocalDatabase } from "./local-postgres.mjs";

const client = await connectLocalDatabase();
try {
  await client.query("create extension if not exists pgtap with schema extensions");
  await client.query("grant usage on schema extensions to tindio_anon, tindio_authenticated, tindio_service");
  await client.query("set search_path = public, extensions");
  const requested = process.argv.slice(2);
  for (const file of requested) assert.match(file, /^database\/tests\/[a-z0-9_]+\.test\.sql$/u, "Only preserved database test files may be selected.");
  const files = requested.length ? requested.map((file) => path.basename(file)) : (await readdir("database/tests")).filter((name) => name.endsWith(".test.sql")).sort();
  assert.ok(files.length > 0, "No pgTAP tests discovered.");
  const failures = [];
  for (const name of files) {
    const sql = await readFile(path.join("database/tests", name), "utf8");
    const transactionSource = sql.replace(/^(?:\s|--[^\n]*(?:\n|$))*/u, "");
    assert.match(transactionSource, /^begin\s*;/iu, `${name} must begin a rollback-only transaction.`);
    assert.match(sql.trim(), /rollback\s*;$/iu, `${name} must roll back its fixture.`);
    try {
      const result = await client.query(sql);
      const results = Array.isArray(result) ? result : [result];
      const output = results.flatMap(({ rows }) => rows.flatMap((row) => Object.values(row))).filter((value) => typeof value === "string").join("\n");
      const diagnostics = output.split("\n").filter((line) => /^(?:not ok\b|Bail out!|#)/u.test(line)).join("\n");
      assert.doesNotMatch(output, /^(?:not ok\b|Bail out!|# Looks like you)/imu, `${name} reported a TAP failure.\n${diagnostics}`);
      const plans = [...output.matchAll(/^1\.\.(\d+)\s*$/gmu)];
      const assertions = [...output.matchAll(/^(?:ok|not ok)\s+\d+\b/gmu)];
      assert.equal(plans.length, 1, `${name} must emit exactly one TAP plan.`);
      assert.equal(assertions.length, Number(plans[0][1]), `${name} TAP assertion count differs from plan.`);
      console.log(`PASS ${name} (${assertions.length} assertions)`);
    } catch (error) {
      failures.push(name);
      console.error(`FAIL ${name}: ${error.message}`);
    } finally {
      await client.query("rollback");
    }
  }
  assert.equal(failures.length, 0, `SQL tests failed: ${failures.join(", ")}`);
} finally {
  await client.end();
}
