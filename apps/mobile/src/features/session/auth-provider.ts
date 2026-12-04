import type { AuthSessionAdapter } from "@tindio/contracts/auth";
import { mobileEnvironment } from "../../lib/env";
import { secureStorage } from "../../lib/secure-storage";
import { createNeonMobileAuth, neonMobileAuthEnabled } from "./neon-mobile-auth";

type MobileAuthSessionAdapter = AuthSessionAdapter & {
  startAutoRefresh(): void;
  stopAutoRefresh(): void;
};

if (!neonMobileAuthEnabled({
  provider: mobileEnvironment.authProvider,
  proofMode: mobileEnvironment.authProofMode,
  cutoverMode: mobileEnvironment.authCutoverMode,
  baseUrl: mobileEnvironment.neonAuthBaseUrl,
  origin: mobileEnvironment.authOrigin ?? mobileEnvironment.authProofOrigin,
  productionBuild: process.env.EAS_BUILD_PROFILE === "production",
})) {
  throw new Error("TINDIO Mobile requires a managed Neon Auth URL and an allowed origin.");
}

export const mobileAuth: MobileAuthSessionAdapter = createNeonMobileAuth({
  baseUrl: mobileEnvironment.neonAuthBaseUrl!,
  origin: (mobileEnvironment.authOrigin ?? mobileEnvironment.authProofOrigin)!,
  storage: secureStorage,
});
