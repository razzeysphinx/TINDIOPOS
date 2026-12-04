import {assertLegacyDeliveryResolved} from "@/features/offline/browser-custody";
import {readStationResponse,createStationConnectionMonitor,isStationAccessDenial} from "@tindio/contracts/station-connectivity";
import { POS_OPERATOR_PROTOCOL_VERSION } from "@tindio/contracts/station-operator";

import type { PosDeviceIdentity } from "@/features/offline/offline-store";

export const stationConnection=createStationConnectionMonitor();

export async function stationPost<T>(path: string, identity: PosDeviceIdentity, extra: object = {}): Promise<T> {
  if(["checkout/cash","shifts/open","shifts/close"].includes(path)||(path==="operations"&&(extra as {operation?:{action?:string}}).operation?.action==="pay-in"))await assertLegacyDeliveryResolved();
  let result: {response:Response;body:unknown};
  try {
    result=await readStationResponse(fetch,`/api/pos/v2/station/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
    body: JSON.stringify({ protocolVersion: POS_OPERATOR_PROTOCOL_VERSION,
      organizationId: identity.organizationId,
      device: { deviceId: identity.deviceId, secret: identity.secret,
        appVersion: identity.appVersion }, ...extra }),
    });
  } catch(error) {
    if(path!=="operator/lock")stationConnection.report({organizationId:identity.organizationId,deviceId:identity.deviceId,kind:"CONNECTION_LOST"});
    throw error;
  }
  if(path!=="operator/lock"&&"reason" in (result.body as object) && isStationAccessDenial((result.body as {reason:unknown}).reason)) {
    stationConnection.report({organizationId:identity.organizationId,deviceId:identity.deviceId,kind:"ACCESS_CHANGED"});
  }
  return result.body as T;
}
