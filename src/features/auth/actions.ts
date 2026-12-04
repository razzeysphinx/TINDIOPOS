"use server";

import { redirect } from "next/navigation";

import { signInSchema, signUpSchema } from "@/features/auth/auth-schema";
import {
  createNeonWebProofAuth,
} from "@/lib/auth/neon-web-proof";
import { getSafeRedirectPath } from "@/lib/auth/safe-redirect";

export type AuthActionResult =
  | { ok: true; redirectTo: string; message?: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

export type AuthFormState = {
  message: string;
  fieldErrors?: Record<string, string[]>;
  redirectTo?: never;
} | {
  message?: never;
  fieldErrors?: never;
  redirectTo: string;
} | null;

export async function signInAction(
  input: unknown,
  requestedNext?: unknown,
): Promise<AuthActionResult> {
  const parsed = signInSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      message: "Check the highlighted details and try again.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const auth = createNeonWebProofAuth();
  const { error } = await auth.signIn.email(parsed.data);
  if (error) {
    return { ok: false, message: "Email or password is incorrect." };
  }
  const next = getSafeRedirectPath(requestedNext, "/workspace");
  return {
    ok: true,
    redirectTo: `/auth/neon/complete?next=${encodeURIComponent(next)}`,
  };
}

export async function signInFormAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const result = await signInAction(
    {
      email: formData.get("email"),
      password: formData.get("password"),
    },
    formData.get("next"),
  );

  if (!result.ok) {
    return {
      message: result.message,
      fieldErrors: result.fieldErrors,
    };
  }

  if (result.redirectTo.startsWith("/auth/neon/complete")) {
    return { redirectTo: result.redirectTo };
  }

  redirect(result.redirectTo);
}

export async function signUpAction(
  input: unknown,
  _requestedNext?: unknown,
): Promise<AuthActionResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Check the highlighted details and try again.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  return {
    ok: false,
    message: "Public account creation is unavailable. Use an existing account or ask your business administrator for access.",
  };
}

export async function signUpFormAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const result = await signUpAction(
    {
      fullName: formData.get("fullName"),
      email: formData.get("email"),
      password: formData.get("password"),
      confirmPassword: formData.get("confirmPassword"),
    },
    formData.get("next"),
  );

  if (!result.ok) {
    return {
      message: result.message,
      fieldErrors: result.fieldErrors,
    };
  }

  redirect(result.redirectTo);
}

export async function signOutAction(formData?: FormData) {
  const auth = createNeonWebProofAuth();
  const { data: current } = await auth.getSession();
  if (current?.session?.token) {
    await auth.revokeSession({ token: current.session.token });
  }
  await auth.signOut();
  redirect(getSafeRedirectPath(formData?.get("next"), "/login"));
}
