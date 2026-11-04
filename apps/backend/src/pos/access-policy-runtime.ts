import { createClient } from "@supabase/supabase-js";
import { createNeonDataApiFetch } from "../database/neon-data-api-fetch.js";
import type { AccessPolicyDependencies } from "./access-policy-owned.js";

type Environment = {
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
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
  const supabaseUrl = httpUrl("SUPABASE_URL", environment.SUPABASE_URL);
  const neonDataApiUrl = httpUrl("NEON_DATA_API_URL", environment.NEON_DATA_API_URL);
  const key = environment.SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new Error("SUPABASE_PUBLISHABLE_KEY is required");
  const auth = createClient(supabaseUrl, key, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    global: { fetch: fetchImpl },
  });
  const dataFetch = createNeonDataApiFetch({ supabaseUrl, neonDataApiUrl, fetchImpl });
  return {
    verifyClaims: async (token) => auth.auth.getClaims(token),
    rpc: async (token, name, args) => createClient(supabaseUrl, key, {
      accessToken: async () => token,
      auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
      global: { fetch: dataFetch },
    }).rpc(name, args),
  };
}
