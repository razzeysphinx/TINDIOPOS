import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import { POS_OPEN_TICKET_CANCEL_RPC } from "@tindio/contracts/open-ticket-cancel";

import { toOpenTicketCancelRpcArguments } from "./open-ticket-cancel-compatibility.js";
import type { OwnedOpenTicketCancelDependencies } from "./open-ticket-cancel-owned.js";

export type OpenTicketCancelEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: OpenTicketCancelEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }
  return url.toString();
}

export function createOwnedOpenTicketCancelDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedOpenTicketCancelDependencies {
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
    cancelTicket: async (token, organizationId, input) => createDatabaseClient(
      token,
      input.device ? {
        "x-tindio-device-id": input.device.deviceId,
        "x-tindio-device-secret": input.device.secret,
        "x-tindio-app-version": input.device.appVersion,
      } : undefined,
    ).rpc(POS_OPEN_TICKET_CANCEL_RPC, toOpenTicketCancelRpcArguments(organizationId, input)),
  };
}
