import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import type { PosDeviceCredential } from "@tindio/contracts/device";

import type { OwnedShiftControlDependencies } from "./shift-control-owned.js";

export type ShiftControlEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: ShiftControlEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  return url.toString();
}

export function createOwnedShiftControlDependencies({ environment, fetchImpl = fetch }: RuntimeOptions): OwnedShiftControlDependencies {
  const neonDataApiUrl = requiredHttpUrl("NEON_DATA_API_URL", environment.NEON_DATA_API_URL);
  const verifyClaims = createBackendClaimsVerifier({ environment, fetchImpl });
  const database = (token: string, device?: PosDeviceCredential | null) => new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
    global: { fetch: fetchWithToken(async () => token, fetchImpl), headers: device ? {
      "x-tindio-device-id": device.deviceId,
      "x-tindio-device-secret": device.secret,
      "x-tindio-app-version": device.appVersion,
    } : undefined },
  } });
  return {
    verifyClaims,
    loadCore: async (token, organizationId) => database(token).rpc("get_pos_bootstrap_core_v2", organizationId ? { target_organization_id: organizationId } : {}),
    rpc: async (token, name, args, device) => database(token, device).rpc(name, args),
  };
}
