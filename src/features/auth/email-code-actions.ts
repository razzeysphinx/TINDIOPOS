"use server";

import { authEmailCodeRequestSchema, authEmailCodeVerifySchema, AUTH_EMAIL_CODE_SENT_MESSAGE,
  AUTH_EMAIL_CODE_REJECTED_MESSAGE, AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE } from "@tindio/contracts/auth-email-code";
import { createNeonWebProofAuth } from "@/lib/auth/neon-web-proof";
import { isEmailCodeSignInEnabled } from "@/lib/auth/email-code";
import { getSafeRedirectPath } from "@/lib/auth/safe-redirect";

type CodeResult = { ok: boolean; message: string; redirectTo?: string };

async function clearIncompleteSession(auth: ReturnType<typeof createNeonWebProofAuth>) {
  try {
    const { data: current } = await auth.getSession();
    if (current?.session?.token) await auth.revokeSession({ token: current.session.token });
  } catch { /* The following sign-out still clears this browser session. */ }
  try { await auth.signOut(); } catch { /* Do not expose provider details. */ }
}

export async function requestSignInEmailCode(input: unknown): Promise<CodeResult> {
  if (!isEmailCodeSignInEnabled()) return { ok: false, message: AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE };
  const parsed = authEmailCodeRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  try {
    const { error } = await createNeonWebProofAuth().emailOtp.sendVerificationOtp({ ...parsed.data, type: "sign-in" });
    if (error?.status === 429) return { ok: false, message: "Too many requests. Wait before requesting another code." };
    if (error && error.status >= 500) return { ok: false, message: AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE };
    return { ok: true, message: AUTH_EMAIL_CODE_SENT_MESSAGE };
  } catch { return { ok: false, message: AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE }; }
}

export async function verifySignInEmailCode(input: unknown, requestedNext?: unknown): Promise<CodeResult> {
  if (!isEmailCodeSignInEnabled()) return { ok: false, message: AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE };
  const parsed = authEmailCodeVerifySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: AUTH_EMAIL_CODE_REJECTED_MESSAGE };
  let auth: ReturnType<typeof createNeonWebProofAuth> | null = null;
  let accepted = false;
  try {
    auth = createNeonWebProofAuth();
    const { error } = await auth.signIn.emailOtp(parsed.data);
    if (error) return { ok: false, message: AUTH_EMAIL_CODE_REJECTED_MESSAGE };
    accepted = true;
    const { data: current } = await auth.getSession();
    if (!current?.user || current.user.email?.trim().toLowerCase() !== parsed.data.email) {
      await clearIncompleteSession(auth);
      return { ok: false, message: AUTH_EMAIL_CODE_REJECTED_MESSAGE };
    }
    const next = getSafeRedirectPath(requestedNext, "/workspace");
    return { ok: true, message: "Code accepted. Verifying business access…",
      redirectTo: `/auth/neon/complete?next=${encodeURIComponent(next)}` };
  } catch {
    if (accepted && auth) await clearIncompleteSession(auth);
    return { ok: false, message: AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE };
  }
}
