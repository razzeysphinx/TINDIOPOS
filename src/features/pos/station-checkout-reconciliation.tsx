"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { reconcileStationCheckoutAction,
  type StationReconciliationResult } from
  "@/features/pos/station-checkout-reconciliation-actions";

export function StationCheckoutReconciliation({ initialKey = "", initialSessionId = "" }: {
  initialKey?: string; initialSessionId?: string;
}) {
  const [key, setKey] = useState(initialKey);
  const [sessionId, setSessionId] = useState(initialSessionId);
  const [reason, setReason] = useState("");
  const [managerEmployeeNumber, setManagerEmployeeNumber] = useState("");
  const [managerPin, setManagerPin] = useState("");
  const [result, setResult] = useState<StationReconciliationResult | null>(null);
  const [busy, startTransition] = useTransition();

  return <form className="max-w-xl space-y-4 rounded-lg border bg-card p-5"
    onSubmit={(event) => {
      event.preventDefault(); setResult(null);
      startTransition(async () => {
        try {
          setResult(await reconcileStationCheckoutAction({
            originalSessionId: sessionId.trim(), idempotencyKey: key.trim(),
            reason, managerEmployeeNumber, managerPin,
          }));
        } finally { setManagerPin(""); }
      });
    }}>
    <p className="text-sm text-muted-foreground">Use the full key and original
      session ID shown on the blocked station. Review the drawer and customer
      payment before closing an unrecorded key. A completed sale stays recorded.</p>
    <div className="space-y-1"><Label htmlFor="reconcile-sale-key">Sale key</Label>
      <Input id="reconcile-sale-key" required value={key} onChange={(event) => setKey(event.target.value)}
        autoComplete="off" /></div>
    <div className="space-y-1"><Label htmlFor="reconcile-session">Original session ID</Label>
      <Input id="reconcile-session" required value={sessionId}
        onChange={(event) => setSessionId(event.target.value)} autoComplete="off" /></div>
    <div className="space-y-1"><Label htmlFor="reconcile-reason">Review reason</Label>
      <textarea id="reconcile-reason" required minLength={10} maxLength={500}
        className="min-h-24 w-full rounded-md border bg-background p-3 text-sm"
        value={reason} onChange={(event) => setReason(event.target.value)} /></div>
    <div className="space-y-1"><Label htmlFor="reconcile-manager-number">Manager employee number</Label>
      <Input id="reconcile-manager-number" required maxLength={32}
        autoComplete="off" value={managerEmployeeNumber}
        onChange={(event) => setManagerEmployeeNumber(event.target.value.toUpperCase())} /></div>
    <div className="space-y-1"><Label htmlFor="reconcile-manager-pin">Manager PIN</Label>
      <Input id="reconcile-manager-pin" required type="password" inputMode="numeric"
        autoComplete="off" minLength={6} maxLength={12} value={managerPin}
        onChange={(event) => setManagerPin(event.target.value.replace(/\D/g, ""))} /></div>
    <Button type="submit" disabled={busy}>{busy ? "Checking sale…" : "Reconcile sale key"}</Button>
    {result ? <p role="status" className="text-sm">{!result.ok ? result.message
      : result.status === "COMPLETED" ? `Sale already completed (${result.saleId}). Keep its receipt and do not take payment again.`
        : result.status === "CANCELLED" ? "No sale was recorded. This key is now fenced against a late charge. The cashier can check its outcome and acknowledge it on the station."
          : "The sale is still processing or cannot be safely closed. Keep the station blocked and review again."}</p> : null}
  </form>;
}
