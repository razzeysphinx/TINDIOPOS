"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SharedPinStatus } from "./shared-pin-schema";

async function submitSharedPin(input: object): Promise<{ ok: boolean; message: string }> {
  try {
    const response = await fetch("/api/back-office/station-access/shared-pin", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input), cache: "no-store",
    });
    const result: unknown = await response.json();
    if (result && typeof result === "object") {
      const record = result as { ok?: unknown; message?: unknown; error?: unknown };
      return { ok: response.ok && record.ok === true,
        message: typeof record.message === "string" ? record.message
          : typeof record.error === "string" ? record.error : "Could not update the location PIN." };
    }
  } catch { /* Do not retain or log credential material on a network error. */ }
  return { ok: false, message: "Could not update the location PIN." };
}

export function SharedPinControl({ status, locationName, sharedPolicyActive }: {
  status: SharedPinStatus;
  locationName: string;
  sharedPolicyActive: boolean;
}) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  return <Card>
    <CardHeader><CardTitle>Shared PIN for {locationName}</CardTitle>
      <CardDescription>{status.isSet ? "PIN active" : "No active shared PIN"}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4 text-sm">
      <p>Each location has its own PIN. A saved PIN is hashed and cannot be viewed later. Rotating or revoking it ends existing shared sessions here.</p>
      {status.rotatedAt ? <p className="text-muted-foreground">Last rotated {new Date(status.rotatedAt).toLocaleString()}</p> : null}
      {!sharedPolicyActive ? <p role="status">Select shared access for this location before creating a PIN.</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="shared-pin">New shared PIN</Label>
          <Input id="shared-pin" type="password" autoComplete="new-password" inputMode="numeric"
            maxLength={12} value={pin} disabled={isPending || !sharedPolicyActive}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} /></div>
        <div className="space-y-2"><Label htmlFor="shared-pin-confirm">Confirm shared PIN</Label>
          <Input id="shared-pin-confirm" type="password" autoComplete="new-password" inputMode="numeric"
            maxLength={12} value={confirmation} disabled={isPending || !sharedPolicyActive}
            onChange={(event) => setConfirmation(event.target.value.replace(/\D/g, ""))} /></div>
      </div>
      <p className="text-xs text-muted-foreground">Use 4 to 12 digits and meet the explicitly configured location policy minimum.</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={isPending || !sharedPolicyActive || pin.length < 4 || pin !== confirmation}
          onClick={() => {
            setMessage("");
            startTransition(async () => {
              const result = await submitSharedPin({ action: "rotate", storeId: status.storeId,
                pin, expectedVersion: status.credentialVersion });
              setPin(""); setConfirmation(""); setMessage(result.message);
              if (result.ok) router.refresh();
            });
          }}>{isPending ? "Saving…" : status.isSet ? "Rotate PIN" : "Create PIN"}</Button>
        {status.isSet ? <Button variant="destructive" disabled={isPending}
          onClick={() => {
            if (!window.confirm(`Revoke the shared PIN for ${locationName}? Shared sessions here will end.`)) return;
            setMessage("");
            startTransition(async () => {
              const result = await submitSharedPin({ action: "revoke", storeId: status.storeId,
                expectedVersion: status.credentialVersion });
              setPin(""); setConfirmation(""); setMessage(result.message);
              if (result.ok) router.refresh();
            });
          }}>Revoke PIN</Button> : null}
      </div>
      <p role="status" aria-live="polite">{message}</p>
    </CardContent>
  </Card>;
}
