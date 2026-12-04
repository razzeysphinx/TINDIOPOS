import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";

import type { OwnedApprovalControlDependencies } from "./approval-control-owned.js";

export type ApprovalControlEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: ApprovalControlEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  return url.toString();
}

export function createOwnedApprovalControlDependencies({ environment, fetchImpl = fetch }: RuntimeOptions): OwnedApprovalControlDependencies {
  const neonDataApiUrl = requiredHttpUrl("NEON_DATA_API_URL", environment.NEON_DATA_API_URL);
  const verifyClaims = createBackendClaimsVerifier({ environment, fetchImpl });
  const database = (token: string) => new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
    global: { fetch: fetchWithToken(async () => token, fetchImpl) },
  } });
  return {
    verifyClaims,
    loadCore: async (token, organizationId) => database(token).rpc("get_pos_bootstrap_core_v2", organizationId ? { target_organization_id: organizationId } : {}),
    rpc: async (token, name, args) => database(token).rpc(name, args),
    loadStatus: async (token, organizationId, approvalRequestId) => database(token)
      .from("approval_requests")
      .select("status, expires_at")
      .eq("organization_id", organizationId)
      .eq("id", approvalRequestId)
      .maybeSingle(),
  };
}
