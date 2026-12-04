import "server-only";
import { NeonPostgrestClient } from "@neondatabase/postgrest-js";
import { getDatabaseEnvironment } from "@/lib/database/env";
import type { Database } from "@/lib/database/database.types";

export function createPosV2DatabaseClient(
  accessToken: string | null,
  options: { headers?: Record<string, string> } = {},
) {
  const headers = Object.fromEntries(Object.entries(options.headers ?? {})
    .filter(([name]) => name.toLowerCase() !== "authorization"));
  if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
  return new NeonPostgrestClient<Database>({
    dataApiUrl: getDatabaseEnvironment().NEON_DATA_API_URL,
    options: { global: { headers, fetch: (input, init) => fetch(input, init) } },
  });
}

function isIdentityUnmapped(
  payload: unknown,
) {
  if (
    typeof payload !== "object"
    || payload === null
    || Array.isArray(payload)
    || !("reason" in payload)
  ) {
    return false;
  }

  return payload.reason === "IDENTITY_UNMAPPED";
}

export async function retryPosV2IdentityUnmapped<
  Result extends {
    data: unknown;
    error: unknown;
  },
>(
  request: () => PromiseLike<Result>,
): Promise<Result> {
  const first =
    await request();

  if (
    first.error
    || !isIdentityUnmapped(first.data)
  ) {
    return first;
  }

  return request();
}
