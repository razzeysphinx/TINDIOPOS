import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import {
  POS_CHECKOUT_RPC,
  POS_CHECKOUT_STOCK_WARNING_RPC,
} from "@tindio/contracts/checkout";

import { toCheckoutRpcArguments } from "./checkout-compatibility.js";
import type { OwnedCheckoutDependencies } from "./checkout-owned.js";

export type CheckoutEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: CheckoutEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }
  return url.toString();
}

export function createOwnedCheckoutDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedCheckoutDependencies {
  const neonDataApiUrl = requiredHttpUrl("NEON_DATA_API_URL", environment.NEON_DATA_API_URL);

  const verifyClaims = createBackendClaimsVerifier({ environment, fetchImpl });
  const createDatabaseClient = (token: string, headers?: Record<string, string>) =>
    new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
      global: { fetch: fetchWithToken(async () => token, fetchImpl), headers },
    } });

  return {
    verifyClaims,
    loadCore: async (token, organizationId) => createDatabaseClient(token).rpc(
      "get_pos_bootstrap_core_v2",
      organizationId ? { target_organization_id: organizationId } : {},
    ),
    checkout: async (token, organizationId, input, device) => createDatabaseClient(
      token,
      device ? {
        "x-tindio-device-id": device.deviceId,
        "x-tindio-device-secret": device.secret,
        "x-tindio-app-version": device.appVersion,
      } : undefined,
    ).rpc(input.discountApproval?'checkout_advanced_sale_v2':POS_CHECKOUT_RPC, {...toCheckoutRpcArguments(organizationId, input),...(input.discountApproval?{target_approval_request_id:input.discountApproval.requestId,target_expected_total_minor:input.discountApproval.expectedTotalMinor}:{})}),
    loadStockWarning: async (token, organizationId, storeId, saleId) =>
      createDatabaseClient(token).rpc(POS_CHECKOUT_STOCK_WARNING_RPC, {
        target_organization_id: organizationId,
        target_store_id: storeId,
        target_sale_id: saleId,
      }),
  };
}
