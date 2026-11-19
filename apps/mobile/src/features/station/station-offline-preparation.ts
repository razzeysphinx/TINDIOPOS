import * as Crypto from "expo-crypto";

import {
  deleteOfflineVerifier,
  getOfflineVerifierCapabilities,
  prepareSignedOfflineVerifier,
} from "../../../modules/tindio-offline-verifier";
import type { MobileDeviceIdentity } from "../device/device-store";
import { mobileEnvironment } from "../../lib/env";
import type { StationGrant } from "./station-api";
import { prepareStationOfflineManifest, StationApiError } from "./station-api";
import {
  readPreparedStationOfflineManifest,
  writePreparedStationOfflineManifest,
} from "./station-offline-store";

export async function prepareStationOfflineAccess(
  identity: MobileDeviceIdentity,
  current: StationGrant,
  pin: string,
) {
  const binding = identity.binding;
  if (!binding || current.operator.kind !== "INDIVIDUAL_OPERATOR") {
    throw new StationApiError("OFFLINE_UNLOCK_UNAVAILABLE");
  }
  const capabilities = await getOfflineVerifierCapabilities();
  if (!capabilities.offlineUnlockAvailable) {
    throw new StationApiError("OFFLINE_UNLOCK_UNAVAILABLE");
  }
  const keyId = mobileEnvironment.offlineManifestKeyId;
  const publicKey = mobileEnvironment.offlineManifestPublicKeySpkiBase64;
  if (!keyId || !publicKey) throw new StationApiError("SERVICE_UNAVAILABLE");

  const verifierId = Crypto.randomUUID();
  const prepared = await prepareStationOfflineManifest(identity, current, verifierId);
  if (prepared.keyId !== keyId) throw new StationApiError("SERVICE_UNAVAILABLE");
  const scope = await prepareSignedOfflineVerifier(
    prepared.manifest,
    publicKey,
    keyId,
    {
      organizationId: identity.organizationId,
      storeId: binding.storeId,
      registerId: binding.registerId,
      deviceId: identity.credential.deviceId,
      employeeId: current.operator.employeeId,
      verifierId,
    },
    pin,
  );
  if (scope.manifestId !== prepared.manifestId
    || scope.verifierId !== prepared.verifierId
    || new Date(scope.expiresAtSec * 1000).toISOString() !== prepared.expiresAt) {
    await deleteOfflineVerifier(verifierId);
    throw new StationApiError("SERVICE_UNAVAILABLE");
  }

  const previous = await readPreparedStationOfflineManifest(identity.credential.deviceId);
  try {
    await writePreparedStationOfflineManifest(identity.credential.deviceId, {
      version: 1,
      manifest: prepared.manifest,
      keyId,
      scope,
      preparedAt: new Date().toISOString(),
    });
  } catch (error) {
    await deleteOfflineVerifier(verifierId);
    throw error;
  }
  if (previous && previous.scope.verifierId !== verifierId) {
    await deleteOfflineVerifier(previous.scope.verifierId);
  }
  return scope;
}
