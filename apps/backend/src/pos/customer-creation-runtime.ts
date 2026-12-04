import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import {
  POS_CUSTOMER_CREATION_SELECT,
  POS_CUSTOMER_CREATION_TABLE,
} from "@tindio/contracts/customer-creation";

import type { OwnedCustomerCreationDependencies } from "./customer-creation-owned.js";

export type CustomerCreationEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: CustomerCreationEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }
  return url.toString();
}

export function createOwnedCustomerCreationDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedCustomerCreationDependencies {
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
    createCustomer: async (token, organizationId, input) => createDatabaseClient(token)
      .from(POS_CUSTOMER_CREATION_TABLE)
      .insert({
        organization_id: organizationId,
        full_name: input.fullName,
        email: input.email || null,
        phone: input.phone || null,
        address: input.address || null,
        birthday: input.birthday || null,
        notes: input.notes || null,
        loyalty_card_code: input.loyaltyCardCode || undefined,
      })
      .select(POS_CUSTOMER_CREATION_SELECT)
      .single(),
  };
}
