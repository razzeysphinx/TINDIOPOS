"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveStationAccessPolicyAction } from "./station-access-policy-actions";
import type { StationAccessPolicy } from "./station-access-policy-schema";

type Store = { id: string; name: string };
export function StationAccessPolicyManager({
  organizationPolicy, storeOverride, selectedStoreId, stores,
}: {
  organizationPolicy: StationAccessPolicy | null;
  storeOverride: StationAccessPolicy | null;
  selectedStoreId: string | null;
  stores: Store[];
}) {
  const router = useRouter();
  const current = storeOverride ?? organizationPolicy;
  const [pinMinLength, setPinMinLength] = useState(current?.pinMinLength ?? 6);
  const [autoLockSeconds, setAutoLockSeconds] = useState(current?.autoLockSeconds ?? 300);
  const [lockOnBackground, setLockOnBackground] = useState(current?.lockOnBackground ?? true);
  const [lockAfterCheckout, setLockAfterCheckout] = useState(current?.lockAfterCheckout ?? false);
  const [version, setVersion] = useState<number | null>(
    (selectedStoreId ? storeOverride : organizationPolicy)?.version ?? null,
  );
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const isShared = (organizationPolicy !== null
    && organizationPolicy.mode !== "INDIVIDUAL_OPERATOR_PIN")
    || (storeOverride !== null && storeOverride.mode !== "INDIVIDUAL_OPERATOR_PIN");
  const canSave = !pending && !isShared && (!selectedStoreId || organizationPolicy !== null);
  return <div className="space-y-6">
    <Card>
      <CardHeader>
        <CardTitle>Policy scope</CardTitle>
        <CardDescription>Set the organization baseline, then add stricter settings for a location.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Label htmlFor="station-access-store">Location</Label>
        <select id="station-access-store" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          value={selectedStoreId ?? ""}
          onChange={(event) => router.push(event.target.value
            ? `/back-office/station-access?store=${encodeURIComponent(event.target.value)}`
            : "/back-office/station-access")}>
          <option value="">Organization default</option>
          {stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
        </select>
        {selectedStoreId && !storeOverride ? <p className="text-sm text-muted-foreground">This location currently inherits the organization policy.</p> : null}
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Individual operator access</CardTitle>
        <CardDescription>These settings govern future station unlocks. Existing operator sessions use their issued policy version.</CardDescription>
      </CardHeader>
      <CardContent>
        {isShared ? <p role="status" className="mb-4 text-sm">This scope uses shared access. Shared-mode editing will be available after its management controls pass the TSO-4 gate.</p> : null}
        {selectedStoreId && !organizationPolicy ? <p role="status" className="mb-4 text-sm">Save the organization default before adding a location override.</p> : null}
        <form className="space-y-5" onSubmit={(event) => {
          event.preventDefault();
          setMessage("");
          startTransition(async () => {
            const result = await saveStationAccessPolicyAction({ storeId: selectedStoreId,
              pinMinLength, autoLockSeconds, lockOnBackground, lockAfterCheckout,
              expectedVersion: version });
            setMessage(result.message);
            if (result.ok) { setVersion(result.policy.version); router.refresh(); }
          });
        }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="station-pin-min">Minimum PIN length</Label>
              <Input id="station-pin-min" type="number" min={6} max={12} required disabled={!canSave}
                value={pinMinLength} onChange={(event) => setPinMinLength(Number(event.target.value))} />
              <p className="text-xs text-muted-foreground">6 to 12 digits</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="station-auto-lock">Lock after inactivity (seconds)</Label>
              <Input id="station-auto-lock" type="number" min={60} max={900} required disabled={!canSave}
                value={autoLockSeconds} onChange={(event) => setAutoLockSeconds(Number(event.target.value))} />
              <p className="text-xs text-muted-foreground">60 to 900 seconds</p>
            </div>
          </div>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1" checked={lockOnBackground} disabled={!canSave}
              onChange={(event) => setLockOnBackground(event.target.checked)} />
            <span>Lock the station when the app moves to the background.</span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1" checked={lockAfterCheckout} disabled={!canSave}
              onChange={(event) => setLockAfterCheckout(event.target.checked)} />
            <span>Lock after each completed checkout.</span>
          </label>
          <Button type="submit" disabled={!canSave}>{pending ? "Saving…" : "Save access policy"}</Button>
          {message ? <p role="status" aria-live="polite" className="text-sm">{message}</p> : null}
        </form>
      </CardContent>
    </Card>
  </div>;
}
