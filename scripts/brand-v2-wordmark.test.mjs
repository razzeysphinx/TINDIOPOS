import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Signature X wordmark uses fixed outlines consistently across variants", async () => {
  const source = await read("src/components/brand/tindio-mark.tsx");
  for (const variant of ["dark", "light", "mono-ink", "mono-white"]) {
    const wordmark = await read("public/brand/tindio-wordmark-" + variant + ".svg");
    const word = wordmark.match(/fill-rule="evenodd" d="([^"]+)"/)?.[1];
    assert.ok(word);
    assert.ok(source.includes(word));
    for (const kind of ["wordmark", "horizontal", "stacked"]) {
      const artwork = await read("public/brand/tindio-" + kind + "-" + variant + ".svg");
      assert.ok(artwork.includes(word));
      assert.doesNotMatch(artwork, /<(?:text|filter|image|linearGradient|radialGradient)\b/);
    }
  }
  assert.match(source, /className="sr-only">TINDIO<\/span>/);
});
