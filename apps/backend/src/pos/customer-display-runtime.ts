import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import { CUSTOMER_DISPLAY_UPDATE_RPC } from "@tindio/contracts/customer-display";

import type { OwnedCustomerDisplayDependencies } from "./customer-display-owned.js";

export type CustomerDisplayEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};

type RuntimeOptions = {
  environment: CustomerDisplayEnvironment;
  fetchImpl?: typeof fetch;
};

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);

  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol)
    || url.username
    || url.password
  ) throw new Error(`${name} must be an HTTP(S) URL without credentials`);

  return url.toString();
}

export function createOwnedCustomerDisplayDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedCustomerDisplayDependencies {
  const neonDataApiUrl = requiredHttpUrl(
    "NEON_DATA_API_URL",
    environment.NEON_DATA_API_URL,
  );

  const verifyClaims = createBackendClaimsVerifier({ environment, fetchImpl });
  const createDatabaseClient = (token: string) => new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
      global: { fetch: fetchWithToken(async () => token, fetchImpl) },
    } });

  return {
    verifyClaims,
    loadCore: async (token, organizationId) =>
      createDatabaseClient(token).rpc(
        "get_pos_bootstrap_core_v2",
        organizationId ? { target_organization_id: organizationId } : {},
      ),
    updateDisplay: async (token, organizationId, update) =>
      createDatabaseClient(token).rpc(CUSTOMER_DISPLAY_UPDATE_RPC, {
        target_organization_id: organizationId,
        target_session_id: update.sessionId,
        target_state: update.state,
      }),
  };
}
