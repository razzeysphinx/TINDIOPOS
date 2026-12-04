export const NEON_MOBILE_AUTH_COOKIE_KEY =
  "tindio.auth.neon.session-cookie.v1";

export function supabaseMobileAuthStorageKey(supabaseUrl: string) {
  return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
}

// Migration metadata only: never instantiate or refresh the retired provider.
export const SUPABASE_MOBILE_AUTH_STORAGE_KEY =
  process.env.EXPO_PUBLIC_TINDIO_LEGACY_AUTH_STORAGE_KEY?.trim()
    || "tindio.auth.supabase.legacy.v1";
