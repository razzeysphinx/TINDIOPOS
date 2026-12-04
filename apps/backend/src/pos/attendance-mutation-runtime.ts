import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import {
  POS_ATTENDANCE_CLOCK_IN_RPC,
  POS_ATTENDANCE_CLOCK_OUT_RPC,
} from "@tindio/contracts/attendance-mutation";

import {
  toClockInRpcArguments,
  toClockOutRpcArguments,
} from "./attendance-mutation-compatibility.js";
import type { OwnedAttendanceMutationDependencies } from "./attendance-mutation-owned.js";

export type AttendanceMutationEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: AttendanceMutationEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }
  return url.toString();
}

export function createOwnedAttendanceMutationDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedAttendanceMutationDependencies {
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
    clockIn: async (token, organizationId, input) => createDatabaseClient(token).rpc(
      POS_ATTENDANCE_CLOCK_IN_RPC,
      toClockInRpcArguments(organizationId, input),
    ),
    clockOut: async (token, organizationId, input) => createDatabaseClient(token).rpc(
      POS_ATTENDANCE_CLOCK_OUT_RPC,
      toClockOutRpcArguments(organizationId, input),
    ),
  };
}
