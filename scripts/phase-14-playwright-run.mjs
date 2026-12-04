import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createSecureContext } from "node:tls";
import { neonE2eTarget, verifyNeonE2eTarget, neonE2eEnvironment } from "./lib/neon-e2e-target.mjs";
import { runCommand } from "./lib/run-command.mjs";

const target = neonE2eTarget();
const env = neonE2eEnvironment(process.env, target, randomBytes(32).toString("hex"), randomUUID());
try {
  assert.ok(env.TINDIO_E2E_TLS_KEY && env.TINDIO_E2E_TLS_CERT);
  const [key, cert] = await Promise.all([readFile(env.TINDIO_E2E_TLS_KEY), readFile(env.TINDIO_E2E_TLS_CERT)]);
  createSecureContext({ key, cert });
} catch {
  throw new Error("BLOCKED: TINDIO_E2E_TLS_KEY and TINDIO_E2E_TLS_CERT must identify readable, matching local test TLS files.");
}
await verifyNeonE2eTarget(target);
await mkdir("test-results/phase-14", { recursive: true });
await writeFile("test-results/phase-14/browser-evidence.json", "[]\n", "utf8");
console.log("Phase 14 target: local HTTPS production build with an isolated Neon child branch.");
function run(command, args) {
  const result = runCommand(command, args, { cwd: process.cwd(), env, capture: false });
  assert.ok(!result.error && result.status === 0, `Phase 14 command failed: ${command} ${args.join(" ")}`);
}
run("pnpm", ["build"]);
run("pnpm", ["exec", "playwright", "test", "--config", "playwright.config.ts", "tests/e2e/phase-14/phase-14-browser.spec.ts"]);
run("node", ["scripts/phase-14-browser-evidence.mjs"]);
console.log("PHASE 14 PLAYWRIGHT BROWSER CERTIFICATION: PASS");
