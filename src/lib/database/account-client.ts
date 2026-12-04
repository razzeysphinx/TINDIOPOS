import "server-only";
import { NeonPostgrestClient } from "@neondatabase/postgrest-js";
import { getNativeAccountRuntime } from "@tindio/backend/account";
import { getNeonReadOnlyToken } from "@/lib/auth/neon-read-only-token";
import type { Database } from "@/lib/database/database.types";

export function createAccountDatabaseClient(token: string) {
  const runtime = getNativeAccountRuntime(process.env);
  return new NeonPostgrestClient<Database>({ dataApiUrl: runtime.dataApiUrl,
    options: { global: { fetch: runtime.fetchForToken(token) } } });
}

export async function createAccountClient() {
  const token = await getNeonReadOnlyToken();
  if (!token) throw new Error("A verified Neon session is required.");
  return createAccountDatabaseClient(token);
}
