import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

function loadConfig(overrides) {
  const env = { ...process.env };
  for (const key of ["TINDIO_AUTH_PROVIDER", "TINDIO_AUTH_CUTOVER_MODE", "NEXT_PUBLIC_SUPABASE_URL"]) {
    delete env[key];
  }
  Object.assign(env, overrides);
  return spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "--eval",
    "const {default:config}=await import('./neon.ts');console.log(JSON.stringify(config.dataApi));"], {
    cwd: new URL("..", import.meta.url), env, encoding: "utf8", windowsHide: true,
  });
}

test("explicit Neon cutover configuration loads without a Supabase service", () => {
  const result = loadConfig({ TINDIO_AUTH_PROVIDER: "neon", TINDIO_AUTH_CUTOVER_MODE: "enabled" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).authProvider, "neon");
});

test("default and unactivated configurations retain the existing external authority", () => {
  for (const provider of [undefined, "neon"]) {
    const result = loadConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://synthetic.supabase.co",
      ...(provider ? { TINDIO_AUTH_PROVIDER: provider } : {}) });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      authProvider: "external", jwksUrl: "https://synthetic.supabase.co/auth/v1/.well-known/jwks.json",
    });
  }
  assert.notEqual(loadConfig({}).status, 0);
});
