import assert from "node:assert/strict";
import ts from "typescript";

const exposed = new Set(["public", "graphql_public"]);
const key = (value) => /^[A-Za-z_$][\w$]*$/u.test(value) ? value : JSON.stringify(value);
const object = (entries) => entries.length ? `{ ${entries.map(([name, type]) => `${key(name)}: ${type}`).join("; ")} }` : "{ [_ in never]: never }";
const sorted = (rows, field = "name") => [...rows].sort((a, b) => String(a[field]).localeCompare(String(b[field]), "en"));

// PostgreSQL catalog fields, not application table contents, are the source.
export async function readDatabaseCatalog(client) {
  const queries = {
    types: `select type.oid, namespace.nspname as schema, type.typname as name,
      type.typtype as kind, type.typelem as element, type.typbasetype as base,
      type.typrelid as relation from pg_type type
      join pg_namespace namespace on namespace.oid = type.typnamespace`,
    enums: `select enumtypid as oid, enumlabel as label, enumsortorder as "order" from pg_enum`,
    relations: `select relation.oid, namespace.nspname as schema, relation.relname as name, relation.relkind as kind
      from pg_class relation join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname in ('public', 'private', 'graphql_public')
        and relation.relkind in ('r', 'p', 'f', 'v', 'm', 'c')`,
    columns: `select attribute.attrelid as relation, attribute.attname as name, attribute.atttypid as type,
      (attribute.attnotnull or type.typnotnull) as notnull, attribute.atthasdef as hasdefault,
      attribute.attidentity as identity, attribute.attgenerated as generated
      from pg_attribute attribute join pg_type type on type.oid = attribute.atttypid
      join pg_class relation on relation.oid = attribute.attrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname in ('public', 'private', 'graphql_public')
        and attribute.attnum > 0 and not attribute.attisdropped`,
    relationships: `select fk.conrelid as relation, fk.conname as name, referenced.relname as referenced,
      array(select attribute.attname from unnest(fk.conkey) with ordinality item(number, position)
        join pg_attribute attribute on attribute.attrelid = fk.conrelid and attribute.attnum = item.number order by item.position)::text[] as columns,
      array(select attribute.attname from unnest(fk.confkey) with ordinality item(number, position)
        join pg_attribute attribute on attribute.attrelid = fk.confrelid and attribute.attnum = item.number order by item.position)::text[] as referenced_columns,
      exists(select 1 from pg_constraint unique_key where unique_key.conrelid = fk.conrelid
        and unique_key.contype in ('p', 'u') and unique_key.conkey <@ fk.conkey) as one
      from pg_constraint fk join pg_class referenced on referenced.oid = fk.confrelid where fk.contype = 'f'`,
    routines: `select namespace.nspname as schema, routine.proname as name,
      coalesce(routine.proallargtypes, routine.proargtypes::oid[]) as args,
      routine.proargnames as names, routine.proargmodes::text[] as modes,
      routine.pronargdefaults as defaults, routine.prorettype as returns, routine.proretset as set
      from pg_proc routine join pg_namespace namespace on namespace.oid = routine.pronamespace
      where namespace.nspname in ('public', 'graphql_public') and routine.prokind = 'f'
        and routine.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)`,
  };
  const catalog = {};
  for (const [name, query] of Object.entries(queries)) catalog[name] = (await client.query(query)).rows;
  return catalog;
}

