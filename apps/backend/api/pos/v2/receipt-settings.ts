import { randomUUID } from "node:crypto";

import { createOwnedReceiptAdministrationDependencies } from "../../../src/pos/receipt-administration-runtime.js";
import { serveReceiptAdministration } from "../../../src/pos/receipt-administration-service.js";

export async function POST(request: Request): Promise<Response> {
  return serveReceiptAdministration(request, {
    action: "settings",
    mode: process.env.TINDIO_RECEIPT_SETTINGS_MODE,
    upstreamOrigin: process.env.TINDIO_WEB_API_ORIGIN,
    createRequestId: randomUUID,
    createOwnedDependencies: () => createOwnedReceiptAdministrationDependencies({
      environment: {
        ...process.env,
        NEON_DATA_API_URL: process.env.NEON_DATA_API_URL,
      },
    }),
  });
}
