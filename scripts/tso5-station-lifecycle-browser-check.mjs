import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = process.env.TINDIO_TSO5_CHECK_ORIGIN ?? "http://localhost:3105";
const organizationId = "00000000-0000-4000-8000-000000000001";
const deviceId = "00000000-0000-4000-8000-000000000002";
const storeId = "00000000-0000-4000-8000-000000000003";
const registerId = "00000000-0000-4000-8000-000000000004";
const employeeId = "00000000-0000-4000-8000-000000000005";
const policyId = "00000000-0000-4000-8000-000000000006";
const sessionId = "00000000-0000-4000-8000-000000000007";
const productId = "00000000-0000-4000-8000-000000000008";
const paymentId = "00000000-0000-4000-8000-000000000009";
const oversized = await fetch(`${origin}/api/pos/v2/station/bootstrap`, {
  method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
  body: new ReadableStream({ start(controller) {
    controller.enqueue(new TextEncoder().encode(JSON.stringify({ padding: "x".repeat(20_000) })));
    controller.close();
  } }), duplex: "half",
});
assert.equal(oversized.status, 413);
const foreignOrigin = await fetch(`${origin}/api/pos/v2/station/bootstrap`, {
  method: "POST", headers: { Origin: "https://foreign.example", "Content-Type": "application/json" },
  body: "{}",
});
assert.equal(foreignOrigin.status, 403);
const browser = await chromium.launch({
  headless: process.env.TSO5_HEADFUL !== "true",
  ...(process.env.TSO5_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.TSO5_CHROMIUM_EXECUTABLE } : {}),
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let refreshes = 0;
  let locks = 0;
  await page.route("**/api/pos/v2/station/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const success = { ok: true, grant: `synthetic-grant-${refreshes}`,
      sessionId, expiresAt: new Date(Date.now() + 300_000).toISOString(),
      policyVersion: 1, operator: { kind: "INDIVIDUAL_OPERATOR", employeeId,
        displayName: "Test Operator" } };
    let data;
    if (path.endsWith("/bootstrap")) data = { ok: true, protocolVersion: 1,
      organizationId, storeId, registerId, deviceId, deviceName: "Test register",
      policy: { id: policyId, version: 1, mode: "INDIVIDUAL_OPERATOR_PIN",
        pinMinLength: 6, autoLockSeconds: 60, lockOnBackground: false,
        lockAfterCheckout: false, offlineUnlockEnabled: false }, currentOperator: null };
    else if (path.endsWith("/operators")) data = { ok: true, operators: [
      { employeeId, displayName: "Test Operator", employeeNumber: "100",
        pinReady: true }] };
    else if (path.endsWith("/unlock/employee")) data = success;
    else if (path.endsWith("/catalog/cash")) data = { ok: true,
      organizationId, storeId, registerId, operatorSessionId: sessionId,
      currencyCode: "PHP", items: [{ productId, variantId: null,
        name: "Test Bread", sku: null, unit: "each", priceMinor: 125 }],
      cashPaymentMethods: [{ id: paymentId, name: "Cash" }] };
    else if (path.endsWith("/shifts/status")) data = { ok: true,
      organizationId, deviceId, storeId, registerId, operatorSessionId: sessionId,
      shift: { id: "00000000-0000-4000-8000-000000000030",
        custodianEmployeeId: employeeId, openingCashMinor: 0,
        openedAt: new Date().toISOString() } };
    else if (path.endsWith("/operator/refresh")) {
      refreshes += 1;
      data = refreshes === 1 ? { ...success, grant: "synthetic-refreshed-grant" }
        : { ok: false, reason: "GRANT_REVOKED", requestId: "synthetic" };
    } else if (path.endsWith("/operator/lock")) { locks += 1; data = { ok: true }; }
    else data = { ok: false, reason: "INVALID_REQUEST" };
    await route.fulfill({ status: data.ok ? 200 : 403, contentType: "application/json",
      body: JSON.stringify(data) });
  });
  await page.goto(`${origin}/pos/station`);
  await page.getByText("This browser has no enrolled station.", { exact: false }).waitFor();
  await page.evaluate(async ({ organizationId, deviceId }) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("tindio-offline", 5);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const transaction = database.transaction("device-identities", "readwrite");
      transaction.objectStore("device-identities").put({ organizationId, deviceId,
        secret: "synthetic-browser-test", appVersion: "1.0.0",
        createdAt: new Date().toISOString() });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, { organizationId, deviceId });
  await page.reload();
  await page.getByRole("button", { name: "Verify station" }).click();
  await page.getByLabel("Operator PIN").fill("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText("Active operator: Test Operator").waitFor();
  await page.getByText("Test Bread").waitFor();
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/operator/refresh")),
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))),
  ]);
  await page.getByText("Active operator: Test Operator").waitFor();
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/operator/refresh")),
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))),
  ]);
  await page.getByText("This operator session was revoked.", { exact: false }).waitFor();
  assert.equal(await page.getByText("Active operator: Test Operator").count(), 0);
  assert.equal(refreshes, 2);
  assert.equal(locks, 1);
  console.log(JSON.stringify({ refreshedOnce: true, revocationLockedLocally: true,
    width: 390, overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) }));
} finally { await browser.close(); }
