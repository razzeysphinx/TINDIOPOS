import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import { POS_TRANSFER_RECEIPT_RPC } from "@tindio/contracts/transfer-receipt";

import { toTransferReceiptRpcArguments } from "./transfer-receipt-compatibility.js";
import type { OwnedTransferReceiptDependencies } from "./transfer-receipt-owned.js";

export type TransferReceiptEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: TransferReceiptEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }
  return url.toString();
}

export function createOwnedTransferReceiptDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedTransferReceiptDependencies {
  const neonDataApiUrl = requiredHttpUrl("NEON_DATA_API_URL", environment.NEON_DATA_API_URL);

  const verifyClaims = createBackendClaimsVerifier({ environment, fetchImpl });
  const createDatabaseClient = (token: string) => new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
    global: { fetch: fetchWithToken(async () => token, fetchImpl) },
  } });

  return {
    verifyClaims,
    loadCore: async (token, organizationId) => createDatabaseClient(token).rpc(
      "get_pos_bootstrap_core_v2",
      organizationId ? { target_organization_id: organizationId } : {},
    ),
    receive: async (token, organizationId, input) => createDatabaseClient(token).rpc(
      POS_TRANSFER_RECEIPT_RPC,
      toTransferReceiptRpcArguments(organizationId, input),
    ),
  };
}
