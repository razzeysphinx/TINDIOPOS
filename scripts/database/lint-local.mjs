import assert from "node:assert/strict";
import { connectLocalDatabase } from "./local-postgres.mjs";
import { inspectLocalFunctions } from "./function-lint.mjs";

const client = await connectLocalDatabase();
try {
  await client.query("begin");
  await client.query("set local statement_timeout = '30s'");
  await client.query("set local lock_timeout = '5s'");
  const { targets, diagnostics } = await inspectLocalFunctions(client);
  const failures = diagnostics.filter((row) => row.level === "error" || row.level === "unchecked");
  for (const row of diagnostics) console.log(JSON.stringify(row));
  assert.equal(failures.length, 0, `Local PL/pgSQL lint failed: ${failures.length} errors or unchecked trigger contexts.`);
  console.log(`LOCAL PL/pgSQL LINT: PASS (${targets.length} function/relation contexts, ${diagnostics.length} warnings). Dynamic SQL and runtime behavior require separate tests.`);
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}
