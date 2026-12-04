"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import {
  createNeonAccountClaimAuth,
  getNeonAccountClaimOrigin,
  isNeonAccountClaimEnabled,
} from "@/lib/auth/neon-web-proof";

export type PasswordRecoveryState = { message: string; ok: boolean } | null;

const emailSchema = z.string().trim().email().max(320).transform((value) => value.toLowerCase());
const resetSchema = z.object({
  token: z.string().trim().min(1).max(512),
  password: z.string().min(12).max(128)
    .regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/).regex(/[^A-Za-z0-9]/),
  confirmPassword: z.string().min(1).max(128),
}).refine(({ password, confirmPassword }) => password === confirmPassword, {
  path: ["confirmPassword"],
});

export async function requestPasswordRecoveryAction(
  _previous: PasswordRecoveryState,
  formData: FormData,
): Promise<PasswordRecoveryState> {
  if (!isNeonAccountClaimEnabled()) {
    return { ok: false, message: "Neon account recovery is not enabled yet." };
  }

  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) {
    return { ok: false, message: "Enter a valid email address." };
  }

  try {
    const auth = createNeonAccountClaimAuth();
    const { error } = await auth.requestPasswordReset({
      email: email.data,
      redirectTo: `${getNeonAccountClaimOrigin()}/reset-password`,
    });
    if (error) {
      return { ok: false, message: "Password recovery is temporarily unavailable. Try again." };
    }
  } catch {
    return { ok: false, message: "Password recovery is temporarily unavailable. Try again." };
  }

  return {
    ok: true,
    message: "If this email has a TINDIO account, a password-reset link has been sent.",
  };
}

export async function resetPasswordAction(
  _previous: PasswordRecoveryState,
  formData: FormData,
): Promise<PasswordRecoveryState> {
  if (!isNeonAccountClaimEnabled()) {
    return { ok: false, message: "Neon account recovery is not enabled yet." };
  }

  const parsed = resetSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Use a valid reset link and a 12+ character password with upper, lower, number, and symbol.",
    };
  }

  const auth = createNeonAccountClaimAuth();
  const { error } = await auth.resetPassword({
    newPassword: parsed.data.password,
    token: parsed.data.token,
  });
  if (error) {
    return { ok: false, message: "This password-reset link is invalid or expired." };
  }

  redirect("/login?reset=complete");
}
