import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PasswordRecoveryForm } from "@/features/auth/password-recovery-form";

export const metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <Card className="border-border/80 shadow-sm">
      <CardHeader className="space-y-2">
        <CardTitle className="text-3xl tracking-[-0.035em]">Reset your password</CardTitle>
        <p className="text-sm leading-6 text-muted-foreground">Use the email attached to your TINDIO employee profile.</p>
      </CardHeader>
      <CardContent>
        <PasswordRecoveryForm />
        <Link className="mt-6 block text-center text-sm font-semibold text-primary hover:underline" href="/login">Return to sign in</Link>
      </CardContent>
    </Card>
  );
}
