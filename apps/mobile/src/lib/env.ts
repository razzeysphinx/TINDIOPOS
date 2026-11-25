const tindioApiUrl =
  process.env
    .EXPO_PUBLIC_TINDIO_API_URL
    ?.trim();

const supabaseUrl =
  process.env
    .EXPO_PUBLIC_SUPABASE_URL
    ?.trim();

const supabasePublishableKey =
  process.env
    .EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ?.trim();

const authProvider =
  process.env
    .EXPO_PUBLIC_TINDIO_AUTH_PROVIDER
    ?.trim();

const authProofMode =
  process.env
    .EXPO_PUBLIC_TINDIO_AUTH_PROOF_MODE
    ?.trim();

const authCutoverMode =
  process.env
    .EXPO_PUBLIC_TINDIO_AUTH_CUTOVER_MODE
    ?.trim();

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

if (
  usesNeonAuth
    ? (!neonAuthBaseUrl || !(authOrigin ?? authProofOrigin))
    : (!supabaseUrl || !supabasePublishableKey)
) {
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
  stationAccessEnabled: process.env.EXPO_PUBLIC_TINDIO_STATION_ACCESS_ENABLED === "true",
  tindioApiUrl:
    normalizedUrl(
      tindioApiUrl,
      "EXPO_PUBLIC_TINDIO_API_URL",
    ),

  supabaseUrl:
    supabaseUrl
      ? normalizedUrl(
          supabaseUrl,
          "EXPO_PUBLIC_SUPABASE_URL",
        )
      : null,

  supabasePublishableKey,

  authProvider,

  authProofMode,

  authCutoverMode,

  neonAuthBaseUrl,

  authProofOrigin,

  authOrigin,

  offlineManifestKeyId,

  offlineManifestPublicKeySpkiBase64,
} as const;
