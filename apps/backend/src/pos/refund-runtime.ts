import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import { POS_REFUND_RPC } from "@tindio/contracts/refund";

import { toRefundRpcArguments } from "./refund-compatibility.js";
import type { OwnedRefundDependencies } from "./refund-owned.js";

export type RefundEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: RefundEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }
  return url.toString();
}

export function createOwnedRefundDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedRefundDependencies {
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
    loadReceiptDetail: async (token, organizationId, receiptId) => createDatabaseClient(token).rpc(
      "get_pos_receipt_detail",
      {
        target_organization_id: organizationId,
        target_receipt_id: receiptId,
      },
    ),
    refund: async (token, organizationId, input) => createDatabaseClient(token).rpc(
      POS_REFUND_RPC,
      toRefundRpcArguments(organizationId, input),
    ),
  };
}
