import { CompactSign, compactVerify, importPKCS8, importSPKI } from "jose";
import {
  STATION_OUTAGE_MAX_BYTES, STATION_OUTAGE_PERMIT_TYPE,
  stationOutagePermitSchema, stationOutageBindingMatches,
  type StationOutagePermit, type StationOutageBinding,
} from "@tindio/contracts/station-outage";

const algorithm = "EdDSA";
const validKeyId = (value: string) => value.length > 0 && value.length <= 128 && value.trim() === value;

// Signing is intentionally separate from canonical authorization/permit issuance.
export async function signStationOutagePermit(
  value: StationOutagePermit, privateKeyPem: string, keyId: string,
): Promise<string> {
  const permit = stationOutagePermitSchema.parse(value);
  if (!validKeyId(keyId)) throw new Error("Invalid outage signing key identity.");
  const payload = new TextEncoder().encode(JSON.stringify(permit));
  if (payload.byteLength > STATION_OUTAGE_MAX_BYTES) throw new Error("Outage permit is too large.");
  const key = await importPKCS8(privateKeyPem, algorithm);
  const signed = await new CompactSign(payload)
    .setProtectedHeader({ alg: algorithm, typ: STATION_OUTAGE_PERMIT_TYPE, kid: keyId })
    .sign(key);
  if (signed.length > STATION_OUTAGE_MAX_BYTES) throw new Error("Outage permit is too large.");
  return signed;
}

// atSec must come from the caller's validated online/monotonic anchor, never a
// restored wall-clock timestamp. This does not establish native clock trust.
export async function verifyStationOutagePermit(
  signed: string, publicKeyPem: string, keyId: string,
  expected: StationOutageBinding, atSec: number,
): Promise<StationOutagePermit | null> {
  if (!signed || signed.length > STATION_OUTAGE_MAX_BYTES || !validKeyId(keyId)
    || !Number.isSafeInteger(atSec) || atSec < 0) return null;
  try {
    const key = await importSPKI(publicKeyPem, algorithm);
    const { payload, protectedHeader } = await compactVerify(signed, key, { algorithms: [algorithm] });
    if (protectedHeader.typ !== STATION_OUTAGE_PERMIT_TYPE || protectedHeader.kid !== keyId) return null;
    const parsed = stationOutagePermitSchema.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payload)));
    if (!parsed.success || !stationOutageBindingMatches(parsed.data, expected)
      || atSec < parsed.data.issuedAtSec || atSec >= parsed.data.expiresAtSec) return null;
    return parsed.data;
  } catch {
    return null;
  }
}
