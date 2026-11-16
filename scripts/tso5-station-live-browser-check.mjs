import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = "http://127.0.0.1:3105";
const backend = "http://127.0.0.1:3106";
const organizationId = "17000000-0000-4000-8000-000000000001";
const deviceId = "17000000-0000-4000-8000-000000000006";
const employeeId = "17000000-0000-4000-8000-000000000003";
const productId = "17000000-0000-4000-8000-000000000009";
let browser;
let browserError;
let saleResponse;
let saleKey;
let page;

try {
  browser = await chromium.launch({ headless: true,
    ...(process.env.TSO5_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.TSO5_CHROMIUM_EXECUTABLE } : {}) });
  page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("response", (response) => {
    if (response.url().includes("/api/pos/v2/station/")) {
      console.error(`Station response ${new URL(response.url()).pathname}: ${response.status()}`);
    }
  });
  let checkoutRequests = 0;
  await page.route("**/api/pos/v2/station/checkout/cash", async (route) => {
    checkoutRequests += 1;
    const body = route.request().postDataJSON();
    saleKey = body.checkout.idempotencyKey;
    assert.equal(body.organizationId, organizationId);
    assert.equal(body.device.deviceId, deviceId);
    assert.equal(body.checkout.items[0].productId, productId);
    assert.equal(body.checkout.items[0].quantity, 2);
    assert.equal(body.checkout.cash.tenderedMinor, 250);
    const actual = await route.fetch();
    assert.equal(actual.status(), 200);
    saleResponse = await actual.json();
    assert.equal(saleResponse.ok, true);
    await route.fulfill({ status: 503, contentType: "application/json",
      body: JSON.stringify({ ok: false, reason: "SERVICE_UNAVAILABLE",
        retryable: true }) });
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
        secret: "e".repeat(64), appVersion: "1.0.0",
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
      read("device-identities", "17000000-0000-4000-8000-000000000001"),
      read("device-secret-keys", "station-device-secret-v1"),
    ]);
    db.close();
    return { sealed: Boolean(identity.sealedSecret?.ciphertext),
      plaintextAbsent: !Object.hasOwn(identity, "secret"),
      keyNonextractable: key.key.extractable === false };
  }), { sealed: true, plaintextAbsent: true, keyNonextractable: true });
  await page.getByLabel("Operator PIN").fill("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText("Active operator: Live Proof Cashier").waitFor();
  await page.getByText("Live Proof Bread").waitFor();
  await page.getByText("Register shift is open.").waitFor();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Cash received").fill("2.50");
  await page.getByRole("button", { name: "Complete cash sale" }).click();
  await page.getByText("Checkout was sent, but its result is unconfirmed.", { exact: false }).waitFor();
  assert.equal(checkoutRequests, 1);
  assert.ok(saleKey);
  await page.getByRole("button", { name: "Lock and switch operator" }).click();
  await page.getByText("Station locked. Enter a PIN", { exact: false }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Verify station" }).click();
  await page.getByLabel("Operator PIN").fill("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText(`Receipt #${saleResponse.receiptNumber}`).waitFor();
  assert.equal(saleResponse.operator.employeeId, employeeId);
  assert.equal(saleResponse.totalMinor, 200);
  assert.equal(saleResponse.changeMinor, 50);
  await page.getByRole("button", { name: "View receipt detail" }).click();
  await page.getByLabel("Receipt detail").getByText("Live Proof Bread × 2").waitFor();
  await page.getByLabel("Receipt detail").getByText("Cash:",
    { exact: false }).waitFor();
  await page.getByRole("button", { name: "Acknowledge completed sale" }).click();
  await page.getByText("Sale acknowledged. Ready for another sale.").waitFor();
  await page.getByLabel("Counted cash").fill("2.00");
  await page.getByRole("button", { name: "Close register shift" }).click();
  await page.getByText("Shift closed. Expected cash", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Open register shift" }).click();
  await page.getByText("Register shift is open.").waitFor();
  assert.equal(checkoutRequests, 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
} catch (error) {
  browserError = error;
  if (page) console.error((await page.locator("body").innerText().catch(() => ""))
    .slice(0, 1_000));
} finally {
  if (browser) await browser.close();
}

let report;
try {
  const response = await fetch(`${backend}/__proof/finish`, { method: "POST" });
  report = await response.json();
  if (!response.ok) throw new Error(`Live proof verification failed: ${report.message}`);
} catch (error) {
  if (!browserError) browserError = error;
}
if (browserError) throw browserError;
assert.equal(report.saleId, saleResponse.saleId);
assert.equal(report.receiptId, saleResponse.receiptId);
console.log(JSON.stringify({ ...report, browserRecoveredAfterLostResponse: true,
  receiptDetailRecoveredAfterNewUnlock: true, checkoutRequests: 1 }));
