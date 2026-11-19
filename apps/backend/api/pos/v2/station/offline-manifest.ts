import { randomUUID } from "node:crypto";

import { createStationDiscoveryDependencies } from "../../../../src/pos/station-discovery-runtime.js";
import { handleOwnedStationOfflineManifest } from "../../../../src/pos/station-offline-owned.js";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleOwnedStationOfflineManifest(request, {
      ...createStationDiscoveryDependencies({
        connectionString: process.env.NEON_STATION_DATABASE_URL,
        createRequestId: randomUUID,
      }),
      operatorGrantKeyHex: process.env.TINDIO_OPERATOR_GRANT_KEY_HEX,
      offlineManifestPrivateKeyPem: process.env.TINDIO_OFFLINE_MANIFEST_PRIVATE_KEY_PEM,
      offlineManifestKeyId: process.env.TINDIO_OFFLINE_MANIFEST_KEY_ID,
      createManifestId: randomUUID,
    });
  } catch {
    const requestId = randomUUID();
    return Response.json({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId }, {
      status: 503,
      headers: { "cache-control": "private, no-store", "x-tindio-request-id": requestId },
    });
  }
}
