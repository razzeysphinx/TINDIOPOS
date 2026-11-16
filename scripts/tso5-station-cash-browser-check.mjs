import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = process.env.TINDIO_TSO5_CHECK_ORIGIN ?? "http://localhost:3105";
const organizationId = "00000000-0000-4000-8000-000000000001";
const deviceId = "00000000-0000-4000-8000-000000000002";
const storeId = "00000000-0000-4000-8000-000000000003";
const registerId = "00000000-0000-4000-8000-000000000004";
const employeeId = "00000000-0000-4000-8000-000000000005";
const policyId = "00000000-0000-4000-8000-000000000006";
const firstSessionId = "00000000-0000-4000-8000-000000000007";
const secondSessionId = "00000000-0000-4000-8000-000000000017";
const thirdSessionId = "00000000-0000-4000-8000-000000000027";
const fourthSessionId = "00000000-0000-4000-8000-000000000037";
const productId = "00000000-0000-4000-8000-000000000008";
const paymentId = "00000000-0000-4000-8000-000000000009";
const saleId = "00000000-0000-4000-8000-000000000010";
const receiptId = "00000000-0000-4000-8000-000000000011";

for (const path of ["checkout/cash", "checkout/cash/outcome"]) {
  const response = await fetch(`${origin}/api/pos/v2/station/${path}`, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(response.status, 503);
}

const browser = await chromium.launch({ headless: true,
  ...(process.env.TSO5_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.TSO5_CHROMIUM_EXECUTABLE } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let unlocks = 0;
  let checkoutKey = null;
  let checkoutCalls = 0;
  let outcomeCalls = 0;
  await page.route("**/api/pos/v2/station/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON();
    const currentSessionId = unlocks > 3 ? fourthSessionId
      : unlocks > 2 ? thirdSessionId
      : unlocks > 1 ? secondSessionId : firstSessionId;
    let data;
    let status = 200;
    if (path.endsWith("/bootstrap")) data = { ok: true, protocolVersion: 1,
      organizationId, storeId, registerId, deviceId, deviceName: "Test register",
      policy: { id: policyId, version: 1, mode: "INDIVIDUAL_OPERATOR_PIN",
        pinMinLength: 6, autoLockSeconds: 300, lockOnBackground: false,
        lockAfterCheckout: unlocks > 0, offlineUnlockEnabled: false }, currentOperator: null };
    else if (path.endsWith("/operators")) data = { ok: true, operators: [
      { employeeId, displayName: "Test Operator", employeeNumber: "100", pinReady: true }] };
    else if (path.endsWith("/unlock/employee")) {
      unlocks += 1;
      data = { ok: true, grant: `synthetic-grant-${unlocks}`,
        sessionId: unlocks > 3 ? fourthSessionId
          : unlocks > 2 ? thirdSessionId
          : unlocks > 1 ? secondSessionId : firstSessionId,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        policyVersion: 1, operator: { kind: "INDIVIDUAL_OPERATOR",
          employeeId, displayName: "Test Operator" } };
    } else if (path.endsWith("/catalog/cash")) data = { ok: true,
      organizationId, storeId, registerId, operatorSessionId: currentSessionId,
      currencyCode: "PHP", items: [{ productId, variantId: null,
        name: "Test Bread", sku: null, unit: "each", priceMinor: 125 }],
      cashPaymentMethods: [{ id: paymentId, name: "Cash" }] };
    else if (path.endsWith("/shifts/status")) data = { ok: true,
      organizationId, deviceId, storeId, registerId,
      operatorSessionId: currentSessionId,
      shift: { id: "00000000-0000-4000-8000-000000000030",
        custodianEmployeeId: employeeId, openingCashMinor: 0,
        openedAt: new Date().toISOString() } };
    else if (path.endsWith("/checkout/cash/outcome")) {
      outcomeCalls += 1;
      assert.equal(body.idempotencyKey, checkoutKey);
      data = outcomeCalls === 2 ? { ok: true, status: "CANCELLED",
        organizationId, storeId, registerId, deviceId,
        currentOperatorSessionId: currentSessionId,
        originalOperatorSessionId: thirdSessionId,
        idempotencyKey: checkoutKey } :
        { ok: true, status: "COMPLETED", organizationId, storeId,
        registerId, deviceId, currentOperatorSessionId: currentSessionId,
        originalOperatorSessionId: firstSessionId,
        operatorKind: "INDIVIDUAL_OPERATOR", employeeId,
        idempotencyKey: checkoutKey, saleId, receiptId, receiptNumber: 42,
        totalMinor: 125, paymentMethodId: paymentId,
        tenderedMinor: 200, changeMinor: 75 };
    } else if (path.endsWith("/checkout/cash")) {
      checkoutCalls += 1;
      checkoutKey = body.checkout.idempotencyKey;
      assert.equal(body.checkout.items[0].productId, productId);
      assert.equal(body.checkout.cash.tenderedMinor, 200);
      if (checkoutCalls === 1 || checkoutCalls === 3) {
        data = { ok: false, reason: "SERVICE_UNAVAILABLE", retryable: true };
        status = 503;
      } else data = { ok: true, saleId, receiptId, receiptNumber: 43,
        totalMinor: 125, changeMinor: 75, wasReplayed: false,
        operator: { kind: "INDIVIDUAL_OPERATOR", employeeId,
          sessionId: secondSessionId } };
    } else if (path.endsWith("/operator/lock")) data = { ok: true };
    else data = { ok: false, reason: "INVALID_REQUEST" };
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
  });

  await page.goto(`${origin}/pos/station`);
  await page.getByText("This browser has no enrolled station.", { exact: false }).waitFor();
  await page.evaluate(async ({ organizationId, deviceId }) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("tindio-offline", 4);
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
  await page.getByRole("button", { name: "Add", exact: true }).waitFor();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Cash received").fill("2.00");
  await page.getByRole("button", { name: "Complete cash sale" }).click();
  await page.getByText("Checkout was sent, but its result is unconfirmed.", { exact: false }).waitFor();
  assert.equal(checkoutCalls, 1);
  const storedBeforeReload = await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("tindio-station-sales", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise((resolve, reject) => {
      const transaction = database.transaction("pending-cash-sales", "readonly");
      const request = transaction.objectStore("pending-cash-sales").getAll();
      request.onsuccess = () => resolve(request.result[0]);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return value;
  });
  assert.equal(storedBeforeReload.state, "PENDING");
  assert.equal(storedBeforeReload.checkout.idempotencyKey, checkoutKey);

  await page.reload();
  await page.getByRole("button", { name: "Verify station" }).click();
  await page.getByLabel("Operator PIN").fill("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText("Receipt #42").waitFor();
  assert.equal(outcomeCalls, 1);
  assert.equal(checkoutCalls, 1);
  await page.getByRole("button", { name: "Acknowledge completed sale" }).click();
  await page.getByText("Sale acknowledged. Ready for another sale.").waitFor();
  assert.equal(await page.getByText("Pending sale", { exact: false }).count(), 0);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Cash received").fill("2.00");
  await page.getByRole("button", { name: "Complete cash sale" }).click();
  await page.getByText("Station locked. Enter a PIN", { exact: false }).waitFor();
  assert.equal(checkoutCalls, 2);
  assert.equal(outcomeCalls, 1);
  await page.getByLabel("Operator PIN").fill("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText("Receipt #43").waitFor();
  await page.getByRole("button", { name: "Acknowledge completed sale" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Cash received").fill("2.00");
  await page.getByRole("button", { name: "Complete cash sale" }).click();
  await page.getByText("Checkout was sent, but its result is unconfirmed.",
    { exact: false }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Verify station" }).click();
  await page.getByLabel("Operator PIN").fill("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText("Manager reconciliation confirmed").waitFor();
  await page.getByRole("button", { name: "Acknowledge reconciled key" }).click();
  await page.getByText("Reconciled key acknowledged. Ready for another sale.").waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  console.log(JSON.stringify({ checkoutCalls, outcomeCalls,
    recoveredAfterReload: true, directCheckout: true, checkoutLocked: true,
    cancelledKeyAcknowledged: true }));
} finally { await browser.close(); }
