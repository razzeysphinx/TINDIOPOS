import { randomUUID } from "node:crypto";

import { handleOwnedStationCashCatalog } from "../../../../../src/pos/station-cash-catalog-owned.js";
import { createStationCashCatalogDependencies } from "../../../../../src/pos/station-discovery-runtime.js";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleOwnedStationCashCatalog(request,
      createStationCashCatalogDependencies({
        connectionString: process.env.NEON_STATION_DATABASE_URL,
        signingKeyHex: process.env.TINDIO_OPERATOR_GRANT_KEY_HEX,
        createRequestId: randomUUID,
        browseEnabled: process.env.TINDIO_STATION_CATALOG_BROWSE_ENABLED === "true",
      }));
  } catch {
    const requestId = randomUUID();
    return Response.json({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId },
      { status: 503, headers: { "cache-control": "private, no-store",
        "x-tindio-request-id": requestId } });
  }
}
