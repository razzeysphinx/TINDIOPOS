import assert from "node:assert/strict";

// Active checking compiles bodies without invoking application routines.
// See https://github.com/okbob/plpgsql_check#checking-all-of-your-code
export async function inspectLocalFunctions(client) {
  const { rows: available } = await client.query("select name from pg_available_extensions where name = 'plpgsql_check'");
  assert.equal(available.length, 1, "BLOCKED: install the PostgreSQL plpgsql_check extension package for local function lint.");
  await client.query("create extension if not exists plpgsql_check with schema extensions");
  const { rows: [extension] } = await client.query(`
    select namespace.nspname as schema from pg_extension extension
    join pg_namespace namespace on namespace.oid = extension.extnamespace
    where extension.extname = 'plpgsql_check'
  `);
  const checker = `"${extension.schema.replaceAll('"', '""')}".plpgsql_check_function_tb`;
  const { rows: targets } = await client.query(`
    select distinct routine.oid, routine.oid::regprocedure::text as signature,
      routine.prorettype = 'trigger'::regtype as is_trigger,
      trigger.tgrelid as relation_oid, trigger.tgrelid::regclass::text as relation,
      trigger.tgoldtable as old_table, trigger.tgnewtable as new_table
    from pg_proc routine
    join pg_namespace namespace on namespace.oid = routine.pronamespace
    join pg_language language on language.oid = routine.prolang
    left join pg_trigger trigger on trigger.tgfoid = routine.oid
    where namespace.nspname in ('public', 'private') and language.lanname = 'plpgsql'
      and not exists (
        select 1 from pg_depend dependency
        where dependency.classid = 'pg_proc'::regclass and dependency.objid = routine.oid
          and dependency.refclassid = 'pg_extension'::regclass and dependency.deptype = 'e'
      )
    order by signature, relation
  `);
  assert.ok(targets.length > 0, "Function lint found no application PL/pgSQL routines.");
  const diagnostics = [];
  for (const target of targets) {
    if (target.is_trigger && !target.relation_oid) {
      diagnostics.push({ signature: target.signature, relation: null, level: "unchecked", message: "Trigger has no relation to supply its row type." });
      continue;
    }
    const { rows } = await client.query(`
      select lineno, sqlstate, level, message from ${checker}(
        $1::oid::regprocedure, relid => $2::oid::regclass,
        fatal_errors => false, oldtable => $3::name, newtable => $4::name
      )
    `, [target.oid, target.relation_oid ?? 0, target.old_table, target.new_table]);
    diagnostics.push(...rows.map((row) => ({ signature: target.signature, relation: target.relation, ...row })));
  }
  return { targets, diagnostics };
}
