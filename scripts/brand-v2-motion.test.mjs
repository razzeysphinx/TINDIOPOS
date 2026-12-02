import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("web reveal is opt-in and respects motion and print preferences", async () => {
  const [css, mark, form] = await Promise.all(["src/app/globals.css", "src/components/brand/tindio-mark.tsx", "src/features/auth/auth-form.tsx"].map(read));
  assert.match(mark, /reveal = false/);
  assert.match(mark, /data-tindio-reveal/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)/);
  assert.match(css, /animation: tindio-signature-reveal var\(--tindio-motion-deliberate\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation: none/);
  assert.match(css, /@media print\s*\{\s*\[data-tindio-reveal\]/);
  assert.match(form, /motion-safe:animate-spin/);
  for (const path of ["layout.tsx", "login/page.tsx", "signup/page.tsx"]) {
    assert.match(await read("src/app/(auth)/" + path), /<TindioMark[^>]*\breveal\b/);
  }
});

test("native reveal is decorative and defaults to static until motion preference resolves", async () => {
  const [reveal, provider, screen, progress] = await Promise.all(["apps/mobile/src/ui/tindio-brand-reveal.tsx", "apps/mobile/src/ui/tindio-accessibility.tsx", "apps/mobile/app/sign-in.tsx", "apps/mobile/src/ui/tindio-progress-indicator.tsx"].map(read));
  assert.match(provider, /reduceMotionEnabled: true/);
  assert.match(provider, /setReduceMotionEnabled\] = useState\(true\)/);
  assert.match(reveal, /new Animated\.Value\(1\)/);
  assert.match(reveal, /reduceMotionEnabled \|\| played\.current/);
  assert.match(reveal, /duration: tindioTheme\.motion\.duration\.deliberate/);
  assert.match(reveal, /isInteraction: false/);
  assert.match(reveal, /animation\.stop\(\)/);
  assert.match(reveal, /accessible=\{false\}/);
  assert.match(screen, /<TindioBrandReveal\s*\/>/);
  assert.match(progress, /reduceMotionEnabled[\s\S]*<Text style=\{styles\.label\}>\{label\}<\/Text>/);
  assert.doesNotMatch(reveal, /setTimeout|setInterval|router|SplashScreen|signIn\(/);
});
