import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";

import {
  STOCK_OPERATION_RPCS,
  stockOperationRpcArguments,
  type OwnedStockOperationsDependencies,
} from "./stock-operations-owned.js";

export type StockOperationsEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: StockOperationsEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  return url.toString();
}

export function createOwnedStockOperationsDependencies({ environment, fetchImpl = fetch }: RuntimeOptions): OwnedStockOperationsDependencies {
  const neonDataApiUrl = requiredHttpUrl("NEON_DATA_API_URL", environment.NEON_DATA_API_URL);
  const verifyClaims = createBackendClaimsVerifier({ environment, fetchImpl });
  const database = (token: string) => new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
    global: { fetch: fetchWithToken(async () => token, fetchImpl) },
  } });
  return {
    verifyClaims,
    loadCore: async (token, organizationId) => database(token).rpc("get_pos_bootstrap_core_v2", organizationId ? { target_organization_id: organizationId } : {}),
    validateCart: async (token, organizationId, input) => database(token).rpc(STOCK_OPERATION_RPCS.validateCart, stockOperationRpcArguments.validateCart(organizationId, input)),
    receiveRequest: async (token, organizationId, input) => database(token).rpc(STOCK_OPERATION_RPCS.receiveRequest, stockOperationRpcArguments.receiveRequest(organizationId, input)),
  };
}
