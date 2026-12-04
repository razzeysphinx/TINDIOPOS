import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { TindioMark } from "@/components/brand/tindio-mark";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AccountTransitionGuard } from "@/features/auth/account-transition-guard";
import { AuthForm } from "@/features/auth/auth-form";
import { EmailCodeForm } from "@/features/auth/email-code-form";
import { isEmailCodeSignInEnabled } from "@/lib/auth/email-code";
import { getVerifiedUser } from "@/lib/auth/dal";
import { getSafeRedirectPath } from "@/lib/auth/safe-redirect";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ confirmed?: string; email?: string; next?: string; reset?: string; session?: string }>;
}) {
  await connection();
  const { confirmed, email, next, reset, session } = await searchParams;
  const nextPath = getSafeRedirectPath(next, process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED === "true" ? "/account" : "/workspace");
  const user = await getVerifiedUser();

  if (user) {
    redirect(nextPath);
  }

  const isInvitationFlow = nextPath.startsWith("/join?");
  const defaultEmail = typeof email === "string" && email.length <= 254 ? email : "";

  return (
    <>
      <Link className="mb-8 inline-flex lg:hidden" href="/">
        <TindioMark />
      </Link>
      <Card className="border-border/80 shadow-sm">
        <CardHeader className="space-y-2">
          <p className="text-sm font-semibold text-primary">Welcome back</p>
          <CardTitle className="text-3xl tracking-[-0.035em]">
            {isInvitationFlow ? "Sign in to join your business" : "Sign in to TINDIO"}
          </CardTitle>
          <p className="text-sm leading-6 text-muted-foreground">
            {isInvitationFlow
              ? "Use the exact email address that received the employee invitation."
              : "Access your business setup and Back Office."}
          </p>
        </CardHeader>
        <CardContent>
          <AccountTransitionGuard>
          {isEmailCodeSignInEnabled() ? <EmailCodeForm
            defaultEmail={defaultEmail} lockEmail={isInvitationFlow && Boolean(defaultEmail)} nextPath={nextPath}
          /> : <AuthForm
            defaultEmail={defaultEmail}
            lockEmail={isInvitationFlow && Boolean(defaultEmail)}
            mode="login"
            nextPath={nextPath}
          />}
          </AccountTransitionGuard>
          <p className="mt-4 text-center text-sm">
            <Link className="font-semibold text-primary hover:underline" href="/forgot-password">
              Forgot your password?
            </Link>
          </p>
          {reset === "complete" ? (
            <p className="mt-5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-950" role="status">
              Password updated. You can now sign in.
            </p>
          ) : null}
          {session === "failed" ? (
            <p className="mt-5 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm text-destructive" role="alert">
              TINDIO could not complete the secure session. The incomplete session was revoked; please try again.
            </p>
          ) : null}
          {confirmed === "pending" ? (
            <p
              aria-live="polite"
              className="mt-5 rounded-lg border border-primary/25 bg-secondary px-3 py-2.5 text-sm leading-6 text-secondary-foreground"
              role="status"
            >
              <span className="font-semibold text-primary">
                Success — your account was created.
              </span>{" "}
              Check your email for the confirmation link, then return here to sign in.
            </p>
          ) : null}
          <p className="mt-6 text-sm text-muted-foreground">Use an existing account. Team members can use their assigned permissions; business ownership is not required to sell.</p>

        </CardContent>
      </Card>
    </>
  );
}
