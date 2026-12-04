import assert from "node:assert/strict";

export function assertLocalSchemaEvolution(source, minimumVersion) {
  const declared = source.match(/export const TINDIO_LOCAL_SCHEMA_VERSION\s*=\s*(\d+)\s*;/);
  assert.ok(declared, "Local schema must declare its version.");
  const version = Number(declared[1]);
  assert.ok(version >= minimumVersion, `Local schema must retain migrations through version ${minimumVersion}.`);
  const migrations = [...source.matchAll(/\bversion:\s*(\d+)/g)].map(match => Number(match[1]));
  assert.deepEqual(migrations, Array.from({ length: version }, (_, index) => index + 1),
    "Local migrations must remain ordered and continuous through the declared version.");
}
