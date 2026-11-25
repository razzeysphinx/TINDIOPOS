import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import { supabaseMobileAuthStorageKey } from "../features/session/auth-storage-keys";
import { mobileEnvironment } from "./env";
import { secureStorage } from "./secure-storage";

export const SUPABASE_MOBILE_AUTH_STORAGE_KEY =
  mobileEnvironment.supabaseUrl
    ? supabaseMobileAuthStorageKey(mobileEnvironment.supabaseUrl)
    : "tindio.auth.supabase.legacy.v1";

export const supabase = mobileEnvironment.supabaseUrl
  && mobileEnvironment.supabasePublishableKey
    ? createClient(mobileEnvironment.supabaseUrl, mobileEnvironment.supabasePublishableKey, {
        auth: {
          storage: secureStorage,
          storageKey: SUPABASE_MOBILE_AUTH_STORAGE_KEY,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;
