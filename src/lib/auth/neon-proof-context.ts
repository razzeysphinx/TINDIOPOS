import "server-only";

import { cache } from "react";

import { createNeonWebProofAuth, getNeonWebProofConfiguration, isSyntheticNeonProofEmail } from "@/lib/auth/neon-web-proof";
import { resolveCurrentProfileId } from "@/lib/auth/identity";
import { createPosV2DatabaseClient } from "@/lib/supabase/pos-v2-database-client";

export const getNeonProofIdentity = cache(async () => {
  const configuration = getNeonWebProofConfiguration();
  const auth = createNeonWebProofAuth();
  const sessionResult = await auth.getSession();
  const tokenResult = sessionResult.data?.user ? await auth.token() : null;
  const user = sessionResult.data?.user;
  const token = tokenResult?.data?.token;
  if (!user?.id || !user.email || !isSyntheticNeonProofEmail(user.email)
    || typeof token !== "string" || token.split(".").length !== 3) return null;

  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  } catch { return null; }
  const expectedIssuer = new URL(configuration.baseUrl).origin;
  if (claims.iss !== expectedIssuer || claims.sub !== user.id
    || claims.email !== user.email || claims.role !== "authenticated") return null;

  const database = createPosV2DatabaseClient(token);
  const profileId = await resolveCurrentProfileId(database);
  if (!profileId) return null;
  return {
    token,
    user: { id: profileId, subject: user.id, email: user.email },
    database,
  };
});
