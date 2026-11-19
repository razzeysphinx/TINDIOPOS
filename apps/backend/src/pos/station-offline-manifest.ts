import { CompactSign, compactVerify, importPKCS8, importSPKI } from "jose";

import {
  POS_OFFLINE_TRUSTED_TIME_CAPABILITY,
  posOfflineManifestClaimsSchema,
  type PosOfflineManifestClaims,
} from "@tindio/contracts/station-offline";

const ALGORITHM = "EdDSA";
const TYPE = "tindio-pos-offline-manifest+jws";
const MAX_MANIFEST_SECONDS = 8 * 60 * 60;
const MAX_MANIFEST_BYTES = 32_768;

export type OfflineManifestBinding = Pick<PosOfflineManifestClaims,
  "organizationId" | "storeId" | "registerId" | "deviceId" | "verifierId">;

export type TrustedOfflineTime = {
  capability: typeof POS_OFFLINE_TRUSTED_TIME_CAPABILITY;
  currentTimeLowerBoundSec: number;
  sequence: number;
  attestationId: string;
};

function validLifetime(claims: PosOfflineManifestClaims): boolean {
  return claims.expiresAtSec > claims.issuedAtSec
    && claims.expiresAtSec - claims.issuedAtSec <= MAX_MANIFEST_SECONDS;
}

function exactBinding(claims: PosOfflineManifestClaims, binding: OfflineManifestBinding): boolean {
  return claims.organizationId === binding.organizationId
    && claims.storeId === binding.storeId
    && claims.registerId === binding.registerId
    && claims.deviceId === binding.deviceId
    && claims.verifierId === binding.verifierId;
}

export async function signOfflineManifest(
  value: PosOfflineManifestClaims,
  privateKeyPem: string,
  keyId: string,
): Promise<string> {
  const parsed = posOfflineManifestClaimsSchema.safeParse(value);
  if (!parsed.success || !validLifetime(parsed.data) || !keyId || keyId.length > 128) {
    throw new Error("Invalid offline manifest claims");
  }
  const key = await importPKCS8(privateKeyPem, ALGORITHM);
  const payload = new TextEncoder().encode(JSON.stringify(parsed.data));
  return new CompactSign(payload)
    .setProtectedHeader({ alg: ALGORITHM, typ: TYPE, kid: keyId })
    .sign(key);
}

export async function verifyOfflineManifest(
  manifest: string,
  publicKeyPem: string,
  expectedKeyId: string,
  binding: OfflineManifestBinding,
  trustedTime: TrustedOfflineTime,
): Promise<PosOfflineManifestClaims | null> {
  if (!manifest || manifest.length > MAX_MANIFEST_BYTES
    || trustedTime.capability !== POS_OFFLINE_TRUSTED_TIME_CAPABILITY
    || !Number.isSafeInteger(trustedTime.currentTimeLowerBoundSec)
    || !Number.isSafeInteger(trustedTime.sequence)) return null;
  try {
    const key = await importSPKI(publicKeyPem, ALGORITHM);
    const verified = await compactVerify(manifest, key, { algorithms: [ALGORITHM] });
    if (verified.protectedHeader.typ !== TYPE
      || verified.protectedHeader.kid !== expectedKeyId) return null;
    const decoded: unknown = JSON.parse(new TextDecoder().decode(verified.payload));
    const parsed = posOfflineManifestClaimsSchema.safeParse(decoded);
    if (!parsed.success) return null;
    const claims = parsed.data;
    if (!validLifetime(claims) || !exactBinding(claims, binding)
      || claims.trustedTimeCapability !== trustedTime.capability
      || claims.trustedTimeAttestationId !== trustedTime.attestationId
      || trustedTime.currentTimeLowerBoundSec < claims.issuedAtSec
      || trustedTime.currentTimeLowerBoundSec >= claims.expiresAtSec
      || trustedTime.sequence < claims.trustedTimeMinimumSequence) return null;
    return claims;
  } catch {
    return null;
  }
}
