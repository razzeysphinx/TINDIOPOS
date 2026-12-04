import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";

const origin = process.env.TINDIO_TSO5_CHECK_ORIGIN ?? "http://localhost:3105";
const organizationId = "00000000-0000-4000-8000-000000000001";
const deviceId = "00000000-0000-4000-8000-000000000002";
const storeId = "00000000-0000-4000-8000-000000000003";
const registerId = "00000000-0000-4000-8000-000000000004";
const employeeId = "00000000-0000-4000-8000-000000000005";
const secondEmployeeId = "00000000-0000-4000-8000-000000000045";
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

const browser = await chromium.launch({ headless: process.env.TSO5_HEADFUL !== "true",
  ...(process.env.TSO5_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.TSO5_CHROMIUM_EXECUTABLE } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const securityErrors = [];
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (/content security policy|refused to (load|execute|apply)/i.test(message.text())) {
      securityErrors.push(message.text());
    }
  });
  let unlocks = 0;
  let checkoutKey = null;
  let checkoutCalls = 0;
  let outcomeCalls = 0;
  let receiptCalls = 0;
  let receiptMode = "WRONG_SALE";
  let releaseReceipt;
  let catalogCurrency = "PHP";
  let revoked = false;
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
      { employeeId, displayName: "Test Operator", employeeNumber: "100", pinReady: true },
      { employeeId: secondEmployeeId, displayName: "Second Operator",
        employeeNumber: "101", pinReady: true }] };
    else if (path.endsWith("/unlock/employee")) {
      unlocks += 1;
      data = { ok: true, grant: `synthetic-grant-${unlocks}`,
        sessionId: unlocks > 3 ? fourthSessionId
          : unlocks > 2 ? thirdSessionId
          : unlocks > 1 ? secondSessionId : firstSessionId,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        policyVersion: 1, operator: { kind: "INDIVIDUAL_OPERATOR",
          employeeId: body.employeeId,
          displayName: body.employeeId === secondEmployeeId ? "Second Operator" : "Test Operator" } };
    } else if (path.endsWith("/catalog/cash")) data = { ok: true,
      organizationId, storeId, registerId, operatorSessionId: currentSessionId,
      currencyCode: catalogCurrency, items: [{ productId, variantId: null,
        name: "Test Bread", sku: null, unit: "each", priceMinor: 125 }],
      cashPaymentMethods: [{ id: paymentId, name: "Cash" }] };
    else if (path.endsWith("/shifts/status")) data = { ok: true,
      organizationId, deviceId, storeId, registerId,
      operatorSessionId: currentSessionId,
      shift: { id: "00000000-0000-4000-8000-000000000030",
        custodianEmployeeId: employeeId, openingCashMinor: 0,
        openedAt: new Date().toISOString() } };
    else if (path.endsWith("/receipts/detail")) {
      receiptCalls += 1;
      assert.equal(body.receiptId, receiptId);
      if (receiptMode === "HELD") await new Promise((resolve) => { releaseReceipt = resolve; });
      data = { receipt: { id: receiptId, number: 42 },
        sale: { id: receiptMode === "WRONG_SALE" ? productId : saleId,
          storeId, registerId, currencyCode: receiptMode === "WRONG_CURRENCY" ? "USD" : "PHP",
          cashierName: "Test Operator", totalMinor: 125,
          operator: { kind: "INDIVIDUAL_OPERATOR", integrity: "VERIFIED",
            operatorSessionId: firstSessionId, employeeId, label: "Test Operator" } },
        items: [{ id: productId, name: "Receipt bread", quantity: 1, lineTotalMinor: 125 }],
        payments: [{ id: paymentId, name: "Cash", amountMinor: 125, tenderedMinor: 200, changeMinor: 75 }] };
      if (receiptMode === "UNAVAILABLE") { data = { ok: false, reason: "SERVICE_UNAVAILABLE" }; status = 503; }
    }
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
    } else if (path.endsWith("/operator/refresh")) data = revoked
      ? { ok: false, reason: "GRANT_REVOKED" }
      : { ok: true, grant: body.grant, sessionId: currentSessionId,
        expiresAt: new Date(Date.now() + 300_000).toISOString(), policyVersion: 1,
        operator: { kind: "INDIVIDUAL_OPERATOR", employeeId: secondEmployeeId,
          displayName: "Second Operator" } };
    else if (path.endsWith("/operator/lock")) data = { ok: true };
    else data = { ok: false, reason: "INVALID_REQUEST" };
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
  });

  const stationPage = await page.goto(`${origin}/pos/station`);
  const csp = stationPage.headers()["content-security-policy"];
  assert.match(csp, /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  assert.ok(!csp.split(";").find((directive) => directive.trim().startsWith("script-src"))
    .includes("'unsafe-inline'"));
  assert.equal(stationPage.headers()["referrer-policy"], "no-referrer");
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
  assert.deepEqual(await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("tindio-offline", 5);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction(["device-identities", "device-secret-keys"], "readonly");
    const read = (store, key) => new Promise((resolve, reject) => {
      const request = transaction.objectStore(store).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const [identity, key] = await Promise.all([
      read("device-identities", "00000000-0000-4000-8000-000000000001"),
      read("device-secret-keys", "station-device-secret-v1"),
    ]);
    db.close();
    return { sealed: Boolean(identity.sealedSecret?.ciphertext),
      plaintextAbsent: !Object.hasOwn(identity, "secret"),
      keyNonextractable: key.key.extractable === false };
  }), { sealed: true, plaintextAbsent: true, keyNonextractable: true });
  for (const digit of "123456") {
    await page.getByRole("button", { name: `Enter ${digit}` }).click();
  }
  await page.getByRole("button", { name: "Delete last PIN digit" }).click();
  await page.getByRole("button", { name: "Enter 6" }).click();
  assert.equal(await page.getByLabel("Operator PIN").inputValue(), "123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).waitFor();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Counted cash").fill("0.00");
  await page.getByRole("button", { name: "Close register shift" }).click();
  await page.getByText("Clear or complete the current cart", { exact: false }).waitFor();
  await page.getByLabel("Cash received").fill("2.00");
  await page.getByRole("button", { name: "Complete cash sale" }).click();
  await page.getByText("The payment result is unconfirmed.", { exact: false }).waitFor();
  const reviewLink = await page.getByRole("link", { name: "Open manager review in Back Office" })
    .getAttribute("href");
  assert.equal(new URL(reviewLink, origin).searchParams.get("key"), checkoutKey);
  assert.equal(new URL(reviewLink, origin).searchParams.get("session"), firstSessionId);
  assert.equal(checkoutCalls, 1);
  const storedBeforeReload = await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("tindio-station-sales");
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
  assert.equal(storedBeforeReload.currencyCode, "PHP");
  catalogCurrency = "USD";

  await page.reload();
  await page.getByRole("button", { name: "Verify station" }).click();
  await page.getByLabel("Operator PIN").fill("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText("Receipt #42").waitFor();
  assert.equal(outcomeCalls, 1);
  assert.equal(checkoutCalls, 1);
  await page.getByText("Total PHP 1.25 · Change PHP 0.75", { exact: true }).waitFor();
  const detailButton = page.getByRole("button", { name: "View receipt detail" });
  for (const mode of ["WRONG_SALE", "WRONG_CURRENCY", "UNAVAILABLE"]) {
    receiptMode = mode;
    await Promise.all([page.waitForResponse((response) => response.url().endsWith("/receipts/detail")), detailButton.click()]);
    await expect(detailButton).toBeEnabled();
    await page.getByText("Receipt detail could not be verified.", { exact: false }).waitFor();
    assert.equal(await page.getByText("Receipt bread", { exact: false }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Acknowledge completed sale" }).count(), 1);
  }
  receiptMode = "HELD";
  await Promise.all([page.waitForRequest((request) => request.url().endsWith("/receipts/detail")), detailButton.click()]);
  await expect(detailButton).toBeDisabled();
  await expect(page.getByRole("button", { name: "Acknowledge completed sale" })).toBeDisabled();
  await expect.poll(() => typeof releaseReceipt).toBe("function");
  releaseReceipt();
  await page.getByText("Receipt bread", { exact: false }).waitFor();
  await page.getByText("Cash: PHP 1.25 · Received PHP 2.00 · Change PHP 0.75", { exact: true }).waitFor();
  assert.equal(receiptCalls, 4);
  assert.equal(checkoutCalls, 1);
  const artifactDirectory = process.env.TINDIO_TSO5_ARTIFACT_DIR;
  if (artifactDirectory) await mkdir(artifactDirectory, { recursive: true });
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (artifactDirectory) await page.screenshot({ path: join(artifactDirectory, `TINDIO_WEB_RECEIPT_${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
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
  await page.getByText("The payment result is unconfirmed.",
    { exact: false }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Verify station" }).click();
  await page.getByLabel("Operator PIN").fill("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText("Manager reconciliation confirmed").waitFor();
  await page.getByRole("button", { name: "Acknowledge reconciled key" }).click();
  await page.getByText("Reconciled key acknowledged. Ready for another sale.").waitFor();
  await page.getByRole("button", { name: "Discard saved cart", exact: true }).click();
  await page.getByRole("button", { name: "Confirm discard cart", exact: true }).click();
  await expect(page.getByRole("button", { name: "Discard saved cart", exact: true })).toHaveCount(0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.getByRole("button", { name: "Switch operator" }).click();
  await page.getByLabel("Employee").selectOption(secondEmployeeId);
  await page.getByLabel("Operator PIN").pressSequentially("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText("Active operator: Second Operator").waitFor();
  for (const width of [768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  revoked = true;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.getByText("This operator session was revoked.", { exact: false }).waitFor();
  assert.equal(await page.getByText("Active operator:", { exact: false }).count(), 0);
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("tindio-offline", 5);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("device-secret-keys", "readwrite");
      transaction.objectStore("device-secret-keys").delete("station-device-secret-v1");
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  });
  await page.reload();
  await page.getByText("Station storage is unavailable.", { exact: false }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Verify station" }).count(), 0);
  assert.deepEqual(securityErrors, []);
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ checkoutCalls, outcomeCalls, receiptCalls,
    receiptDetailVerified: true, mismatchedReceiptHidden: true,
    storedCurrencyPreserved: true, receiptLoadingBlocksAcknowledgement: true,
    pageErrors, securityErrors,
    recoveredAfterReload: true, directCheckout: true, checkoutLocked: true,
    cancelledKeyAcknowledged: true, employeeSwitched: true,
    revocationLocked: true, keyLossFailedClosed: true,
    responsiveWidths: [390, 768, 1280] }));
} finally { await browser.close(); }
