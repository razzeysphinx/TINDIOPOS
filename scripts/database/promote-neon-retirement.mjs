import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";

const project = "divine-sound-41148108";
const branch = "br-snowy-heart-b5nf6q3n";
const recoveryBranch = "br-bold-block-b5m7yff2";
const directory = new URL("../../database/migrations/", import.meta.url);
const evidenceDirectory = new URL("../../.audit/", import.meta.url);
const apply = process.argv.includes("--apply");
let stage = "configuration";
let client;

try {
  const url = new URL(process.env.DATABASE_URL_UNPOOLED ?? "");
  assert.equal(url.protocol, "postgresql:");
  assert.equal(url.hostname, "ep-wandering-voice-b5w9m9db.c-7.us-east-2.aws.neon.tech");
  assert.equal(url.pathname, "/tindio_r6_recovery");
  assert.equal(url.username, "tindio_r6_recovery_owner");
  url.searchParams.set("sslmode", "verify-full");
  if (apply) {
    assert.equal(process.env.TINDIO_APPROVED_MIGRATION_BRANCH, branch);
    assert.equal(process.env.TINDIO_APPROVED_RECOVERY_BRANCH, recoveryBranch);
    assert.equal(process.env.TINDIO_APPROVED_MIGRATION_RANGE, "0060-0083");
  }

  const names = (await readdir(directory)).filter(name => /^00(?:6\d|7\d|8[0-3])_.+\.sql$/u.test(name)).sort();
  assert.equal(names.length, 24);
  const migrations = await Promise.all(names.map(async name => {
    const source = (await readFile(new URL(name, directory), "utf8")).replace(/\r\n/gu, "\n");
    // Migration 0060 has no wrapper. Later files own one outer transaction.
    const hasBegin = /(?:^|\n)begin;/u.test(source);
    const hasCommit = /commit;$/u.test(source.trimEnd());
    assert.equal(hasBegin, hasCommit, `Incomplete transaction wrapper in ${name}`);
    const sql = hasBegin
      ? source.replace(/(^|\n)begin;/u, "$1").replace(/commit;\s*$/u, "")
      : source;
    return { name, sha256: createHash("sha256").update(source).digest("hex"), sql };
  }));
  const require = createRequire(new URL("../../apps/backend/package.json", import.meta.url));
  const { Client } = require("pg");
  client = new Client({ connectionString: url.toString(), connectionTimeoutMillis: 15000, statement_timeout: 180000 });
  await client.connect();
  await client.query(apply ? "begin" : "begin read only");
  try {
    await client.query("set local lock_timeout = '5s'");
    stage = "preflight";
    const { rows: [before] } = await client.query(`select
      (select count(*)::text from public.sales) as sales,
      (select count(*)::text from public.payments) as payments,
      (select count(*)::text from public.inventory_movements) as inventory_movements,
      (select count(*)::text from public.profiles) as profiles,
      (select count(*)::text from private.identity_links) as identity_links`);
    const fingerprintSql = `select relation, md5(coalesce(string_agg(row_hash, '' order by row_hash), '')) as fingerprint
      from (
        select 'sales' as relation, md5(row_to_json(t)::text) as row_hash from public.sales t
        union all select 'payments', md5(row_to_json(t)::text) from public.payments t
        union all select 'inventory_movements', md5(row_to_json(t)::text) from public.inventory_movements t
        union all select 'profiles', md5(row_to_json(t)::text) from public.profiles t
        union all select 'identity_links', md5(row_to_json(t)::text) from private.identity_links t
      ) records group by relation order by relation`;
    const { rows: fingerprints } = await client.query(fingerprintSql);
    const { rows: existing } = await client.query("select to_regprocedure('public.station_workspace_v1(uuid,uuid,text,text,uuid,jsonb)') is not null as workspace_present");
    assert.equal(existing[0].workspace_present, false, "The batch may already be partially applied. Inspect the target before retrying.");
    await mkdir(evidenceDirectory, { recursive: true });
    const summary = {
      project, branch, recoveryBranch, mode: apply ? "APPLY" : "READ_ONLY_PREFLIGHT",
      checkedAt: new Date().toISOString(), before, fingerprints,
      migrations: migrations.map(({ name, sha256 }) => ({ name, sha256 })),
    };
    if (apply) {
      const review = JSON.parse(await readFile(new URL("retirement-promotion-preflight.json", evidenceDirectory), "utf8"));
      assert.deepEqual(review.migrations, summary.migrations, "Migration sources changed after review.");
      assert.equal(review.recoveryBranch, recoveryBranch);
      stage = "save_previous_function_definitions";
      const { rows: functions } = await client.query(`select pg_get_functiondef(p.oid) as definition
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'private') order by n.nspname, p.proname, p.oid`);
      await writeFile(new URL("retirement-pre-promotion-functions.json", evidenceDirectory), JSON.stringify(functions));
      for (const migration of migrations) {
        stage = migration.name;
        await client.query(migration.sql);
      }
      stage = "preservation_check";
      const { rows: [after] } = await client.query(`select
        (select count(*)::text from public.sales) as sales,
        (select count(*)::text from public.payments) as payments,
        (select count(*)::text from public.inventory_movements) as inventory_movements,
        (select count(*)::text from public.profiles) as profiles,
        (select count(*)::text from private.identity_links) as identity_links`);
      assert.deepEqual(after, before);
      assert.deepEqual((await client.query(fingerprintSql)).rows, fingerprints);
      const { rows: [integrity] } = await client.query(`select
        (select count(*)::integer from pg_index where not indisvalid) as invalid_indexes,
        (select count(*)::integer from pg_constraint where not convalidated) as unvalidated_constraints`);
      assert.equal(integrity.invalid_indexes, 0);
      assert.equal(integrity.unvalidated_constraints, 0);
      await client.query("commit");
      summary.after = after;
      await writeFile(new URL("retirement-promotion-result.json", evidenceDirectory), JSON.stringify(summary, null, 2));
    } else {
      await client.query("rollback");
      await writeFile(new URL("retirement-promotion-preflight.json", evidenceDirectory), JSON.stringify(summary, null, 2));
    }
    console.log(JSON.stringify({ mode: summary.mode, branch, recoveryBranch, migrations: migrations.length, counts: before, status: "PASS" }));
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  }
} catch {
  console.error(JSON.stringify({ status: "FAIL", stage, message: "Promotion preflight or application failed. Secret-bearing diagnostics suppressed. Inspect the target before any retry." }));
  process.exitCode = 1;
} finally {
  await client?.end();
}
