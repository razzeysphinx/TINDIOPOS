import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/lib/supabase/database.types";
import { resolveWebAuthProvider } from "@/lib/auth/provider";
import { getPublicEnvironment } from "@/lib/supabase/env";

export function createClient() {
  resolveWebAuthProvider(
    process.env.NEXT_PUBLIC_TINDIO_AUTH_PROVIDER,
    {
      mode: undefined,
      cutoverMode: process.env.NEXT_PUBLIC_TINDIO_AUTH_CUTOVER_MODE,
      nodeEnvironment: undefined,
      deploymentEnvironment: undefined,
      neonAuthBaseUrl: process.env.NEXT_PUBLIC_NEON_AUTH_BASE_URL,
    },
  );

  const environment = getPublicEnvironment();

  return createBrowserClient<Database>(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
