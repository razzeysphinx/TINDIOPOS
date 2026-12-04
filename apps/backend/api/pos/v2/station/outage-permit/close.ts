import { randomUUID } from "node:crypto";
import { createStationDiscoveryDependencies } from "../../../../../src/pos/station-discovery-runtime.js";
import { handleOwnedStationOutageReplay } from "../../../../../src/pos/station-outage-replay-owned.js";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleOwnedStationOutageReplay(request, {
      ...createStationDiscoveryDependencies({ connectionString: process.env.NEON_STATION_DATABASE_URL, createRequestId: randomUUID }),
      enabled: process.env.TINDIO_STATION_OUTAGE_REPLAY_ENABLED === "true", signingKeyHex: process.env.TINDIO_OPERATOR_GRANT_KEY_HEX,
    }, "close");
  } catch {
    return Response.json({ ok: false, reason: "SERVICE_UNAVAILABLE" }, { status: 503, headers: { "cache-control": "private, no-store" } });
  }
}
