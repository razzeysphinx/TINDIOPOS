import { NextResponse, type NextRequest } from "next/server";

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

function failedLoginResponse(request: NextRequest) {
  return NextResponse.redirect(new URL("/login?session=failed", request.url));
}

export async function GET(request: NextRequest) {
  if (!isNeonWebCutoverEnabled()) return failedLoginResponse(request);

  const auth = createNeonWebProofAuth();
  const tokenResult = await auth.token();
  const token = tokenResult?.data?.token;
  if (typeof token !== "string" || token.split(".").length !== 3) {
    await revokeIncompleteSession();
    return failedLoginResponse(request);
  }

  const database = createPosV2DatabaseClient(token);
  const profileId = await resolveCurrentProfileId(database);
  if (!profileId) {
    await revokeIncompleteSession();
    return failedLoginResponse(request);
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
    return failedLoginResponse(request);
  }

  const next = getSafeRedirectPath(
    request.nextUrl.searchParams.get("next"),
    "/workspace",
  );
  return NextResponse.redirect(new URL(next, request.url));
}
