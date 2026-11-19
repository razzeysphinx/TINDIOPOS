import type { StationGrant } from "./station-api";
import { secureStorage } from "../../lib/secure-storage";

const key = (deviceId: string) => `tindio.pos.operator-grant.${deviceId}`;

export async function readStationGrant(deviceId: string): Promise<StationGrant | null> {
  const raw = await secureStorage.getItem(key(deviceId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as StationGrant;
    return value.grant && value.sessionId && value.operator && Date.parse(value.expiresAt) > Date.now()
      ? value : null;
  } catch { return null; }
}
export async function writeStationGrant(deviceId: string, grant: StationGrant) {
  await secureStorage.setItem(key(deviceId), JSON.stringify(grant));
}
export async function clearStationGrant(deviceId: string) {
  await secureStorage.removeItem(key(deviceId));
}
