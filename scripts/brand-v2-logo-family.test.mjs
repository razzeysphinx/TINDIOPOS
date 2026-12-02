import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
const read = (path) => readFile(new URL("../public/brand/" + path, import.meta.url), "utf8");
test("Phase 06 lockups retain the master geometry and contain only vector artwork", async () => {
  for (const variant of ["dark", "light", "mono-ink", "mono-white"]) {
    const master = await read("tindio-stacked-" + variant + ".svg");
    const paths = [...master.matchAll(/ d="([^"]+)"/g)].map(match => match[1]);
    assert.equal(paths.length, 3);
    for (const type of ["tagline", "pos-horizontal", "pos-stacked", "powered-by"]) {
      const svg = await read("tindio-" + type + "-" + variant + ".svg");
      for (const path of paths) assert.ok(svg.includes(path));
      assert.doesNotMatch(svg, /<(?:text|image|filter|linearGradient|radialGradient)\b/);
    }
  }
  const receipt = await read("tindio-receipt.svg");
  assert.ok(receipt.includes("#000000"));
  assert.doesNotMatch(receipt, /#(?:00D37E|FFFFFF|022620)/i);
});
