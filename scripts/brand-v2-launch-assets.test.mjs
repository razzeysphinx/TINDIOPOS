import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url));
const mobile = "apps/mobile/assets/branding/";
const web = "public/brand/";

function inspectIndexedPng(png) {
  assert.deepEqual([...png.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  assert.equal(png[24], 2, "Expected current v2 indexed export depth");
  assert.equal(png[25], 3, "Expected current v2 indexed export format");
  assert.equal(png[28], 0, "Noninterlaced export");
  const chunks = [];
  let palette, alpha;
  for (let i = 8; i < png.length;) {
    const size = png.readUInt32BE(i);
    const name = png.toString("ascii", i + 4, i + 8);
    const data = png.subarray(i + 8, i + 8 + size);
    if (name === "IDAT") chunks.push(data);
    if (name === "PLTE") palette = [...data];
    if (name === "tRNS") alpha = [...data];
    i += 12 + size;
  }
  assert.deepEqual(palette, [2,38,32,0,211,126,255,255,255]);
  const pixels = inflateSync(Buffer.concat(chunks));
  const stride = Math.ceil(width / 4) + 1;
  assert.equal(pixels.length, height * stride);
  let maxRadius = 0;
  const counts = [0,0,0];
  for (let y = 0; y < height; y++) {
    assert.equal(pixels[y * stride], 0, "Expected current v2 unfiltered rows");
    for (let x = 0; x < width; x++) {
      const index = (pixels[y * stride + 1 + (x >> 2)] >> (6 - 2 * (x % 4))) & 3;
      assert.ok(index < 3);
      counts[index]++;
      if (index) maxRadius = Math.max(maxRadius, Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2) / width);
    }
  }
  assert.ok(counts.every((n) => n > 0), "All three palette indices must occur");
  return { width, height, alpha, maxRadius };
}

test("Signature X native and PWA assets decode and respect safe zones", async () => {
  const specs = [
    [mobile + "tindio-icon-v2-1024.png", 1024, false],
    [mobile + "tindio-adaptive-v2-1024.png", 1024, true, 33 / 108],
    [mobile + "tindio-splash-v2-1024.png", 1024, true],
    [web + "tindio-icon-192.png", 192, false],
    [web + "tindio-icon-512.png", 512, false],
    [web + "tindio-maskable-512.png", 512, false, 0.4],
  ];
  for (const [path, size, transparent, limit] of specs) {
    const info = inspectIndexedPng(await read(path));
    assert.equal(info.width, size, path);
    assert.equal(info.height, size, path);
    assert.deepEqual(info.alpha, transparent ? [0,255,255] : undefined, path);
    if (limit) assert.ok(info.maxRadius <= limit, path + " exceeds circular safe zone");
  }
  const ico = await read("src/app/favicon.ico");
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 1);
  const offset = ico.readUInt32LE(18), size = ico.readUInt32LE(14);
  assert.equal(offset + size, ico.length);
  const info = inspectIndexedPng(ico.subarray(offset, offset + size));
  assert.equal(info.width, 32);
  assert.equal(info.height, 32);
  assert.equal(info.alpha, undefined);
});

test("Native launch config and release inventory reference the v2 artwork", async () => {
  const { expo } = JSON.parse(await read("apps/mobile/app.json"));
  const release = JSON.parse(await read("apps/mobile/production-release.json"));
  const splash = expo.plugins.find((p) => Array.isArray(p) && p[0] === "expo-splash-screen")[1];
  assert.equal(expo.icon, "./" + release.branding.appIcon);
  assert.equal(expo.ios.icon, expo.icon);
  assert.equal(expo.web.favicon, expo.icon);
  assert.equal(expo.android.adaptiveIcon.foregroundImage, "./" + release.branding.adaptiveForeground);
  assert.equal(expo.android.adaptiveIcon.backgroundColor, "#022620");
  assert.equal(splash.image, "./" + release.branding.splash);
  assert.equal(splash.backgroundColor, "#022620");
  assert.deepEqual(splash.dark, {backgroundColor: splash.backgroundColor, image: splash.image});
  const manifest = (await read("src/app/manifest.ts")).toString("utf8");
  for (const filename of ["tindio-icon-192.png", "tindio-icon-512.png", "tindio-maskable-512.png"]) {
    assert.ok(manifest.includes("/brand/" + filename));
  }
  assert.match(manifest, /purpose: "maskable"/);
  assert.match(manifest, /theme_color: "#022620"/);
  assert.equal(release.status, "BLOCKED");
  assert.equal(release.branding.status, "CANDIDATE_REVIEW_REQUIRED");
});
