import { randomUUID } from "node:crypto";
import { createStationDiscoveryDependencies } from "../../../../../src/pos/station-discovery-runtime.js";
import { handleOwnedStationOutageRecovery } from "../../../../../src/pos/station-outage-recovery-owned.js";
export async function POST(request: Request) {
  try {
    return await handleOwnedStationOutageRecovery(request,{
      ...createStationDiscoveryDependencies({connectionString:process.env.NEON_STATION_DATABASE_URL,createRequestId:randomUUID}),
      signingKeyHex:process.env.TINDIO_OPERATOR_GRANT_KEY_HEX,enabled:process.env.TINDIO_STATION_OUTAGE_REPLAY_ENABLED === "true",
    });
  } catch { return Response.json({ok:false,reason:"SERVICE_UNAVAILABLE"},{status:503,headers:{"cache-control":"private, no-store"}}); }
}
