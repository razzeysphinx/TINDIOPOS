import assert from "node:assert/strict";
import { test } from "node:test";

import { handleOwnedStationOfflineManifestRevalidation } from "../dist/src/pos/station-offline-revalidate-owned.js";

const ids = {
  organizationId: "11111111-1111-4111-8111-111111111111",
  deviceId: "44444444-4444-4444-8444-444444444444",
  verifierId: "88888888-8888-4888-8888-888888888888",
  manifestId: "99999999-9999-4999-8999-999999999999",
};
const device = { deviceId: ids.deviceId, secret: "cd".repeat(32), appVersion: "1.0.0" };
function request(overrides = {}) {
  return new Request("https://backend.test/api/pos/v2/station/offline-manifest/revalidate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ protocolVersion: 1, organizationId: ids.organizationId,
      device, manifestId: ids.manifestId, verifierId: ids.verifierId, ...overrides }),
  });
}
function deps(result, capture = () => {}) {
  return { createRequestId: () => "request-id", rpc: async (name, args) => {
    capture({ name, args }); return result;
  } };
}

test("revalidation returns only the authoritative current decision", async () => {
  let call;
  const response = await handleOwnedStationOfflineManifestRevalidation(request(), deps({
    ok: true, state: "CURRENT", manifestId: ids.manifestId,
    verifierId: ids.verifierId, policyVersion: 4, permissionVersion: 9,
    revocationCheckpoint: 12, expiresAt: "2026-11-18T14:00:00Z",
  }, (value) => { call = value; }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).state, "CURRENT");
  assert.equal(call.name, "revalidate_pos_station_offline_manifest_v1");
  assert.deepEqual(call.args, {
    target_organization_id: ids.organizationId, target_device_id: ids.deviceId,
    target_secret: device.secret, target_app_version: device.appVersion,
    target_manifest_id: ids.manifestId, target_verifier_id: ids.verifierId,
  });
});

test("authoritative revocation is returned without converting it to an API error", async () => {
  const response = await handleOwnedStationOfflineManifestRevalidation(request(), deps({
    ok: true, state: "REVOKE", manifestId: ids.manifestId,
    verifierId: ids.verifierId, reason: "PERMISSION_CHANGED",
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reason, "PERMISSION_CHANGED");
});

test("identifier drift and malformed requests fail closed", async () => {
  const drift = await handleOwnedStationOfflineManifestRevalidation(request(), deps({
    ok: true, state: "REVOKE",
    manifestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    verifierId: ids.verifierId, reason: "MANIFEST_NOT_CURRENT",
  }));
  assert.equal(drift.status, 503);
  const invalid = await handleOwnedStationOfflineManifestRevalidation(
    request({ manifestId: "not-a-uuid" }), deps(null));
  assert.equal(invalid.status, 400);
});
