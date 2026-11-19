import assert from "node:assert/strict";
import { test } from "node:test";

import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";

import {
  signOfflineManifest,
  verifyOfflineManifest,
} from "../dist/src/pos/station-offline-manifest.js";

const issuedAtSec = 1_800_000_000;
const ids = {
  manifestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  organizationId: "11111111-1111-4111-8111-111111111111",
  storeId: "22222222-2222-4222-8222-222222222222",
  registerId: "33333333-3333-4333-8333-333333333333",
  deviceId: "44444444-4444-4444-8444-444444444444",
  employeeId: "55555555-5555-4555-8555-555555555555",
  policyId: "66666666-6666-4666-8666-666666666666",
  verifierId: "77777777-7777-4777-8777-777777777777",
};
const claims = {
  version: 1,
  ...ids,
  operatorKind: "INDIVIDUAL_OPERATOR",
  displayName: "Prepared Operator",
  policyVersion: 4,
  permissionVersion: 9,
  permissionCodes: ["pos.access", "sales.create", "payments.accept"],
  issuedAtSec,
  expiresAtSec: issuedAtSec + 8 * 60 * 60,
  revocationCheckpoint: 12,
  trustedTimeCapability: "OFFLINE_POST_REBOOT_TRUSTED_TIME_V1",
  trustedTimeAttestationId: "attestation-real-device-001",
  trustedTimeMinimumSequence: 20,
  operations: ["CATALOG_READ", "RECEIPT_READ", "CASH_SALE_CREATE"],
};
const binding = {
  organizationId: ids.organizationId,
  storeId: ids.storeId,
  registerId: ids.registerId,
  deviceId: ids.deviceId,
  verifierId: ids.verifierId,
};
const trustedTime = {
  capability: "OFFLINE_POST_REBOOT_TRUSTED_TIME_V1",
  currentTimeLowerBoundSec: issuedAtSec + 60,
  sequence: 20,
  attestationId: claims.trustedTimeAttestationId,
};

async function keys() {
  const pair = await generateKeyPair("EdDSA", { extractable: true });
  return {
    privateKey: await exportPKCS8(pair.privateKey),
    publicKey: await exportSPKI(pair.publicKey),
  };
}

test("offline manifest is asymmetric, device scoped, and trusted-time bounded", async () => {
  const first = await keys();
  const other = await keys();
  const manifest = await signOfflineManifest(claims, first.privateKey, "offline-2026-01");
  assert.deepEqual(await verifyOfflineManifest(
    manifest, first.publicKey, "offline-2026-01", binding, trustedTime,
  ), claims);
  assert.equal(await verifyOfflineManifest(
    manifest, other.publicKey, "offline-2026-01", binding, trustedTime,
  ), null);
  assert.equal(await verifyOfflineManifest(
    manifest, first.publicKey, "offline-2026-01",
    { ...binding, deviceId: "88888888-8888-4888-8888-888888888888" }, trustedTime,
  ), null);
  assert.equal(await verifyOfflineManifest(
    manifest, first.publicKey, "offline-2026-01", binding,
    { ...trustedTime, currentTimeLowerBoundSec: claims.expiresAtSec },
  ), null);
  assert.equal(await verifyOfflineManifest(
    manifest, first.publicKey, "offline-2026-01", binding,
    { ...trustedTime, sequence: 19 },
  ), null);
});

test("issuance rejects shared actors, unknown fields, and lifetimes over eight hours", async () => {
  const first = await keys();
  await assert.rejects(signOfflineManifest(
    { ...claims, operatorKind: "SHARED_LOCATION_OPERATOR", employeeId: null },
    first.privateKey, "offline-2026-01",
  ));
  await assert.rejects(signOfflineManifest(
    { ...claims, expiresAtSec: issuedAtSec + 8 * 60 * 60 + 1 },
    first.privateKey, "offline-2026-01",
  ));
  await assert.rejects(signOfflineManifest(
    { ...claims, hiddenAuthority: "owner" }, first.privateKey, "offline-2026-01",
  ));
});
