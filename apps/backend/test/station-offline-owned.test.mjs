import assert from "node:assert/strict";
import { test } from "node:test";

import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";

import { issueOperatorGrant } from "../dist/src/pos/station-grant.js";
import { verifyOfflineManifest } from "../dist/src/pos/station-offline-manifest.js";
import { handleOwnedStationOfflineManifest } from "../dist/src/pos/station-offline-owned.js";

const nowMs = 1_800_000_000_000;
const operatorKey = "ab".repeat(32);
const ids = {
  organizationId: "11111111-1111-4111-8111-111111111111",
  storeId: "22222222-2222-4222-8222-222222222222",
  registerId: "33333333-3333-4333-8333-333333333333",
  deviceId: "44444444-4444-4444-8444-444444444444",
  employeeId: "55555555-5555-4555-8555-555555555555",
  sessionId: "66666666-6666-4666-8666-666666666666",
  policyId: "77777777-7777-4777-8777-777777777777",
  verifierId: "88888888-8888-4888-8888-888888888888",
  manifestId: "99999999-9999-4999-8999-999999999999",
};
const device = { deviceId: ids.deviceId, secret: "cd".repeat(32), appVersion: "1.0.0" };

async function fixture(kind = "INDIVIDUAL_OPERATOR") {
  const pair = await generateKeyPair("EdDSA", { extractable: true });
  const privateKey = await exportPKCS8(pair.privateKey);
  const publicKey = await exportSPKI(pair.publicKey);
  const employeeId = kind === "INDIVIDUAL_OPERATOR" ? ids.employeeId : null;
  const grant = await issueOperatorGrant({
    sessionId: ids.sessionId,
    organizationId: ids.organizationId,
    storeId: ids.storeId,
    registerId: ids.registerId,
    deviceId: ids.deviceId,
    kind,
    employeeId,
    policyId: ids.policyId,
    policyVersion: 4,
    permissionVersion: 9,
    expiresAtMs: nowMs + 5 * 60_000,
    onlineOnly: true,
  }, operatorKey, nowMs);
  const request = new Request("https://backend.test/api/pos/v2/station/offline-manifest", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      protocolVersion: 1,
      organizationId: ids.organizationId,
      device,
      grant,
      verifierId: ids.verifierId,
    }),
  });
  return { privateKey, publicKey, request, employeeId };
}

function prepared() {
  return {
    ok: true,
    version: 1,
    manifestId: ids.manifestId,
    organizationId: ids.organizationId,
    storeId: ids.storeId,
    registerId: ids.registerId,
    deviceId: ids.deviceId,
    operatorKind: "INDIVIDUAL_OPERATOR",
    employeeId: ids.employeeId,
    displayName: "Prepared Operator",
    policyId: ids.policyId,
    policyVersion: 4,
    permissionVersion: 9,
    permissionCodes: ["payments.accept", "pos.access", "sales.create"],
    verifierId: ids.verifierId,
    issuedAtSec: nowMs / 1000,
    expiresAtSec: nowMs / 1000 + 8 * 60 * 60,
    revocationCheckpoint: 2,
    trustedTimeCapability: "OFFLINE_POST_REBOOT_TRUSTED_TIME_V1",
    trustedTimeAttestationId: "certified-clock-attestation-1",
    trustedTimeMinimumSequence: 41,
    operations: ["CATALOG_READ", "CASH_SALE_CREATE"],
  };
}

function dependencies(privateKey, rpc) {
  return {
    createRequestId: () => "request-id",
    createManifestId: () => ids.manifestId,
    rpc,
    operatorGrantKeyHex: operatorKey,
    offlineManifestPrivateKeyPem: privateKey,
    offlineManifestKeyId: "offline-2026-01",
    nowMs: () => nowMs,
  };
}

test("offline preparation signs only authoritative individual station claims", async () => {
  const current = await fixture();
  let call;
  const response = await handleOwnedStationOfflineManifest(current.request,
    dependencies(current.privateKey, async (name, args) => {
      call = { name, args };
      return prepared();
    }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.keyId, "offline-2026-01");
  assert.deepEqual(call, {
    name: "prepare_pos_station_offline_manifest_v1",
    args: {
      target_organization_id: ids.organizationId,
      target_device_id: ids.deviceId,
      target_secret: device.secret,
      target_app_version: device.appVersion,
      target_session_id: ids.sessionId,
      target_manifest_id: ids.manifestId,
      target_verifier_id: ids.verifierId,
    },
  });
  const verified = await verifyOfflineManifest(body.manifest, current.publicKey,
    body.keyId, {
      organizationId: ids.organizationId,
      storeId: ids.storeId,
      registerId: ids.registerId,
      deviceId: ids.deviceId,
      verifierId: ids.verifierId,
    }, {
      capability: "OFFLINE_POST_REBOOT_TRUSTED_TIME_V1",
      currentTimeLowerBoundSec: nowMs / 1000 + 1,
      sequence: 41,
      attestationId: "certified-clock-attestation-1",
    });
  assert.equal(verified.employeeId, ids.employeeId);
  assert.equal(verified.permissionCodes.includes("sales.create"), true);
});

test("shared grants and client station swaps fail before preparation", async () => {
  let calls = 0;
  const shared = await fixture("SHARED_LOCATION_OPERATOR");
  const sharedResponse = await handleOwnedStationOfflineManifest(shared.request,
    dependencies(shared.privateKey, async () => { calls++; return prepared(); }));
  assert.equal(sharedResponse.status, 403);
  assert.equal((await sharedResponse.json()).reason, "OFFLINE_UNLOCK_UNAVAILABLE");

  const current = await fixture();
  const swappedBody = await current.request.json();
  swappedBody.device.deviceId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const swapped = new Request(current.request.url, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(swappedBody),
  });
  const swappedResponse = await handleOwnedStationOfflineManifest(swapped,
    dependencies(current.privateKey, async () => { calls++; return prepared(); }));
  assert.equal(swappedResponse.status, 403);
  assert.equal(calls, 0);
});

test("policy denial and database claim drift never produce a manifest", async () => {
  const current = await fixture();
  const denied = await handleOwnedStationOfflineManifest(current.request,
    dependencies(current.privateKey, async () => ({ ok: false, reason: "OFFLINE_UNLOCK_UNAVAILABLE" })));
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).manifest, undefined);

  const retry = await fixture();
  const drifted = await handleOwnedStationOfflineManifest(retry.request,
    dependencies(retry.privateKey, async () => ({ ...prepared(), permissionVersion: 10 })));
  assert.equal(drifted.status, 503);
  assert.equal((await drifted.json()).manifest, undefined);
});
