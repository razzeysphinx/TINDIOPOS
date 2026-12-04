import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectLocalDatabase } from "./local-postgres.mjs";

const identifier = (value) => `"${value.replaceAll('"', '""')}"`;

export function validateWorkerSql(sql) {
  assert.ok(/^\s*(?:select|insert|update)\b/iu.test(sql) && !sql.includes(";"), "Authenticated fixture queries require a single SELECT, INSERT or UPDATE statement.");
}

export function compileRpc(name, candidates, values) {
  assert.match(name, /^[a-z][a-z0-9_]*$/u, "Invalid RPC name.");
  const keys = Object.keys(values);
  const matches = candidates.filter((candidate) => {
    const required = candidate.args.slice(0, candidate.args.length - candidate.defaults);
    return keys.every((key) => candidate.args.some((arg) => arg.name === key))
      && required.every((arg) => Object.hasOwn(values, arg.name));
  });
  assert.equal(matches.length, 1, `RPC ${name} must match exactly one named-argument signature.`);
  const routine = matches[0];
  const args = keys.map((key) => routine.args.find((arg) => arg.name === key));
  return {
    routine,
    sql: `select * from public.${identifier(name)}(${args.map((arg, index) => `${identifier(arg.name)} => $${index + 1}::${arg.type}`).join(", ")})`,
    values: args.map((arg) => arg.json && values[arg.name] !== null ? JSON.stringify(values[arg.name]) : values[arg.name]),
  };
}

export async function openLocalConcurrency(prefix) {
  assert.match(prefix, /^[a-z0-9-]{1,40}$/u);
  const clients = [];
  async function connect() { const client = await connectLocalDatabase(); clients.push(client); return client; }
  const close = async () => { await Promise.allSettled(clients.map((client) => client.end())); };
  try {
    const admin = await connect();
    const evidence = await connect();
    const first = await connect();
    const second = await connect();
    const runId = randomUUID();
    const subject = randomUUID();
    const email = `${prefix}-${runId}@tindio.test`;
    await admin.query("begin");
    try {
      await admin.query("insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3::jsonb)", [subject, email, JSON.stringify({ full_name: "Local concurrency owner fixture" })]);
      // The local Auth trigger preserves legacy pgTAP links. Current routines use Neon links.
      await admin.query("insert into private.identity_links(provider,provider_subject,profile_id) values('neon',$1,$2)", [subject, subject]);
      await admin.query("commit");
    } catch (error) { await admin.query("rollback"); throw error; }
    const claims = JSON.stringify({ sub: subject, email, role: "authenticated", iss: "https://local-fixture.neonauth.neon.tech" });
    const metadata = new Map();
    function signatures(name) {
      if (!metadata.has(name)) metadata.set(name, admin.query(`
        select routine.proretset as set, type.typtype = 'c' or type.typname = 'record' as structured,
          routine.pronargdefaults as defaults,
          coalesce((select jsonb_agg(jsonb_build_object(
            'name', routine.proargnames[argument.ordinal::integer], 'type', argument.type_oid::regtype::text,
            'json', argument_type.typname in ('json','jsonb')
          ) order by argument.ordinal)
          from unnest(coalesce(routine.proallargtypes,routine.proargtypes::oid[]))
            with ordinality argument(type_oid,ordinal)
          join pg_type argument_type on argument_type.oid = argument.type_oid
          where coalesce(routine.proargmodes[argument.ordinal::integer]::text,'i') in ('i','b','v')), '[]'::jsonb) as args
        from pg_proc routine join pg_namespace namespace on namespace.oid = routine.pronamespace
        join pg_type type on type.oid = routine.prorettype
        where namespace.nspname = 'public' and routine.proname = $1 and routine.prokind = 'f'
      `, [name]).then((result) => result.rows));
      return metadata.get(name);
    }
    function worker(client) {
      let queue = Promise.resolve();
      function transaction(prepare) {
        const execute = async () => {
          try {
            const call = await prepare();
            await client.query("begin");
            await client.query("set local statement_timeout = '30s'");
            await client.query("set local lock_timeout = '15s'");
            await client.query("set local role authenticated");
            await client.query("select set_config('request.jwt.claims',$1,true), set_config('request.jwt.claim.sub',$2,true)", [claims, subject]);
            const { rows } = await client.query(call.sql, call.values);
            const data = call.decode(rows);
            await client.query("commit");
            return { data, error: null };
          } catch (error) {
            await client.query("rollback").catch(() => {});
            return { data: null, error: { code: error.code ?? "LOCAL_RPC", message: error.message } };
          }
        };
        const result = queue.then(execute);
        queue = result.then(() => {}, () => {});
        return result;
      }
      return {
        rpc(name, values = {}) {
          return transaction(async () => {
            const call = compileRpc(name, await signatures(name), values);
            return { ...call, decode: (rows) => call.routine.set ? rows : call.routine.structured ? rows[0] : rows[0]?.[name] };
          });
        },
        query(sql, values = [], { single = false } = {}) {
          return transaction(() => {
            validateWorkerSql(sql);
            return { sql, values, decode: (rows) => {
              if (single) assert.equal(rows.length, 1, "Authenticated fixture query must return exactly one row.");
              return single ? rows[0] : rows;
            } };
          });
        },
      };
    }
    const clientA = worker(first);
    const clientB = worker(second);
    for (const client of [clientA, clientB]) {
      const { data, error } = await client.rpc("current_profile_id");
      assert.ok(!error && data === subject, "Local authenticated concurrency identity did not resolve its fixture profile.");
    }
    async function scalar(sql) {
      assert.match(sql, /^\s*select\b/iu, "Evidence must be a SELECT.");
      await evidence.query("begin read only");
      try {
        await evidence.query("set local statement_timeout = '30s'");
        const result = await evidence.query(sql);
        assert.ok(!Array.isArray(result) && result.rows.length === 1 && result.fields.length === 1, "Evidence must return one scalar value.");
        return result.rows[0][result.fields[0].name];
      } finally { await evidence.query("rollback"); }
    }
    return {
      runId, profileId: subject, clientA, clientB, close, scalar,
      fixture: async (sql) => {
        await admin.query("begin");
        try {
          await admin.query("set local statement_timeout = '30s'");
          await admin.query("set local lock_timeout = '15s'");
          const result = await admin.query(sql);
          await admin.query("commit");
          return result;
        } catch (error) { await admin.query("rollback"); throw error; }
      },
      number: async (sql) => Number(await scalar(sql)),
      json: async (sql) => { const value = await scalar(sql); return typeof value === "string" ? JSON.parse(value) : value; },
    };
  } catch (error) { await close(); throw error; }
}
