"use server";

import { signInSchema } from "@/features/auth/auth-schema";
import { resolveCurrentProfileId } from "@/lib/auth/identity";
import {
  createNeonAccountClaimAuth,
  isNeonAccountClaimEnabled,
} from "@/lib/auth/neon-web-proof";
import { createPosV2DatabaseClient } from "@/lib/supabase/pos-v2-database-client";

export type NeonAccountCheckState = {
  ok: boolean;
  message: string;
} | null;

export async function neonAccountCheckAction(
  _previous: NeonAccountCheckState,
  formData: FormData,
): Promise<NeonAccountCheckState> {
  if (!isNeonAccountClaimEnabled()) {
    return { ok: false, message: "Neon account certification is not enabled." };
  }

  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { ok: false, message: "Email or password is incorrect." };
  }

  const auth = createNeonAccountClaimAuth();
  const { error } = await auth.signIn.email(parsed.data);
  if (error) {
    return { ok: false, message: "Email or password is incorrect." };
  }

  try {
    const tokenResult = await auth.token();
    const token = tokenResult?.data?.token;
    if (typeof token !== "string") {
      return { ok: false, message: "A secure Neon session could not be established." };
    }

    const database = createPosV2DatabaseClient(token);
    const profileId = await resolveCurrentProfileId(database);
    if (!profileId) {
      return { ok: false, message: "This account is not linked to a TINDIO profile." };
    }

    const { data: employee, error: employeeError } = await database
      .from("employees")
      .select("id")
      .eq("profile_id", profileId)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    if (employeeError || !employee) {
      return { ok: false, message: "This account does not have active employee access." };
    }

    return {
      ok: true,
      message: "Neon sign-in, profile mapping, and active employee access verified. The canary session was revoked.",
    };
  } finally {
    const { data: current } = await auth.getSession();
    if (current?.session?.token) {
      await auth.revokeSession({ token: current.session.token });
    }
    await auth.signOut();
  }
}
