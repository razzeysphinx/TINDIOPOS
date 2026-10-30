import assert from "node:assert/strict";
import { test } from "node:test";

import { POST as bootstrap } from "../dist/api/pos/v2/station/bootstrap.js";
import { POST as operators } from "../dist/api/pos/v2/station/operators.js";
import { POST as employeeUnlock } from "../dist/api/pos/v2/station/unlock/employee.js";
import { POST as sharedUnlock } from "../dist/api/pos/v2/station/unlock/shared.js";

test("station routes fail closed when the dedicated role is unprovisioned", async () => {
  const previous = process.env.NEON_STATION_DATABASE_URL;
  delete process.env.NEON_STATION_DATABASE_URL;
  try {
    for (const route of [bootstrap, operators, employeeUnlock, sharedUnlock]) {
      const response = await route(new Request("https://backend.test/api/pos/v2/station/bootstrap", { method: "POST" }));
      const result = await response.json();
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.equal(response.headers.get("x-tindio-request-id"), result.requestId);
      assert.equal(result.reason, "SERVICE_UNAVAILABLE");
    }
  } finally {
    if (previous === undefined) delete process.env.NEON_STATION_DATABASE_URL;
    else process.env.NEON_STATION_DATABASE_URL = previous;
  }
});
