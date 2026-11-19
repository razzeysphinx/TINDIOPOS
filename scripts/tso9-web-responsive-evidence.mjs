import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const origin = process.env.TINDIO_TSO9_CHECK_ORIGIN ?? "http://localhost:3105";
const outputDirectory = new URL("../test-results/tso-09-web/", import.meta.url);
const organizationId = "90000000-0000-4000-8000-000000000001";
const deviceId = "90000000-0000-4000-8000-000000000002";
const storeId = "90000000-0000-4000-8000-000000000003";
const registerId = "90000000-0000-4000-8000-000000000004";
const employeeId = "90000000-0000-4000-8000-000000000005";
const policyId = "90000000-0000-4000-8000-000000000006";
const sessionId = "90000000-0000-4000-8000-000000000007";
const productId = "90000000-0000-4000-8000-000000000008";
const paymentId = "90000000-0000-4000-8000-000000000009";
const viewports = [
  { name: "compact", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
];

await mkdir(outputDirectory, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  ...(process.env.TSO9_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.TSO9_CHROMIUM_EXECUTABLE }
    : {}),
});

try {
  const page = await browser.newPage({ viewport: viewports[0] });
  await page.route("**/api/pos/v2/station/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data;
    if (path.endsWith("/bootstrap")) {
      data = {
        ok: true,
        protocolVersion: 1,
        organizationId,
        storeId,
        registerId,
        deviceId,
        deviceName: "TSO-09 synthetic register",
        policy: {
          id: policyId,
          version: 1,
          mode: "INDIVIDUAL_OPERATOR_PIN",
          pinMinLength: 6,
          autoLockSeconds: 300,
          lockOnBackground: false,
          lockAfterCheckout: false,
          offlineUnlockEnabled: false,
        },
        currentOperator: null,
      };
    } else if (path.endsWith("/operators")) {
      data = {
        ok: true,
        operators: [{
          employeeId,
          displayName: "TSO-09 Test Operator",
          employeeNumber: "900",
          pinReady: true,
        }],
      };
    } else if (path.endsWith("/unlock/employee")) {
      data = {
        ok: true,
        grant: "synthetic-tso9-grant",
        sessionId,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        policyVersion: 1,
        operator: {
          kind: "INDIVIDUAL_OPERATOR",
          employeeId,
          displayName: "TSO-09 Test Operator",
        },
      };
    } else if (path.endsWith("/catalog/cash")) {
      data = {
        ok: true,
        organizationId,
        storeId,
        registerId,
        operatorSessionId: sessionId,
        currencyCode: "PHP",
        items: [{
          productId,
          variantId: null,
          name: "TSO-09 Test Product",
          sku: "TSO9-001",
          unit: "each",
          priceMinor: 125,
        }],
        cashPaymentMethods: [{ id: paymentId, name: "Cash" }],
      };
    } else if (path.endsWith("/shifts/status")) {
      data = {
        ok: true,
        organizationId,
        deviceId,
        storeId,
        registerId,
        operatorSessionId: sessionId,
        shift: {
          id: "90000000-0000-4000-8000-000000000030",
          custodianEmployeeId: employeeId,
          openingCashMinor: 0,
          openedAt: new Date().toISOString(),
        },
      };
    } else if (path.endsWith("/operator/lock")) {
      data = { ok: true };
    } else {
      data = { ok: false, reason: "INVALID_REQUEST" };
    }
    await route.fulfill({
      status: data.ok ? 200 : 400,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });

  const response = await page.goto(`${origin}/pos/station`);
  assert.equal(response?.ok(), true);
  await page.getByText("This browser has no enrolled station.", { exact: false }).waitFor();
  await page.evaluate(async ({ organizationId: orgId, deviceId: stationId }) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("tindio-offline", 5);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const transaction = database.transaction("device-identities", "readwrite");
      transaction.objectStore("device-identities").put({
        organizationId: orgId,
        deviceId: stationId,
        secret: "synthetic-tso9-browser-evidence",
        appVersion: "tso9-evidence",
        createdAt: new Date().toISOString(),
      });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, { organizationId, deviceId });

  await page.reload();
  await page.getByRole("button", { name: "Verify station" }).click();
  await page.getByLabel("Operator PIN").fill("123456");
  await page.getByRole("button", { name: "Unlock station" }).click();
  await page.getByText("Active operator: TSO-09 Test Operator").waitFor();
  await page.getByText("TSO-09 Test Product").waitFor();

  const captures = [];
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.screenshot({
      path: fileURLToPath(new URL(`station-${viewport.name}.png`, outputDirectory)),
      fullPage: true,
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    assert.equal(overflow, false, `${viewport.name} viewport has horizontal overflow`);
    captures.push({ ...viewport, horizontalOverflow: overflow });
  }

  const manifest = {
    suite: "TSO-09 web responsive evidence",
    runtime: process.env.TINDIO_TSO9_RUNTIME ?? "unspecified local runtime",
    dataMode: "synthetic Playwright route interception; no backend writes",
    origin,
    capturedAt: new Date().toISOString(),
    commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    captures,
  };
  await writeFile(
    new URL("manifest.json", outputDirectory),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
  console.log(JSON.stringify(manifest));
} finally {
  await browser.close();
}
