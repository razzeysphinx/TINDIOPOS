import { requireOptionalNativeModule } from "expo";

export type OfflineVerifierCapabilities = {
  androidKeystoreAvailable: boolean;
  hardwareBackedKeyAvailable: boolean;
  trustedTimeAvailable: boolean;
  rollbackResistantCounterAvailable: boolean;
  offlineUnlockAvailable: boolean;
  capability: "OFFLINE_POST_REBOOT_TRUSTED_TIME_V1";
  reason: "CERTIFIED_PROVIDER_UNAVAILABLE" | null;
};

export type OfflineVerifierScope = {
  manifestId: string;
  organizationId: string;
  storeId: string;
  registerId: string;
  deviceId: string;
  employeeId: string;
  verifierId: string;
  policyVersion: number;
  permissionVersion: number;
  revocationCheckpoint: number;
  trustedTimeAttestationId: string;
  trustedTimeMinimumSequence: number;
  expiresAtSec: number;
  manifestSha256: string;
};

export type OfflineManifestExpectedBinding = {
  organizationId: string;
  storeId: string;
  registerId: string;
  deviceId: string;
  employeeId: string;
  verifierId: string;
};

export type OfflinePinResult = {
  ok: boolean;
  reason: "PIN_INVALID" | "PIN_LOCKED" | "OFFLINE_UNLOCK_UNAVAILABLE" | null;
  failedAttempts: number;
  retryAfterSeconds: number;
  trustedTimeSec: number | null;
  trustedSequence: number | null;
};

export type SignedOfflinePinResult = OfflinePinResult & {
  claimsJson: string | null;
};

export type OfflineTrustedTimeProof = {
  attestationId: string;
  trustedTimeSec: number;
  trustedSequence: number;
};

type NativeOfflineVerifier = {
  beginOutageRequestAsync(): Promise<string>;
  installOutagePermitAsync(token: string, key: string, keyId: string, workspace: string): Promise<string>;
  readOutageAcceptanceAsync(permitId: string): Promise<{ permitId: string; processNonce: string; elapsedMs: number; claimsJson: string }>;
  invalidateOutagePermit(): void;
  getSecurityCapabilitiesAsync(): Promise<OfflineVerifierCapabilities>;
  prepareVerifierAsync(scope: OfflineVerifierScope, pin: string): Promise<void>;
  prepareSignedManifestVerifierAsync(
    manifest: string,
    publicKeySpkiBase64: string,
    expectedKeyId: string,
    expected: OfflineManifestExpectedBinding,
    pin: string,
  ): Promise<OfflineVerifierScope>;
  verifyPinAsync(scope: OfflineVerifierScope, pin: string): Promise<OfflinePinResult>;
  consumeTrustedTimeProofAsync(scope: OfflineVerifierScope): Promise<OfflineTrustedTimeProof>;
  verifySignedManifestPinAsync(
    manifest: string,
    publicKeySpkiBase64: string,
    expectedKeyId: string,
    expected: OfflineManifestExpectedBinding,
    pin: string,
  ): Promise<SignedOfflinePinResult>;
  deleteVerifierAsync(verifierId: string): Promise<void>;
};

const nativeModule = requireOptionalNativeModule<NativeOfflineVerifier>(
  "TindioOfflineVerifier",
);

export async function beginStationOutageRequest() {
  if (!nativeModule?.beginOutageRequestAsync) throw new Error("OUTAGE_AUTHORITY_UNAVAILABLE");
  return nativeModule.beginOutageRequestAsync();
}
export async function installStationOutagePermit(token: string, key: string, keyId: string, workspace: string) {
  if (!nativeModule?.installOutagePermitAsync) throw new Error("OUTAGE_AUTHORITY_UNAVAILABLE");
  return nativeModule.installOutagePermitAsync(token, key, keyId, workspace);
}
export async function readStationOutageAcceptance(permitId: string) {
  if (!nativeModule?.readOutageAcceptanceAsync) throw new Error("OUTAGE_AUTHORITY_UNAVAILABLE");
  return nativeModule.readOutageAcceptanceAsync(permitId);
}
export function invalidateStationOutagePermit() { nativeModule?.invalidateOutagePermit?.(); }

const unavailable: OfflineVerifierCapabilities = {
  androidKeystoreAvailable: false,
  hardwareBackedKeyAvailable: false,
  trustedTimeAvailable: false,
  rollbackResistantCounterAvailable: false,
  offlineUnlockAvailable: false,
  capability: "OFFLINE_POST_REBOOT_TRUSTED_TIME_V1",
  reason: "CERTIFIED_PROVIDER_UNAVAILABLE",
};

export async function getOfflineVerifierCapabilities(): Promise<OfflineVerifierCapabilities> {
  if (!nativeModule) return unavailable;
  try { return await nativeModule.getSecurityCapabilitiesAsync(); }
  catch { return unavailable; }
}

export async function prepareOfflineVerifier(scope: OfflineVerifierScope, pin: string) {
  if (!nativeModule) throw new Error("OFFLINE_UNLOCK_UNAVAILABLE");
  return nativeModule.prepareVerifierAsync(scope, pin);
}

export async function prepareSignedOfflineVerifier(
  manifest: string,
  publicKeySpkiBase64: string,
  expectedKeyId: string,
  expected: OfflineManifestExpectedBinding,
  pin: string,
) {
  if (!nativeModule) throw new Error("OFFLINE_UNLOCK_UNAVAILABLE");
  return nativeModule.prepareSignedManifestVerifierAsync(
    manifest, publicKeySpkiBase64, expectedKeyId, expected, pin,
  );
}

export async function verifyOfflinePin(scope: OfflineVerifierScope, pin: string) {
  if (!nativeModule) return { ok: false, reason: "OFFLINE_UNLOCK_UNAVAILABLE",
    failedAttempts: 0, retryAfterSeconds: 0,
    trustedTimeSec: null, trustedSequence: null } satisfies OfflinePinResult;
  try { return await nativeModule.verifyPinAsync(scope, pin); }
  catch { return { ok: false, reason: "OFFLINE_UNLOCK_UNAVAILABLE",
    failedAttempts: 0, retryAfterSeconds: 0,
    trustedTimeSec: null, trustedSequence: null } satisfies OfflinePinResult; }
}

export async function verifySignedOfflinePin(
  manifest: string,
  publicKeySpkiBase64: string,
  expectedKeyId: string,
  expected: OfflineManifestExpectedBinding,
  pin: string,
): Promise<SignedOfflinePinResult> {
  if (!nativeModule) return { ok: false, reason: "OFFLINE_UNLOCK_UNAVAILABLE",
    failedAttempts: 0, retryAfterSeconds: 0,
    trustedTimeSec: null, trustedSequence: null, claimsJson: null };
  try {
    return await nativeModule.verifySignedManifestPinAsync(
      manifest, publicKeySpkiBase64, expectedKeyId, expected, pin,
    );
  } catch {
    return { ok: false, reason: "OFFLINE_UNLOCK_UNAVAILABLE",
      failedAttempts: 0, retryAfterSeconds: 0,
      trustedTimeSec: null, trustedSequence: null, claimsJson: null };
  }
}

export async function consumeOfflineTrustedTimeProof(
  scope: OfflineVerifierScope,
): Promise<OfflineTrustedTimeProof> {
  if (!nativeModule) throw new Error("OFFLINE_UNLOCK_UNAVAILABLE");
  return nativeModule.consumeTrustedTimeProofAsync(scope);
}

export async function deleteOfflineVerifier(verifierId: string) {
  if (nativeModule) await nativeModule.deleteVerifierAsync(verifierId);
}
