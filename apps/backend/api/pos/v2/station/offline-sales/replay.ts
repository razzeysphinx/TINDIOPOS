import { randomUUID } from "node:crypto";

import { createStationDiscoveryDependencies } from "../../../../../src/pos/station-discovery-runtime.js";
import { handleOwnedStationOfflineCashReplay } from "../../../../../src/pos/station-offline-replay-owned.js";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleOwnedStationOfflineCashReplay(request, createStationDiscoveryDependencies({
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
