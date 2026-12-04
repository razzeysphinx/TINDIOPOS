import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { renderDatabaseTypes } from "./database-types.mjs";

const previous = readFileSync("src/lib/database/database.types.ts", "utf8");
const catalog = {
  types: [
    { oid: 23, schema: "pg_catalog", name: "int4" },
    { oid: 25, schema: "pg_catalog", name: "text" },
    { oid: 3802, schema: "pg_catalog", name: "jsonb" },
    { oid: 2950, schema: "pg_catalog", name: "uuid" },
    { oid: 1009, schema: "pg_catalog", name: "_text", element: 25 },
    { oid: 8001, schema: "public", name: "status", kind: "e" },
    { oid: 8002, schema: "public", name: "label", kind: "d", base: 25 },
    { oid: 9001, schema: "public", name: "items", kind: "c", relation: 9000 },
  ],
  enums: [{ oid: 8001, label: "open", order: 1 }, { oid: 8001, label: "closed", order: 2 }],
  relations: [{ oid: 9000, schema: "public", name: "items", kind: "r" }],
  columns: [
    { relation: 9000, name: "id", type: 23, notnull: true, identity: "a" },
    { relation: 9000, name: "name", type: 8002, notnull: true },
    { relation: 9000, name: "tags", type: 1009, notnull: false },
    { relation: 9000, name: "status", type: 8001, notnull: true, hasdefault: true },
    { relation: 9000, name: "derived", type: 25, generated: "s", notnull: true },
  ],
  relationships: [{ relation: 9000, name: "items_parent_fkey", columns: ["id"], referenced: "items", referenced_columns: ["id"], one: true }],
  routines: [
    { schema: "public", name: "search_items", args: [25, 23], names: ["query", "limit"], defaults: 1, returns: 9001, set: true },
    { schema: "public", name: "search_items", args: [23], names: ["id"], defaults: 0, returns: 9001, set: true },
    { schema: "public", name: "summarize", args: [23, 25], names: ["input", "label"], modes: ["i", "t"], defaults: 0, returns: 25, set: true },
    { schema: "public", name: "increment", args: [23], names: ["value"], modes: ["b"], defaults: 0, returns: 23, set: false },
    { schema: "public", name: "positional_only", args: [23], defaults: 0, returns: 23, set: false },
    { schema: "public", name: "search_items", args: [23], defaults: 0, returns: 9001, set: true },
    { schema: "public", name: "defaulted_positional", args: [25, 23], names: ["label", ""], defaults: 1, returns: 25, set: false },
    { schema: "public", name: "defaulted_unnamed", args: [23], defaults: 1, returns: 23, set: false },
    { schema: "public", name: "raw_object", args: [3802], defaults: 0, returns: 3802, set: false },
    { schema: "public", name: "nullable_payment", args: [2950], names: ["payment_method_id"], defaults: 0, returns: 3802, set: false },
  ],
};

test("catalog generation preserves typed rows, write restrictions and RPC overloads", () => {
  const source = renderDatabaseTypes(catalog, previous) + `
    const row: TableRow<"items"> = { id: 1, name: "item", tags: null, status: "open", derived: "computed" };
    const insert: TablesInsert<"items"> = { name: "item" };
    // @ts-expect-error identity-always columns cannot be supplied
    const badIdentity: TablesInsert<"items"> = { id: 1, name: "item" };
    // @ts-expect-error generated columns cannot be updated
    const badUpdate: TablesUpdate<"items"> = { derived: "override" };
    // @ts-expect-error enum values remain constrained
    const badStatus: Enums<"status"> = "other";
    const relationship: Database["public"]["Tables"]["items"]["Relationships"][0]["isOneToOne"] = true;
    const args: Database["public"]["Functions"]["search_items"]["Args"] = { query: "a" };
    const overload: Database["public"]["Functions"]["search_items"]["Args"] = { id: 1 };
    const summary: Database["public"]["Functions"]["summarize"]["Returns"] = [{ label: "result" }];
    const inout: Database["public"]["Functions"]["increment"]["Returns"] = 2;
    // @ts-expect-error positional-only SQL signatures have no named RPC arguments
    const positional: Database["public"]["Functions"]["positional_only"]["Args"] = {};
    const defaulted: Database["public"]["Functions"]["defaulted_positional"]["Args"] = { label: "a" };
    const raw: Database["public"]["Functions"]["raw_object"]["Args"] = { payload: [1, "a"] };
    import type { NeonPostgrestClient } from "@neondatabase/postgrest-js";
    declare const client: NeonPostgrestClient<Database>;
    client.rpc("raw_object", { payload: [1, "a"] });
    client.rpc("search_items", { query: "a" });
    client.rpc("defaulted_unnamed", {});
    client.rpc("nullable_payment", { payment_method_id: null });
    // @ts-expect-error nullable UUID arguments still reject invalid primitive types
    client.rpc("nullable_payment", { payment_method_id: 1 });
    // @ts-expect-error omitting defaulted positional inputs does not permit arbitrary named arguments
    client.rpc("defaulted_unnamed", { bad: true });
    // @ts-expect-error raw JSON RPC types must not weaken the entire schema
    client.rpc("unknown_rpc", {});
    // @ts-expect-error named overloads remain checked
    client.rpc("search_items", { bad: true });
  `;
  const file = path.resolve(".audit/generated-type-contract.fixture.mts");
  const options = { strict: true, noEmit: true, skipLibCheck: true, types: [], target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext };
  const host = ts.createCompilerHost(options);
  const getSource = host.getSourceFile.bind(host);
  host.getSourceFile = (name, ...args) => path.resolve(name) === file
    ? ts.createSourceFile(name, source, options.target, true)
    : getSource(name, ...args);
  const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([file], options, host));
  assert.deepEqual(diagnostics.map((item) => ts.flattenDiagnosticMessageText(item.messageText, "\n")), []);
});

test("generation is stable when catalog query order changes", () => {
  const reversed = Object.fromEntries(Object.entries(catalog).map(([key, rows]) => [key, [...rows].reverse()]));
  assert.equal(renderDatabaseTypes(reversed, previous), renderDatabaseTypes(catalog, previous));
  const generated = renderDatabaseTypes(catalog, previous);
  assert.equal(renderDatabaseTypes(catalog, generated), generated);
});

test("unknown PostgreSQL types block generation instead of weakening the contract", () => {
  const changed = structuredClone(catalog);
  changed.columns[0].type = 999999;
  assert.throws(() => renderDatabaseTypes(changed, previous), /Unsupported PostgreSQL type/);
  const positional = structuredClone(catalog);
  positional.routines.find((routine) => routine.name === "positional_only").args = [999999];
  assert.throws(() => renderDatabaseTypes(positional, previous), /Unsupported PostgreSQL type/);
});
