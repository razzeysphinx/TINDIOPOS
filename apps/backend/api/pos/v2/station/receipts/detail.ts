import { randomUUID } from "node:crypto";

import { createStationReceiptDependencies } from "../../../../../src/pos/station-discovery-runtime.js";
import { handleOwnedStationReceipt } from "../../../../../src/pos/station-receipt-owned.js";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleOwnedStationReceipt(request,
      createStationReceiptDependencies({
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
