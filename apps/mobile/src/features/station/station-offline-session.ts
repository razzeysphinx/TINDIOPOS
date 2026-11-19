import { posOfflineManifestClaimsSchema } from "@tindio/contracts/station-offline";

import { verifySignedOfflinePin } from "../../../modules/tindio-offline-verifier";
import type { MobileDeviceIdentity } from "../device/device-store";
import { mobileEnvironment } from "../../lib/env";
import { offlineSessionFromVerifiedClaims } from "./station-offline-authority";
import { readPreparedStationOfflineManifest } from "./station-offline-store";

export async function unlockPreparedStationOffline(
  identity: MobileDeviceIdentity,
  pin: string,
) {
  const binding = identity.binding;
  const prepared = await readPreparedStationOfflineManifest(identity.credential.deviceId);
  const keyId = mobileEnvironment.offlineManifestKeyId;
  const publicKey = mobileEnvironment.offlineManifestPublicKeySpkiBase64;
  if (!binding || !prepared || !keyId || !publicKey || prepared.keyId !== keyId
    || prepared.scope.organizationId !== identity.organizationId
    || prepared.scope.storeId !== binding.storeId
    || prepared.scope.registerId !== binding.registerId
    || prepared.scope.deviceId !== identity.credential.deviceId) {
    return { ok: false as const, reason: "OFFLINE_UNLOCK_UNAVAILABLE" as const };
  }
  const result = await verifySignedOfflinePin(
    prepared.manifest,
    publicKey,
    keyId,
    {
      organizationId: identity.organizationId,
      storeId: binding.storeId,
      registerId: binding.registerId,
      deviceId: identity.credential.deviceId,
      employeeId: prepared.scope.employeeId,
      verifierId: prepared.scope.verifierId,
    },
    pin,
  );
  if (!result.ok || !result.claimsJson || result.trustedTimeSec === null
    || result.trustedSequence === null) {
    return {
      ok: false as const,
      reason: result.reason ?? "OFFLINE_UNLOCK_UNAVAILABLE",
      failedAttempts: result.failedAttempts,
      retryAfterSeconds: result.retryAfterSeconds,
    };
  }
  try {
    const parsed = posOfflineManifestClaimsSchema.safeParse(JSON.parse(result.claimsJson));
    if (!parsed.success || parsed.data.manifestId !== prepared.scope.manifestId
      || parsed.data.verifierId !== prepared.scope.verifierId) {
      return { ok: false as const, reason: "OFFLINE_UNLOCK_UNAVAILABLE" as const };
    }
    const session = offlineSessionFromVerifiedClaims(
      parsed.data, result.trustedTimeSec, result.trustedSequence,
    );
    return session ? { ok: true as const, session }
      : { ok: false as const, reason: "OFFLINE_UNLOCK_UNAVAILABLE" as const };
  } catch {
    return { ok: false as const, reason: "OFFLINE_UNLOCK_UNAVAILABLE" as const };
  }
}
