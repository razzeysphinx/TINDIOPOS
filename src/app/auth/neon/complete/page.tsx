import { connection } from "next/server";
import { redirect } from "next/navigation";

import { resolveCurrentProfileId } from "@/lib/auth/identity";
import {
  createNeonWebProofAuth,
  isNeonWebCutoverEnabled,
} from "@/lib/auth/neon-web-proof";
import { getSafeRedirectPath } from "@/lib/auth/safe-redirect";
import { createPosV2DatabaseClient } from "@/lib/supabase/pos-v2-database-client";

async function revokeIncompleteSession() {
  const auth = createNeonWebProofAuth();
  const { data: current } = await auth.getSession();
  if (current?.session?.token) {
    await auth.revokeSession({ token: current.session.token });
  }
  await auth.signOut();
}

function failedLoginRedirect(): never {
  redirect("/login?session=failed");
}

export default async function CompleteNeonLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  await connection();
  if (!isNeonWebCutoverEnabled()) failedLoginRedirect();

  const auth = createNeonWebProofAuth();
  const tokenResult = await auth.token();
  const token = tokenResult?.data?.token;
  if (typeof token !== "string" || token.split(".").length !== 3) {
    await revokeIncompleteSession();
    failedLoginRedirect();
  }

  const database = createPosV2DatabaseClient(token);
  const profileId = await resolveCurrentProfileId(database);
  if (!profileId) {
    await revokeIncompleteSession();
    failedLoginRedirect();
  }

  const { data: employee, error } = await database
    .from("employees")
    .select("id")
    .eq("profile_id", profileId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (error || !employee) {
    await revokeIncompleteSession();
    failedLoginRedirect();
  }

  const { next } = await searchParams;
  redirect(getSafeRedirectPath(next, "/workspace"));
}
