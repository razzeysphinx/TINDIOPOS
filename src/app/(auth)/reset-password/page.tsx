import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PasswordRecoveryForm } from "@/features/auth/password-recovery-form";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const validToken = typeof token === "string" && token.length <= 512 ? token : undefined;

  return (
    <Card className="border-border/80 shadow-sm">
      <CardHeader className="space-y-2">
        <CardTitle className="text-3xl tracking-[-0.035em]">Choose a new password</CardTitle>
        <p className="text-sm leading-6 text-muted-foreground">Set a unique password with at least 12 characters.</p>
      </CardHeader>
      <CardContent>
        {validToken ? <PasswordRecoveryForm token={validToken} /> : (
          <p className="rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive" role="alert">This password-reset link is invalid.</p>
        )}
        <Link className="mt-6 block text-center text-sm font-semibold text-primary hover:underline" href="/forgot-password">Request a new link</Link>
      </CardContent>
    </Card>
  );
}
