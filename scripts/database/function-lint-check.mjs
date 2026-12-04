import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { connectLocalDatabase } from "./local-postgres.mjs";
import { inspectLocalFunctions } from "./function-lint.mjs";

test("local function lint detects invalid bodies and checks each trigger relation", async () => {
  const client = await connectLocalDatabase();
  const prefix = `lint_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query("begin");
    await client.query("set local statement_timeout = '30s'");
    await client.query("set local lock_timeout = '5s'");
    await client.query(`
      create table public.${prefix}_good (value integer);
      create table public.${prefix}_bad (other integer);
      create function public.${prefix}_valid() returns integer language plpgsql
        as $$ begin return 1; end $$;
      create function public.${prefix}_invalid() returns integer language plpgsql
        as $$ begin return missing_lint_identifier; end $$;
      create function public.${prefix}_trigger() returns trigger language plpgsql
        as $$ begin new.value := 1; return new; end $$;
      create trigger lint_fixture before insert on public.${prefix}_good
        for each row execute function public.${prefix}_trigger();
      create trigger lint_fixture before insert on public.${prefix}_bad
        for each row execute function public.${prefix}_trigger();
      create function public.${prefix}_orphan() returns trigger language plpgsql
        as $$ begin return new; end $$;
    `);
    const { targets, diagnostics } = await inspectLocalFunctions(client);
    const errors = diagnostics.filter((row) => row.level === "error");
    assert.ok(targets.some((row) => row.signature.includes(`${prefix}_valid`)));
    assert.ok(!errors.some((row) => row.signature.includes(`${prefix}_valid`)));
    assert.ok(errors.some((row) => row.signature.includes(`${prefix}_invalid`)));
    const triggerTargets = targets.filter((row) => row.signature.includes(`${prefix}_trigger`));
    assert.equal(triggerTargets.length, 2);
    assert.ok(errors.some((row) => row.signature.includes(`${prefix}_trigger`) && row.relation.includes(`${prefix}_bad`)));
    assert.ok(!errors.some((row) => row.signature.includes(`${prefix}_trigger`) && row.relation.includes(`${prefix}_good`)));
    assert.ok(diagnostics.some((row) => row.signature.includes(`${prefix}_orphan`) && row.level === "unchecked"));
  } finally {
    await client.query("rollback").catch(() => {});
    await client.end();
  }
});
