import { posOfflineManifestSuccessSchema } from "@tindio/contracts/station-offline";

import type { OfflineVerifierScope } from "../../../modules/tindio-offline-verifier";
import { secureStorage } from "../../lib/secure-storage";

export type PreparedStationOfflineManifest = {
  version: 1;
  manifest: string;
  keyId: string;
  scope: OfflineVerifierScope;
  preparedAt: string;
};

const key = (deviceId: string) => `tindio.pos.offline-manifest.${deviceId}`;

export async function readPreparedStationOfflineManifest(deviceId: string) {
  const raw = await secureStorage.getItem(key(deviceId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PreparedStationOfflineManifest;
    const response = posOfflineManifestSuccessSchema.safeParse({
      ok: true,
      manifest: value.manifest,
      manifestId: value.scope.manifestId,
      expiresAt: new Date(value.scope.expiresAtSec * 1000).toISOString(),
      verifierId: value.scope.verifierId,
      keyId: value.keyId,
    });
    return value.version === 1 && response.success
      && value.scope.deviceId === deviceId
      && /^[0-9a-f]{64}$/.test(value.scope.manifestSha256)
      && Number.isFinite(Date.parse(value.preparedAt)) ? value : null;
  } catch { return null; }
}

export async function writePreparedStationOfflineManifest(
  deviceId: string,
  value: PreparedStationOfflineManifest,
) {
  if (value.scope.deviceId !== deviceId) throw new Error("STATION_BINDING_INVALID");
  await secureStorage.setItem(key(deviceId), JSON.stringify(value));
}

export async function clearPreparedStationOfflineManifest(deviceId: string) {
  await secureStorage.removeItem(key(deviceId));
}
