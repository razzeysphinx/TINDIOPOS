import "server-only";

import { cache } from "react";

import { createNeonWebProofAuth, getNeonWebProofConfiguration, isNeonWebCutoverEnabled, isSyntheticNeonProofEmail } from "@/lib/auth/neon-web-proof";
import { resolveCurrentProfileId } from "@/lib/auth/identity";
import { createPosV2DatabaseClient } from "@/lib/supabase/pos-v2-database-client";

export const getNeonProofIdentity = cache(async () => {
  const configuration = getNeonWebProofConfiguration();
  const auth = createNeonWebProofAuth();
  const tokenResult = await auth.token();
  const token = tokenResult?.data?.token;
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

  const database = createPosV2DatabaseClient(token);
  // This RPC is the trust boundary: the Data API validates the JWT signature
  // before its provider-specific identity link can resolve a profile.
  const profileId = await resolveCurrentProfileId(database);
  if (!profileId) return null;
  return {
    token,
    user: { id: profileId, subject, email },
    database,
  };
});
