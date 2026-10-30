import { randomUUID } from "node:crypto";

import { createStationDiscoveryDependencies } from "../../../../../src/pos/station-discovery-runtime.js";
import { handleOwnedStationOperatorControl } from "../../../../../src/pos/station-operator-control-owned.js";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleOwnedStationOperatorControl(request, "refresh", {
      ...createStationDiscoveryDependencies({
        connectionString: process.env.NEON_STATION_DATABASE_URL,
        createRequestId: randomUUID,
      }),
      signingKeyHex: process.env.TINDIO_OPERATOR_GRANT_KEY_HEX,
    });
  } catch {
    const requestId = randomUUID();
    return Response.json({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId },
      { status: 503, headers: { "cache-control": "private, no-store", "x-tindio-request-id": requestId } });
  }
}
