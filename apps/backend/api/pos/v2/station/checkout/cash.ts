import { randomUUID } from "node:crypto";

import { handleOwnedStationCashCheckout } from "../../../../../src/pos/station-cash-checkout-owned.js";
import { createStationCashCheckoutDependencies } from "../../../../../src/pos/station-discovery-runtime.js";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleOwnedStationCashCheckout(request,
      createStationCashCheckoutDependencies({
        connectionString: process.env.NEON_STATION_DATABASE_URL,
        signingKeyHex: process.env.TINDIO_OPERATOR_GRANT_KEY_HEX,
        createRequestId: randomUUID,
      }));
  } catch {
    const requestId = randomUUID();
    return Response.json({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId },
      { status: 503, headers: {
        "cache-control": "private, no-store", "x-tindio-request-id": requestId,
      } });
  }
}
