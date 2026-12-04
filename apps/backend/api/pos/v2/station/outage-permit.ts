import { randomUUID } from "node:crypto";
import { handleOwnedStationOutageIssue } from "../../../../src/pos/station-outage-owned.js";
import { createStationDiscoveryDependencies } from "../../../../src/pos/station-discovery-runtime.js";

export async function POST(request: Request) {
  try {
    return await handleOwnedStationOutageIssue(request, {
      ...createStationDiscoveryDependencies({ connectionString: process.env.NEON_STATION_DATABASE_URL, createRequestId: randomUUID }),
      enabled: process.env.TINDIO_STATION_OUTAGE_ENABLED === "true",
      signingKeyHex: process.env.TINDIO_OPERATOR_GRANT_KEY_HEX,
      outagePrivateKeyPem: process.env.TINDIO_OUTAGE_PRIVATE_KEY_PEM,
      outageKeyId: process.env.TINDIO_OUTAGE_KEY_ID,
      createPermitId: randomUUID,
    });
  } catch {
    return Response.json({ ok: false, reason: "SERVICE_UNAVAILABLE" }, {
      status: 503, headers: { "cache-control": "private, no-store" },
    });
  }
}
