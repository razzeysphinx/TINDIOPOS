import pg from "pg";
import { createBackendAuthTokenVerifier, createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { createAccountTransactionRunner } from "./account-transaction.js";
import { createAccountFetch } from "./account-fetch.js";

export type NativeAccountEnvironment = BackendAuthEnvironment & {
  NEON_ACCOUNT_DATABASE_URL?: string;
  NEON_DATA_API_URL?: string;
};

export function nativeAccountConfiguration(environment: NativeAccountEnvironment) {
  try {
    const database = new URL(environment.NEON_ACCOUNT_DATABASE_URL ?? "");
    const auth = new URL(environment.NEON_AUTH_BASE_URL ?? "");
    const dataApi = new URL(environment.NEON_DATA_API_URL ?? "");
    const host = "ep-autumn-grass-b5cnwmz5.c-7.us-east-2.aws.neon.tech";
    if (database.protocol !== "postgresql:" || database.hostname !== host
      || database.username !== "tindio_account_api" || !database.password
      || database.pathname !== "/tindio_r6_recovery" || database.hash
      || database.searchParams.get("sslmode") !== "verify-full"
      || auth.protocol !== "https:" || auth.hostname.replace(".neonauth.", ".") !== host
      || auth.pathname !== "/tindio_r6_recovery/auth" || auth.username || auth.password || auth.search || auth.hash
      || dataApi.protocol !== "https:" || dataApi.hostname.replace(".apirest.", ".") !== host
      || dataApi.pathname !== "/tindio_r6_recovery/rest/v1" || dataApi.username || dataApi.password || dataApi.search || dataApi.hash) {
      throw new Error();
    }
    return { connectionString: database.toString(), dataApiUrl: dataApi.toString() };
  } catch {
    throw new Error("The shared main account database configuration is unavailable.");
  }
}

// Next server bundles must share one connection budget in this process.
const shared = globalThis as typeof globalThis & {
  tindioNativeAccountRuntime?: { key: string; value: ReturnType<typeof createRuntime> };
};
function createRuntime(environment: NativeAccountEnvironment, configuration: ReturnType<typeof nativeAccountConfiguration>) {
  const pool = new pg.Pool({ connectionString: configuration.connectionString, max: 2,
    connectionTimeoutMillis: 10_000, idleTimeoutMillis: 1_000, statement_timeout: 10_000,
    query_timeout: 12_000, allowExitOnIdle: true });
  pool.on("error", () => { console.error("[tindio-account-db] Idle database connection unavailable."); });
  const verifier = createBackendAuthTokenVerifier({ environment });
  const run = createAccountTransactionRunner({ pool, verifier });
  return { dataApiUrl: configuration.dataApiUrl,
    fetchForToken: (token: string) => createAccountFetch({ token, dataApiUrl: configuration.dataApiUrl, run }),
    verifyClaims: createBackendClaimsVerifier({ environment }) };
}

export function getNativeAccountRuntime(environment: NativeAccountEnvironment) {
  const configuration = nativeAccountConfiguration(environment);
  const key = JSON.stringify([configuration, environment.NEON_AUTH_BASE_URL, environment.NEON_AUTH_JWKS_URL]);
  const cached = shared.tindioNativeAccountRuntime;
  if (cached) {
    if (cached.key !== key) throw new Error("Account database configuration changed; restart the server.");
    return cached.value;
  }
  const value = createRuntime(environment, configuration);
  shared.tindioNativeAccountRuntime = { key, value };
  return value;
}
