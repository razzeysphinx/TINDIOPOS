import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import type { AccessPolicyDependencies } from "./access-policy-owned.js";

type Environment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
function httpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  return url.toString();
}
export function createAccessPolicyDependencies(
  environment: Environment, fetchImpl: typeof fetch = fetch,
): AccessPolicyDependencies {
  const neonDataApiUrl = httpUrl("NEON_DATA_API_URL", environment.NEON_DATA_API_URL);
  const verifyClaims = createBackendClaimsVerifier({ environment, fetchImpl });
  return {
    verifyClaims,
    rpc: async (token, name, args) => new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
      global: { fetch: fetchWithToken(async () => token, fetchImpl) },
    } }).rpc(name, args),
  };
}
