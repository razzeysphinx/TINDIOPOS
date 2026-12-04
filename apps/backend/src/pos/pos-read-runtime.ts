import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";

import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";

export type PosReadEnvironment = BackendAuthEnvironment & {
  TINDIO_AUTH_PROVIDER?: string;
  NEON_DATA_API_URL?: string;
};

type PosReadRuntimeOptions = {
  environment: PosReadEnvironment;
  fetchImpl?: typeof fetch;
};

export type PosReadRpcName =
  | "account_access_v1"
  | "get_pos_bootstrap_core_v2"
  | "get_pos_reference_bundle_v2"
  | "get_pos_catalog_v2"
  | "get_pos_modifiers_v2"
  | "search_pos_customers"
  | "get_pos_receipt_history"
  | "get_pos_receipt_detail"
  | "get_attendance_employees"
  | "get_pos_live_state_v2";

export type PosReadRpcArguments = Record<
  string,
  string | number | null | undefined
>;

export type PosReadRpcResult = {
  data: unknown;
  error: unknown;
};

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`${name} is required`);
  }

  const url = new URL(value);

  if (
    !["http:", "https:"].includes(url.protocol)
    || url.username
    || url.password
  ) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }

  return url.toString();
}

export function createPosReadRuntime({
  environment,
  fetchImpl = fetch,
}: PosReadRuntimeOptions) {
  const neonDataApiUrl = requiredHttpUrl(
    "NEON_DATA_API_URL",
    environment.NEON_DATA_API_URL,
  );


  const verifyClaims = createBackendClaimsVerifier({
    environment,
    fetchImpl,
  });

  const createDatabaseClient = (token: string) => new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
      global: {
        fetch: fetchWithToken(async () => token, fetchImpl),
      },
    } });

  return {
    verifyClaims,
    findOpenShift: async (
      token: string,
      organizationId: string,
      storeId: string,
      employeeId: string,
    ): Promise<PosReadRpcResult> =>
      createDatabaseClient(token)
        .from("shifts")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("store_id", storeId)
        .eq("opened_by_employee_id", employeeId)
        .eq("status", "open")
        .maybeSingle(),
    callRpc: async (
      token: string,
      name: PosReadRpcName,
      args: PosReadRpcArguments,
    ): Promise<PosReadRpcResult> => {
      const database = createDatabaseClient(token);

      return database.rpc(name, args);
    },
  };
}
