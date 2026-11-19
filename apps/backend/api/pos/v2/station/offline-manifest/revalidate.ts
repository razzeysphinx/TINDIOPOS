import { randomUUID } from "node:crypto";

import { createStationDiscoveryDependencies } from "../../../../../src/pos/station-discovery-runtime.js";
import { handleOwnedStationOfflineManifestRevalidation } from "../../../../../src/pos/station-offline-revalidate-owned.js";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleOwnedStationOfflineManifestRevalidation(request,
      createStationDiscoveryDependencies({
        connectionString: process.env.NEON_STATION_DATABASE_URL,
        createRequestId: randomUUID,
      }));
  } catch {
    const requestId = randomUUID();
    return Response.json({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId }, {
      status: 503,
      headers: { "cache-control": "private, no-store", "x-tindio-request-id": requestId },
    });
  }
}
