import { deleteOfflineVerifier } from "../../../modules/tindio-offline-verifier";
import type { MobileDeviceIdentity } from "../device/device-store";
import { getTransactionCustodySummary } from "../offline/transaction-custody";
import { revalidateStationOfflineManifest } from "./station-api";
import {
  clearPreparedStationOfflineManifest,
  readPreparedStationOfflineManifest,
} from "./station-offline-store";

export async function reconcilePreparedStationOfflineAccess(
  identity: MobileDeviceIdentity,
) {
  const prepared = await readPreparedStationOfflineManifest(identity.credential.deviceId);
  if (!prepared) return { state: "NONE" as const };
  const result = await revalidateStationOfflineManifest(
    identity, prepared.scope.manifestId, prepared.scope.verifierId,
  );
  const matches = result.state === "CURRENT"
    && result.policyVersion === prepared.scope.policyVersion
    && result.permissionVersion === prepared.scope.permissionVersion
    && result.revocationCheckpoint === prepared.scope.revocationCheckpoint
    && Date.parse(result.expiresAt) === prepared.scope.expiresAtSec * 1000;
  if (matches) return { state: "CURRENT" as const, expiresAt: result.expiresAt };

  const custodyBefore = await getTransactionCustodySummary(identity.organizationId);
  // Remove the manifest pointer first. A crash can leave an unreachable native
  // verifier, but can never leave revoked authority reachable from the app.
  await clearPreparedStationOfflineManifest(identity.credential.deviceId);
  try { await deleteOfflineVerifier(prepared.scope.verifierId); }
  catch { /* The manifest pointer is already gone; cleanup can be retried later. */ }
  const custodyAfter = await getTransactionCustodySummary(identity.organizationId);
  return {
    state: "REVOKED" as const,
    reason: result.state === "REVOKE" ? result.reason : "AUTHORITATIVE_MISMATCH" as const,
    custodyBefore,
    custodyAfter,
  };
}
