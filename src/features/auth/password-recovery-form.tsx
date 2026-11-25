"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  requestPasswordRecoveryAction,
  resetPasswordAction,
} from "@/features/auth/password-recovery-actions";

export function PasswordRecoveryForm({ token }: { token?: string }) {
  const action = token ? resetPasswordAction : requestPasswordRecoveryAction;
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form action={formAction} className="space-y-5">
      {token ? (
        <>
          <input name="token" type="hidden" value={token} />
          <RecoveryField id="password" label="New password">
            <Input id="password" name="password" type="password" autoComplete="new-password" required />
          </RecoveryField>
          <RecoveryField id="confirmPassword" label="Confirm new password">
            <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required />
          </RecoveryField>
        </>
      ) : (
        <RecoveryField id="email" label="Account email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </RecoveryField>
      )}
      <Button className="h-11 w-full" disabled={pending} type="submit">
        {pending ? "Please wait…" : token ? "Set new password" : "Send reset link"}
      </Button>
      {state ? (
        <p className={state.ok ? "text-sm text-emerald-700" : "text-sm text-destructive"} role="status">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function RecoveryField({ children, id, label }: { children: React.ReactNode; id: string; label: string }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}
