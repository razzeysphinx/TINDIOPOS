import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { connectLocalDatabase } from "./local-postgres.mjs";
import { readDatabaseCatalog, renderDatabaseTypes } from "./database-types.mjs";

test("PostgreSQL catalog preserves argument modes, default columns and FK names through the real driver", async () => {
  const client = await connectLocalDatabase();
  const name = `types_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query("begin");
    await client.query("set local statement_timeout = '30s'");
    await client.query(`
      create table public.${name} (
        id integer generated always as identity primary key,
        parent_id integer unique references public.${name}(id),
        label text not null default 'fixture'
      );
      create function public.${name}(input_label text default 'fixture')
        returns table(result text) language sql as $$ select input_label $$;
    `);
    const catalog = await readDatabaseCatalog(client);
    const routine = catalog.routines.find((row) => row.name === name);
    assert.deepEqual(routine.modes, ["i", "t"]);
    assert.deepEqual(routine.names, ["input_label", "result"]);
    assert.equal(routine.defaults, 1);
    const relation = catalog.relations.find((row) => row.name === name);
    const foreignKey = catalog.relationships.find((row) => row.relation === relation.oid);
    assert.deepEqual(foreignKey.columns, ["parent_id"]);
    assert.deepEqual(foreignKey.referenced_columns, ["id"]);
    assert.equal(foreignKey.one, true);
    const columns = catalog.columns.filter((row) => row.relation === relation.oid);
    assert.equal(columns.find((row) => row.name === "id").identity, "a");
    assert.equal(columns.find((row) => row.name === "label").hasdefault, true);
    const generated = renderDatabaseTypes(catalog, await readFile("src/lib/database/database.types.ts", "utf8"));
    assert.equal(renderDatabaseTypes(catalog, generated), generated);
  } finally {
    await client.query("rollback").catch(() => {});
    await client.end();
  }
});
