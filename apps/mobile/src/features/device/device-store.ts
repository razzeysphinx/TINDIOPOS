import {posDeviceCredentialSchema} from "@tindio/contracts/device";
import {z} from "zod";
import * as Crypto from "expo-crypto";
import Constants from "expo-constants";
import type { PosDeviceBinding, PosDeviceCredential } from "@tindio/contracts";
import { secureStorage } from "../../lib/secure-storage";
import { getTindioDatabase } from "../../db/database";
export type MobileDeviceIdentity = { organizationId: string; credential: PosDeviceCredential; binding: PosDeviceBinding | null; createdAt: string; lastVerifiedAt: string | null };
const key = (organizationId: string) => `tindio.pos.device.${organizationId}`;
const activeStationKey = "tindio.pos.active-station.organization";
const bytesToHex = (bytes: Uint8Array) => Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
export async function createMobileDeviceCredential(): Promise<PosDeviceCredential> { return { deviceId: Crypto.randomUUID(), secret: bytesToHex(await Crypto.getRandomBytesAsync(32)), appVersion: `android-${Constants.expoConfig?.version ?? "dev"}` }; }
export async function loadMobileDeviceIdentity(organizationId: string) { const raw = await secureStorage.getItem(key(organizationId)); if (!raw) return null; try { const value = JSON.parse(raw) as MobileDeviceIdentity; return value.organizationId === organizationId && value.credential?.deviceId && value.credential?.secret ? value : null; } catch { return null; } }
export async function saveMobileDeviceIdentity(identity: MobileDeviceIdentity) {
  await secureStorage.setItem(key(identity.organizationId), JSON.stringify(identity));
  // Existing installations had no active pointer. Migrate on the first verified save.
  if (!await secureStorage.getItem(activeStationKey)) {
    await secureStorage.setItem(activeStationKey, identity.organizationId);
  }
}
export async function activateMobileDeviceIdentity(identity: MobileDeviceIdentity) {
  await saveMobileDeviceIdentity(identity);
  // Enrollment explicitly selects the station; ordinary validation never changes it.
  await secureStorage.setItem(activeStationKey, identity.organizationId);
}
export async function loadActiveMobileDeviceIdentity() {
  const organizationId = await secureStorage.getItem(activeStationKey);
  if (organizationId) return loadMobileDeviceIdentity(organizationId);
  // Pre-TSO installations stored credentials by organization without an index.
  // Use their cached organization scopes only to locate a credential; bootstrap
  // still validates the device and binding online before any unlock.
  try {
    const rows = await (await getTindioDatabase()).getAllAsync<{ organization_id: string }>(
      "SELECT organization_id FROM business_context_snapshots ORDER BY captured_at DESC");
    for (const row of rows) {
      const identity = await loadMobileDeviceIdentity(row.organization_id);
      if (identity) {
        await secureStorage.setItem(activeStationKey, identity.organizationId);
        return identity;
      }
    }
  } catch { return null; }
  return null;
}

/** Startup distinguishes missing enrollment from unreadable/corrupt saved identity. */
export async function inspectActiveMobileDeviceIdentity():Promise<{kind:"NONE"|"PRESENT"|"UNAVAILABLE";identity:MobileDeviceIdentity|null}> {
  try {
    const pointer=await secureStorage.getItem(activeStationKey);
    const identity=await loadActiveMobileDeviceIdentity();
    if(identity){
      if(!z.uuid().safeParse(identity.organizationId).success || !posDeviceCredentialSchema.safeParse(identity.credential).success)
        return {kind:"UNAVAILABLE",identity:null};
      return {kind:"PRESENT",identity};
    }
    if(pointer)return {kind:"UNAVAILABLE",identity:null};
    // An absent pointer must not turn held station work into a fresh setup path.
    const held=await (await getTindioDatabase()).getFirstAsync<{count:number}>(
      "SELECT (SELECT COUNT(*) FROM station_cash_drafts)+(SELECT COUNT(*) FROM station_cash_checkout_intents WHERE acknowledged_at IS NULL)+(SELECT COUNT(*) FROM station_cash_pay_in_intents WHERE acknowledged_at IS NULL)+(SELECT COUNT(*) FROM station_offline_checkout_intents WHERE acknowledged_at IS NULL) AS count");
    return {kind:held?.count?"UNAVAILABLE":"NONE",identity:null};
  } catch {return {kind:"UNAVAILABLE",identity:null};}
}
