import "server-only";

import { cache } from "react";

import { getNeonReadOnlyToken } from "@/lib/auth/neon-read-only-token";
import { getNeonWebProofConfiguration, isNeonWebCutoverEnabled, isSyntheticNeonProofEmail } from "@/lib/auth/neon-web-proof";
import { resolveCurrentProfileId } from "@/lib/auth/identity";
import { createAccountDatabaseClient } from "@/lib/database/account-client";

export const getNeonProofIdentity = cache(async () => {
  const configuration = getNeonWebProofConfiguration();
  const token = await getNeonReadOnlyToken();
  if (typeof token !== "string" || token.split(".").length !== 3) return null;

  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  } catch { return null; }
  const expectedIssuer = new URL(configuration.baseUrl).origin;
  const subject = typeof claims.sub === "string" ? claims.sub : null;
  const email = typeof claims.email === "string" ? claims.email : null;
  if (claims.iss !== expectedIssuer || !subject || !email
    || (!isNeonWebCutoverEnabled() && !isSyntheticNeonProofEmail(email))
    || claims.role !== "authenticated") return null;

  const database = createAccountDatabaseClient(token);
  // The native account transport verifies the JWT signature before entering
  // the restricted transaction that resolves this provider-specific profile.
  const profileId = await resolveCurrentProfileId(database);
  if (!profileId) return null;
  return {
    token,
    user: { id: profileId, subject, email },
    database,
  };
});
