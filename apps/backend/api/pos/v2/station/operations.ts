import { randomUUID } from "node:crypto";
import { handleOwnedStationOperations } from "../../../../src/pos/station-operations-owned.js";
import { createStationOperationsDependencies } from "../../../../src/pos/station-discovery-runtime.js";
export async function POST(request: Request) {
    try {
        return await handleOwnedStationOperations(request, createStationOperationsDependencies({ connectionString: process.env.NEON_STATION_DATABASE_URL,
            signingKeyHex: process.env.TINDIO_OPERATOR_GRANT_KEY_HEX, enabled: process.env.TINDIO_STATION_OPERATIONS_ENABLED === "true", createRequestId: randomUUID }));
    }
    catch {
        return Response.json({ ok: false, reason: "SERVICE_UNAVAILABLE" }, { status: 503, headers: { "cache-control": "private, no-store" } });
    }
}