export function renderDatabaseTypes(catalog, previous) {
  const types = new Map(catalog.types.map((type) => [Number(type.oid), type]));
  const columns = (relation) => sorted(catalog.columns.filter((column) => Number(column.relation) === Number(relation)));
  const fields = (relation) => object(columns(relation).map((column) => [column.name, `${typeOf(column.type)}${column.notnull ? "" : " | null"}`]));
  const labels = (oid) => catalog.enums.filter((item) => Number(item.oid) === Number(oid)).sort((a, b) => a.order - b.order).map((item) => item.label);
  const primitives = {
    bool: "boolean", int2: "number", int4: "number", int8: "number", float4: "number", float8: "number", numeric: "number", money: "number", oid: "number",
    text: "string", varchar: "string", bpchar: "string", char: "string", name: "string", uuid: "string", bytea: "string", date: "string", time: "string", timetz: "string",
    timestamp: "string", timestamptz: "string", interval: "string", inet: "string", cidr: "string", macaddr: "string", macaddr8: "string", xml: "string", tsvector: "string", tsquery: "string",
    json: "Json", jsonb: "Json", void: "undefined",
  };
  const visiting = new Set();
  function typeOf(oid) {
    const type = types.get(Number(oid));
    assert.ok(type && !visiting.has(Number(oid)), `Unsupported PostgreSQL type ${oid}; no file was generated.`);
    visiting.add(Number(oid));
    try {
      if (Number(type.element)) return `(${typeOf(type.element)})[]`;
      if (type.kind === "d") return typeOf(type.base);
      if (type.kind === "e") {
        const values = labels(oid);
        assert.ok(values.length > 0, `Enum ${type.name} has no values.`);
        return values.map((value) => JSON.stringify(value)).join(" | ");
      }
      if (Number(type.relation)) return fields(type.relation);
      const primitive = type.schema === "pg_catalog" ? primitives[type.name] : null;
      assert.ok(primitive, `Unsupported PostgreSQL type ${type.schema}.${type.name}; no file was generated.`);
      return primitive;
    } finally { visiting.delete(Number(oid)); }
  }
  function routineShape(routine) {
    const args = (routine.args ?? []).map((type, index) => ({ type, name: routine.names?.[index], mode: routine.modes?.[index] ?? "i" }));
    const input = args.filter((arg) => ["i", "b", "v"].includes(arg.mode));
    const output = args.filter((arg) => ["o", "b", "t"].includes(arg.mode));
    for (const arg of input) typeOf(arg.type);
    const requiredCount = input.length - routine.defaults;
    const unnamedRequired = input.some((arg, index) => !arg.name && index < requiredCount);
    const rawType = input.length === 1 && !input[0].name ? types.get(Number(input[0].type)) : null;
    const rawJson = rawType?.schema === "pg_catalog" && ["json", "jsonb"].includes(rawType.name);
    // The RPC client sends JSON objects; positional SQL-only signatures remain visible but uncallable.
    // PostgreSQL parameters accept NULL; defaults independently control omission.
    const parameters = rawJson ? "{ [key: string]: Json | undefined }" : unnamedRequired ? "never" : input.some((arg) => arg.name)
      ? `{ ${input.flatMap((arg, index) => arg.name ? [`${key(arg.name)}${index >= requiredCount ? "?" : ""}: ${typeOf(arg.type)} | null`] : []).join("; ")} }`
      : "Record<PropertyKey, never>";
    const structured = output.length > 1 || output.some((arg) => arg.mode === "t");
    if (structured) for (const arg of output) assert.ok(arg.name, `Unnamed output in ${routine.schema}.${routine.name} is unsupported.`);
    const returns = structured ? object(sorted(output).map((arg) => [arg.name, typeOf(arg.type)])) : typeOf(routine.returns);
    return object([["Args", parameters], ["Returns", routine.set ? `(${returns})[]` : returns]]);
  }
  const schemaNames = [...new Set(["public", ...catalog.relations.map((row) => row.schema), ...catalog.routines.map((row) => row.schema), ...catalog.types.filter((row) => row.kind === "e").map((row) => row.schema)])].filter((name) => exposed.has(name)).sort();
  const constants = {};
  const schemas = schemaNames.map((schema) => {
    const relations = sorted(catalog.relations.filter((row) => row.schema === schema));
    const tables = relations.filter((row) => ["r", "p", "f"].includes(row.kind)).map((relation) => {
      const shape = columns(relation.oid);
      const write = (update) => `{ ${shape.map((column) => {
        const generated = column.generated || column.identity === "a";
        const optional = update || generated || column.identity === "d" || column.hasdefault || !column.notnull;
        const type = generated ? "never" : `${typeOf(column.type)}${column.notnull ? "" : " | null"}`;
        return `${key(column.name)}${optional ? "?" : ""}: ${type}`;
      }).join("; ")} }`;
      const relationships = sorted(catalog.relationships.filter((row) => Number(row.relation) === Number(relation.oid))).map((row) => JSON.stringify({ foreignKeyName: row.name, columns: row.columns, isOneToOne: row.one, referencedRelation: row.referenced, referencedColumns: row.referenced_columns }));
      return [relation.name, object([["Row", fields(relation.oid)], ["Insert", write(false)], ["Update", write(true)], ["Relationships", `[${relationships.join(", ")}]`]])];
    });
    const views = relations.filter((row) => ["v", "m"].includes(row.kind)).map((row) => [row.name, object([["Row", fields(row.oid)], ["Relationships", "[]"]])]);
    const grouped = new Map();
    for (const routine of catalog.routines.filter((row) => row.schema === schema)) {
      if (!grouped.has(routine.name)) grouped.set(routine.name, []);
      grouped.get(routine.name).push(routineShape(routine));
    }
    const routines = [...grouped].sort(([a], [b]) => a.localeCompare(b, "en")).map(([name, shapes]) => [name, [...new Set(shapes)].sort().join(" | ")]);
    const enums = sorted(catalog.types.filter((row) => row.schema === schema && row.kind === "e"));
    constants[schema] = { Enums: Object.fromEntries(enums.map((row) => [row.name, labels(row.oid)])) };
    const composites = relations.filter((row) => row.kind === "c").map((row) => [row.name, fields(row.oid)]);
    return [schema, object([["Tables", object(tables)], ["Views", object(views)], ["Functions", object(routines)], ["Enums", object(enums.map((row) => [row.name, typeOf(row.oid)]))], ["CompositeTypes", object(composites)]])];
  });
  // Reuse only the schema-independent public helper aliases, never old table/RPC data.
  const helpers = previous.slice(previous.indexOf("type DatabaseWithoutInternals"), previous.indexOf("export const Constants")).trim();
  assert.ok(helpers.startsWith("type DatabaseWithoutInternals") && helpers.includes("export type CompositeTypes"), "Existing database type helpers are missing; no file was generated.");
  const source = `// Generated from guarded local PostgreSQL catalogs. Do not edit schema types manually.\nexport type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];\n\nexport type Database = ${object(schemas)};\n\n${helpers}\n\nexport const Constants = ${JSON.stringify(constants, null, 2)} as const;\n\nexport type TableRow<TableName extends keyof DefaultSchema["Tables"]> = Tables<TableName>;\n`;
  const parsed = ts.createSourceFile("database.types.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  assert.equal(parsed.parseDiagnostics.length, 0, "Generated database types have invalid syntax; no file was generated.");
  return ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(parsed);
}
