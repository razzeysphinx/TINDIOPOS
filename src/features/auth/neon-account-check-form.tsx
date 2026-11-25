"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { neonAccountCheckAction } from "@/features/auth/neon-account-check-actions";

export function NeonAccountCheckForm() {
  const [state, action, pending] = useActionState(neonAccountCheckAction, null);

  return (
    <form action={action} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="email">Account email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">New password</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <Button className="h-11 w-full" disabled={pending} type="submit">
        {pending ? "Verifying…" : "Verify Neon account"}
      </Button>
      {state ? (
        <p className={state.ok ? "rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950" : "rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive"} role="status">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
