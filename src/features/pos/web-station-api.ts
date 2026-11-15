import { POS_OPERATOR_PROTOCOL_VERSION } from "@tindio/contracts/station-operator";

import type { PosDeviceIdentity } from "@/features/offline/offline-store";

export async function stationPost<T>(path: string, identity: PosDeviceIdentity, extra: object = {}): Promise<T> {
  const response = await fetch(`/api/pos/v2/station/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
    body: JSON.stringify({ protocolVersion: POS_OPERATOR_PROTOCOL_VERSION,
      organizationId: identity.organizationId,
      device: { deviceId: identity.deviceId, secret: identity.secret,
        appVersion: identity.appVersion }, ...extra }),
  });
  const result: unknown = await response.json();
  if (!result || typeof result !== "object") throw new Error("SERVICE_UNAVAILABLE");
  return result as T;
}
