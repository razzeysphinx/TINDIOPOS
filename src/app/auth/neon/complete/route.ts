import { NextResponse, type NextRequest } from "next/server";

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

async function safelyRevokeIncompleteSession() {
  try {
    await revokeIncompleteSession();
  } catch (error) {
    console.error("[tindio-auth] Neon session cleanup failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

function logCompletionFailure(
  stage: "employee" | "profile" | "token" | "unexpected",
  detail: { code?: unknown; errorName?: unknown; status?: unknown } = {},
) {
  console.error("[tindio-auth] Neon login completion failed", {
    stage,
    ...detail,
  });
}

function failedLoginResponse(request: NextRequest) {
  return NextResponse.redirect(new URL("/login?session=failed", request.url));
}

export async function GET(request: NextRequest) {
  if (!isNeonWebCutoverEnabled()) return failedLoginResponse(request);

  try {
    const auth = createNeonWebProofAuth();
    const tokenResult = await auth.token();
    const token = tokenResult?.data?.token;
    if (typeof token !== "string" || token.split(".").length !== 3) {
      logCompletionFailure("token", {
        code: tokenResult?.error?.code,
        status: tokenResult?.error?.status,
      });
      await safelyRevokeIncompleteSession();
      return failedLoginResponse(request);
    }

    const database = createPosV2DatabaseClient(token);
    const { data: profileId, error: profileError } = await database.rpc(
      "current_profile_id",
    );
    if (
      profileError
      || typeof profileId !== "string"
      || profileId.length === 0
    ) {
      logCompletionFailure("profile", { code: profileError?.code });
      await safelyRevokeIncompleteSession();
      return failedLoginResponse(request);
    }

    const { data: employee, error: employeeError } = await database
      .from("employees")
      .select("id")
      .eq("profile_id", profileId)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    if (employeeError || !employee) {
      logCompletionFailure("employee", { code: employeeError?.code });
      await safelyRevokeIncompleteSession();
      return failedLoginResponse(request);
    }

    const next = getSafeRedirectPath(
      request.nextUrl.searchParams.get("next"),
      "/workspace",
    );
    return NextResponse.redirect(new URL(next, request.url));
  } catch (error) {
    logCompletionFailure("unexpected", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    await safelyRevokeIncompleteSession();
    return failedLoginResponse(request);
  }
}
