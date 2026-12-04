import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertLocalSchemaEvolution } from "./lib/local-schema-contract.mjs";

const schema = (version, migrations) => `export const TINDIO_LOCAL_SCHEMA_VERSION = ${version};\nconst migrations = [${migrations.map(value => `{version:${value}}`).join(",")}];`;

test("forward migrations preserve a historical minimum without freezing the entire schema", () => {
  assertLocalSchemaEvolution(schema(3, [1, 2, 3]), 2);
  assertLocalSchemaEvolution(readFileSync(new URL("../apps/mobile/src/db/schema.ts", import.meta.url), "utf8"), 17);
});

test("missing, repeated, reordered, truncated and downgraded migrations remain rejected", () => {
  for (const source of [schema(3, [1, 3]), schema(3, [1, 2, 2, 3]), schema(3, [1, 3, 2]), schema(3, [1, 2]), schema(1, [1]), ""]) {
    assert.throws(() => assertLocalSchemaEvolution(source, 2));
  }
});
