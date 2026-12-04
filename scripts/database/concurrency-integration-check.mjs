import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { openLocalConcurrency } from "./concurrency-local.mjs";
import { connectLocalDatabase } from "./local-postgres.mjs";

test("local concurrency uses overlapping authenticated sessions, RLS and rollback recovery", async () => {
  const local = await openLocalConcurrency("concurrency-regression");
  let admin;
  let locked = false;
  let pending = [];
  const name = `race_${randomUUID().replaceAll("-", "")}`;
  const lock = Number.parseInt(randomUUID().slice(0, 7), 16);
  try {
    admin = await connectLocalDatabase();
    await admin.query(`
      create table public.${name}(operation uuid primary key, actor uuid not null, payload jsonb not null);
      alter table public.${name} enable row level security;
      grant select, insert on public.${name} to authenticated;
      create policy fixture_owner on public.${name}
        using (actor = (select public.current_profile_id()))
        with check (actor = (select public.current_profile_id()));
      create function public.${name}(target_operation uuid, target_payload jsonb, target_actor uuid default null)
      returns jsonb language plpgsql security invoker as $$ begin
        perform pg_advisory_xact_lock(${lock}::bigint);
        insert into public.${name}(operation,actor,payload)
        values(target_operation,coalesce(target_actor,public.current_profile_id()),target_payload)
        on conflict(operation) do nothing;
        return jsonb_build_object('pid',pg_backend_pid(),'role',current_user,'actor',public.current_profile_id());
      end $$;
    `);
    await admin.query("select pg_advisory_lock($1::bigint)", [lock]);
    locked = true;
    const payload = [{ quantity: 1 }];
    const args = { target_operation: randomUUID(), target_payload: payload };
    pending = [local.clientA.rpc(name, args), local.clientB.rpc(name, args)];
    try {
      const deadline = Date.now() + 5000;
      let waiting = [];
      while (Date.now() < deadline) {
        waiting = (await admin.query(`select pid from pg_stat_activity
          where datname = current_database() and state = 'active' and wait_event_type = 'Lock'
            and query like $1`, [`%public."${name}"%`])).rows;
        if (waiting.length === 2) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.equal(new Set(waiting.map((row) => row.pid)).size, 2, "Both workers must overlap while waiting for the same fixture lock.");
    } finally {
      await admin.query("select pg_advisory_unlock($1::bigint)", [lock]);
      locked = false;
    }
    const results = await Promise.all(pending);
    assert.ok(results.every((result) => !result.error && result.data.role === "authenticated"));
    assert.notEqual(results[0].data.pid, results[1].data.pid);
    assert.equal(results[0].data.actor, results[1].data.actor);
    const { rows } = await admin.query(`select actor,payload from public.${name}`);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].payload, payload);
    assert.equal(rows[0].actor, results[0].data.actor);
    const denied = await local.clientA.rpc(name, { ...args, target_operation: randomUUID(), target_actor: randomUUID() });
    assert.equal(denied.error?.code, "42501");
    const recovered = await local.clientA.rpc("current_profile_id");
    assert.equal(recovered.error, null);
    assert.equal(recovered.data, rows[0].actor);
    const direct = await local.clientA.query(`select actor,payload from public.${name} where operation=$1`, [args.target_operation], { single: true });
    assert.equal(direct.error, null);
    assert.deepEqual(direct.data.payload, payload);
    const deniedInsert = await local.clientA.query(`insert into public.${name}(operation,actor,payload) values($1,$2,$3::jsonb)`, [randomUUID(), randomUUID(), JSON.stringify(payload)]);
    assert.equal(deniedInsert.error?.code, "42501");
    const invalidStatement = await local.clientA.query("select 1; set role postgres");
    assert.ok(invalidStatement.error);
    const recoveredQuery = await local.clientA.query(`select actor from public.${name} where operation=$1`, [args.target_operation], { single: true });
    assert.equal(recoveredQuery.error, null);
    assert.equal(recoveredQuery.data.actor, rows[0].actor);
    await admin.query(`
      create function public.${name}_guard() returns trigger language plpgsql as $$
        begin raise exception 'fixture updates are guarded' using errcode='42501'; end $$;
      create trigger fixture_guard before update on public.${name}
        for each row execute function public.${name}_guard();
    `);
    await assert.rejects(local.fixture(`
      alter table public.${name} disable trigger fixture_guard;
      update public.${name} set payload='{"changed":true}'::jsonb;
      select 1/0;
      alter table public.${name} enable trigger fixture_guard;
    `));
    const afterFailedFixture = await admin.query(`select payload from public.${name}`);
    assert.deepEqual(afterFailedFixture.rows[0].payload, payload);
    const trigger = await admin.query("select tgenabled from pg_trigger where tgrelid=$1::regclass and tgname='fixture_guard'", [`public.${name}`]);
    assert.equal(trigger.rows[0].tgenabled, "O");
  } finally {
    if (locked) await admin.query("select pg_advisory_unlock($1::bigint)", [lock]).catch(() => {});
    await Promise.allSettled(pending);
    try {
      if (admin) {
        try {
          await admin.query(`drop function if exists public.${name}(uuid,jsonb,uuid)`);
          await admin.query(`drop table if exists public.${name}`);
          await admin.query(`drop function if exists public.${name}_guard()`);
        } finally { await admin.end(); }
      }
    } finally { await local.close(); }
  }
});
