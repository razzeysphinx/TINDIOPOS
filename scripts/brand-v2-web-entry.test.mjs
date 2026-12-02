import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
test("entry and restriction surfaces retain TINDIO identity", async () => {
  for (const path of ["src/app/page.tsx","src/app/(auth)/login/page.tsx","src/app/(auth)/signup/page.tsx","src/app/onboarding/page.tsx","src/app/join/page.tsx","src/app/auth/error/page.tsx","src/app/workspace/no-access/page.tsx","src/app/maintenance/page.tsx","src/app/offline/page.tsx","src/app/organization-paused/page.tsx","src/components/public/public-information-page.tsx"]) {
    assert.match(await read(path), /<TindioMark\b/, path);
  }
  assert.doesNotMatch(await read("src/app/page.tsx"), /Ready for operations|aria-label="Ready"/);
});
test("entry forms preserve pending state and provide larger controls", async () => {
  for (const path of ["src/features/auth/auth-form.tsx","src/features/onboarding/onboarding-form.tsx"]) {
    const source = await read(path);
    assert.match(source, /className="h-12"/);
    assert.match(source, /aria-busy=\{isPending\} disabled=\{isPending\}/);
    assert.match(source, /motion-safe:animate-spin/);
  }
  const auth = await read("src/features/auth/auth-form.tsx");
  assert.match(auth, /grid w-12 place-items-center/);
  assert.match(auth, /action=\{formAction\}/);
  assert.match(await read("src/features/onboarding/onboarding-form.tsx"), /createBusinessAction\(values\)/);
});
test("shared control tokens preserve motion and distinguish input boundaries", async () => {
  const css = await read("src/app/globals.css");
  assert.match(css, /--input: #83958C;/);
  assert.match(css, /--input: #71859A;/);
  for (const p of ["button","input","badge","dialog"]) assert.match(await read("src/components/ui/" + p + ".tsx"), /motion-reduce:transition-none/);
});
