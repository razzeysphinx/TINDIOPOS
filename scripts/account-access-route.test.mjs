import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../src/app/api/account/access/route.ts";

test("account API forwards bearer authority to the backend and fails closed", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalEnabled = process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED;
  const originalBackend = process.env.TINDIO_STATION_BACKEND_URL;
  t.after(() => {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries({
      TINDIO_ACCOUNT_ONBOARDING_ENABLED: originalEnabled,
      TINDIO_STATION_BACKEND_URL: originalBackend,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const request = () => new Request("https://web.example/api/account/access", {
    method: "POST", headers: { authorization: "Bearer a.b.c", "content-type": "application/json" },
    body: JSON.stringify({ action: "review" }),
  });
  process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED = "true";
  process.env.TINDIO_STATION_BACKEND_URL = "https://backend.example";
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(url.toString(), "https://backend.example/api/account/access");
    assert.equal(options.headers.Authorization, "Bearer a.b.c");
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    assert.deepEqual(JSON.parse(options.body), { action: "review" });
    return Response.json({ ok: false, reason: "AUTH_INVALID" }, { status: 401 });
  };
  assert.equal((await POST(request())).status, 401);
  assert.equal(calls, 1);
  assert.equal((await POST(new Request("https://web.example/api/account/access", {
    method: "POST", body: "{}",
  }))).status, 401);
  assert.equal((await POST(new Request("https://web.example/api/account/access", {
    method: "POST", headers: { authorization: "Bearer a.b.c" },
    body: "x".repeat(16_385),
  }))).status, 413);
  assert.equal(calls, 1);
  for (const target of ["https://web.example", "http://remote.example", "https://user:pass@backend.example"]) {
    process.env.TINDIO_STATION_BACKEND_URL = target;
    assert.equal((await POST(request())).status, 503);
  }
  process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED = "false";
  assert.equal((await POST(request())).status, 503);
  assert.equal(calls, 1);
});
