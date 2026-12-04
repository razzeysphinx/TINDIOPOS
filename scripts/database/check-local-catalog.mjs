import assert from "node:assert/strict";
import { connectLocalDatabase } from "./local-postgres.mjs";

const client = await connectLocalDatabase();
try {
  await client.query("begin read only");
  const { rows: invalidIndexes } = await client.query(`
    select namespace.nspname, relation.relname
    from pg_index index_record
    join pg_class relation on relation.oid = index_record.indexrelid
    join pg_namespace namespace on namespace.oid = relation.relnamespace
    where namespace.nspname in ('public', 'private')
      and (not index_record.indisvalid or not index_record.indisready)
  `);
  assert.equal(invalidIndexes.length, 0, "Invalid or unfinished application indexes found.");
  const { rows: unvalidated } = await client.query(`
    select namespace.nspname, constraint_record.conname
    from pg_constraint constraint_record
    join pg_namespace namespace on namespace.oid = constraint_record.connamespace
    where namespace.nspname in ('public', 'private') and not constraint_record.convalidated
  `);
  assert.equal(unvalidated.length, 0, "Application constraints require validation.");
  const { rows: policies } = await client.query(`
    select count(*)::integer as count from pg_policies
    where schemaname in ('public', 'private')
  `);
  assert.ok(policies[0].count > 0, "Application RLS policy catalog is empty.");
  console.log(`PostgreSQL catalog checks passed: valid indexes, validated constraints, ${policies[0].count} RLS policies. Authorization behavior is tested separately by pgTAP.`);
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}
