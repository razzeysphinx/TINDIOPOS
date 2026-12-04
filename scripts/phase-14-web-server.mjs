import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:https";
import next from "next";
import { phase14Origin } from "./lib/neon-e2e-target.mjs";

// Test-only TLS listener for the production build. No CA installation or global TLS override.
assert.equal(process.env.TINDIO_E2E_APP_ORIGIN, phase14Origin, "Launch the Phase 14 server through its isolated runner.");
const keyPath = process.env.TINDIO_E2E_TLS_KEY;
const certPath = process.env.TINDIO_E2E_TLS_CERT;
assert.ok(keyPath && certPath, "BLOCKED: provide local E2E TLS key and certificate paths.");
const app = next({ dev: false, hostname: "127.0.0.1", port: 3100 });
const handler = app.getRequestHandler();
const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
await app.prepare();
const server = createServer({ key, cert }, (request, response) => handler(request, response));
server.listen(3100, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => {
  server.close(() => { void app.close(); });
  server.closeAllConnections();
});
