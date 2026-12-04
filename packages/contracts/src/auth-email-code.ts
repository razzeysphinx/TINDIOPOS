import { z } from "zod";

export const authEmailCodeRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
});
export const authEmailCodeVerifySchema = authEmailCodeRequestSchema.extend({
  otp: z.string().trim().regex(/^\d{6}$/),
});
export const AUTH_EMAIL_CODE_RESEND_MS = 60_000;
export const AUTH_EMAIL_CODE_SENT_MESSAGE =
  "If this email belongs to an existing account, a sign-in code has been requested. Enter the latest code from your email.";
export const AUTH_EMAIL_CODE_REJECTED_MESSAGE =
  "That code could not be accepted. Check the latest code or request another one.";
export const AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE =
  "Email-code sign-in is unavailable. Try again later or use your password.";

export function emailCodeSignInEnabled(provider: string | null | undefined, enabled: string | null | undefined) {
  return provider === "neon" && enabled === "true";
}
