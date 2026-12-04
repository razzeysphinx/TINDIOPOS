import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import { POS_SALE_EXCHANGE_RPC } from "@tindio/contracts/sale-exchange";

import { toSaleExchangeRpcArguments } from "./sale-exchange-compatibility.js";
import type { OwnedSaleExchangeDependencies } from "./sale-exchange-owned.js";

export type SaleExchangeEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: SaleExchangeEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }
  return url.toString();
}

export function createOwnedSaleExchangeDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedSaleExchangeDependencies {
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
    link: async (token, organizationId, input) => createDatabaseClient(token).rpc(
      POS_SALE_EXCHANGE_RPC,
      toSaleExchangeRpcArguments(organizationId, input),
    ),
  };
}
