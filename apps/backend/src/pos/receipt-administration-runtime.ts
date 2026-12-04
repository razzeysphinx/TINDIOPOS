import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import { POS_RECEIPT_DELIVERY_RPC } from "@tindio/contracts/receipt-delivery";
import { POS_RECEIPT_SETTINGS_RPC } from "@tindio/contracts/receipt-settings";

import {
  toReceiptDeliveryRpcArguments,
  toReceiptSettingsRpcArguments,
} from "./receipt-administration-compatibility.js";
import type { OwnedReceiptAdministrationDependencies } from "./receipt-administration-owned.js";

export type ReceiptAdministrationEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: ReceiptAdministrationEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }
  return url.toString();
}

export function createOwnedReceiptAdministrationDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedReceiptAdministrationDependencies {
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
    updateSettings: async (token, organizationId, input) => createDatabaseClient(token).rpc(
      POS_RECEIPT_SETTINGS_RPC,
      toReceiptSettingsRpcArguments(organizationId, input),
    ),
    queueDelivery: async (token, organizationId, input) => createDatabaseClient(token).rpc(
      POS_RECEIPT_DELIVERY_RPC,
      toReceiptDeliveryRpcArguments(organizationId, input),
    ),
  };
}
