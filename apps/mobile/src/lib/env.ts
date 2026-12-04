const tindioApiUrl =
  process.env
    .EXPO_PUBLIC_TINDIO_API_URL
    ?.trim();

const authProvider =
  process.env
    .EXPO_PUBLIC_TINDIO_AUTH_PROVIDER
    ?.trim() || "neon";

const authProofMode =
  process.env
    .EXPO_PUBLIC_TINDIO_AUTH_PROOF_MODE
    ?.trim();

const authCutoverMode =
  process.env
    .EXPO_PUBLIC_TINDIO_AUTH_CUTOVER_MODE
    ?.trim() || "enabled";

const neonAuthBaseUrl =
  process.env
    .EXPO_PUBLIC_NEON_AUTH_BASE_URL
    ?.trim();

const authProofOrigin =
  process.env
    .EXPO_PUBLIC_TINDIO_AUTH_PROOF_ORIGIN
    ?.trim();

const authOrigin =
  process.env
    .EXPO_PUBLIC_TINDIO_AUTH_ORIGIN
    ?.trim();

const offlineManifestKeyId =
  process.env.EXPO_PUBLIC_TINDIO_OFFLINE_MANIFEST_KEY_ID?.trim();

const offlineManifestPublicKeySpkiBase64 =
  process.env.EXPO_PUBLIC_TINDIO_OFFLINE_MANIFEST_PUBLIC_KEY_SPKI_BASE64?.trim();

const usesNeonAuth = authProvider === "neon"
  && (authCutoverMode === "enabled" || authProofMode === "local");

if (!tindioApiUrl) {
  throw new Error(
    "TINDIO Mobile public environment is incomplete.",
  );
}

if (authProvider !== "neon") {
  throw new Error("TINDIO Mobile supports only Neon Auth.");
}

if (!neonAuthBaseUrl || !(authOrigin ?? authProofOrigin)) {
  throw new Error("TINDIO Mobile Auth environment is incomplete.");
}

const isProductionBuild =
  process.env.EAS_BUILD_PROFILE
  === "production";

function normalizedUrl(
  value: string,
  name: string,
) {
  const url =
    new URL(value);

  if (
    isProductionBuild
    && url.protocol !== "https:"
  ) {
    throw new Error(
      `${name} must use HTTPS in production.`,
    );
  }

  return value.replace(
    /\/+$/,
    "",
  );
}

export const mobileEnvironment = {
  stationOutageEnabled: process.env.EXPO_PUBLIC_TINDIO_STATION_OUTAGE_ENABLED === "true",
  outageKeyId: process.env.EXPO_PUBLIC_TINDIO_OUTAGE_KEY_ID?.trim(),
  outagePublicKeySpkiBase64: process.env.EXPO_PUBLIC_TINDIO_OUTAGE_PUBLIC_KEY_SPKI_BASE64?.trim(),
  accountOnboardingEnabled: process.env.EXPO_PUBLIC_TINDIO_ACCOUNT_ONBOARDING_ENABLED === "true",
  ownerAccessEnabled: process.env.EXPO_PUBLIC_TINDIO_OWNER_ACCESS_ENABLED === "true",
  emailCodeSignInEnabled: usesNeonAuth && process.env.EXPO_PUBLIC_TINDIO_EMAIL_CODE_SIGN_IN_ENABLED === "true",
  stationOfflineWorkspaceEnabled:process.env.EXPO_PUBLIC_TINDIO_STATION_OFFLINE_WORKSPACE_ENABLED==="true",
  iosStationAccessEnabled: process.env.EXPO_PUBLIC_TINDIO_IOS_STATION_ACCESS_ENABLED === "true",
  stationAccessEnabled: process.env.EXPO_PUBLIC_TINDIO_STATION_ACCESS_ENABLED === "true",
  tindioApiUrl:
    normalizedUrl(
      tindioApiUrl,
      "EXPO_PUBLIC_TINDIO_API_URL",
    ),

  authProvider,

  authProofMode,

  authCutoverMode,

  neonAuthBaseUrl,

  authProofOrigin,

  authOrigin,

  offlineManifestKeyId,

  offlineManifestPublicKeySpkiBase64,
} as const;
