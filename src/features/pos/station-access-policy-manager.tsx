"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveStationAccessPolicyAction } from "./station-access-policy-actions";
import { saveSharedStationAccessPolicyAction } from "./shared-access-policy-actions";
import type { StationAccessPolicy } from "./station-access-policy-schema";

type Store = { id: string; name: string };
export function StationAccessPolicyManager({
  organizationPolicy, storeOverride, selectedStoreId, stores,
  sharedModeAllowed, sharedProfileConfigured, canManageOrganizationDefault,
  ownerModeEnabled,
}: {
  organizationPolicy: StationAccessPolicy | null;
  storeOverride: StationAccessPolicy | null;
  selectedStoreId: string | null;
  stores: Store[];
  sharedModeAllowed: boolean;
  sharedProfileConfigured: boolean;
  canManageOrganizationDefault: boolean;
  ownerModeEnabled: boolean;
}) {
  const router = useRouter();
  const current = storeOverride ?? organizationPolicy;
  const [pinRequired,setPinRequired]=useState(current?.pinRequired??true);
  const [pinMinLength, setPinMinLength] = useState(current?.pinMinLength ?? 6);
  const [autoLockSeconds, setAutoLockSeconds] = useState(current?.autoLockSeconds ?? 300);
  const [lockOnBackground, setLockOnBackground] = useState(current?.lockOnBackground ?? true);
  const [lockAfterCheckout, setLockAfterCheckout] = useState(current?.lockAfterCheckout ?? false);
  const [mode, setMode] = useState(current?.mode ?? "INDIVIDUAL_OPERATOR_PIN");
  const [allowSharedDrawerSales, setAllowSharedDrawerSales] = useState(current?.allowSharedDrawerSales ?? false);
  const [version, setVersion] = useState<number | null>(
    (selectedStoreId ? storeOverride : organizationPolicy)?.version ?? null,
  );
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const canSave = !pending
    && (!selectedStoreId || organizationPolicy !== null)
    && (selectedStoreId !== null || canManageOrganizationDefault)
    && (mode !== "OWNER_QUICK_ACCESS" || ownerModeEnabled)
    && !(mode==="INDIVIDUAL_OPERATOR_PIN"&&!pinRequired&&selectedStoreId&&organizationPolicy?.pinRequired!==false)
    && !(current?.mode === "OWNER_QUICK_ACCESS" && mode === "SHARED_LOCATION_PIN")
    && !(selectedStoreId && organizationPolicy?.mode === "OWNER_QUICK_ACCESS" && mode !== "OWNER_QUICK_ACCESS")
    && (mode !== "SHARED_LOCATION_PIN" || (sharedModeAllowed
      && sharedProfileConfigured
      && (!selectedStoreId || organizationPolicy?.mode === "SHARED_LOCATION_PIN")));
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
        <CardTitle>Operator access policy</CardTitle>
        <CardDescription>These settings govern future station unlocks. Existing operator sessions use their issued policy version.</CardDescription>
      </CardHeader>
      <CardContent>
        {mode === "OWNER_QUICK_ACCESS" ? <p className="mb-4 rounded-md border p-3 text-sm">
          Only an active owner assigned to the location can unlock with a personal PIN. Activity keeps the owner&apos;s name. Owner biometric and offline unlock remain unavailable. Only an owner can change this policy.
        </p> : null}
        {current?.mode === "OWNER_QUICK_ACCESS" ? <p className="mb-4 text-sm">To move to shared access, save individual employee PIN access first. A location cannot weaken an owner-only organization policy.</p> : null}
        {mode === "SHARED_LOCATION_PIN" ? <p className="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Shared access removes individual cashier attribution for ordinary sales. It never grants manager, attendance, or Back Office authority. Each location needs its own PIN.
        </p> : null}
        {mode === "SHARED_LOCATION_PIN" && (!sharedModeAllowed || !sharedProfileConfigured)
          ? <p role="status" className="mb-4 text-sm">Permit shared access and save its limited permission profile before selecting this mode.</p> : null}
        {!selectedStoreId && !canManageOrganizationDefault ? <p role="status" className="mb-4 text-sm">An organization-wide manager changes the default policy. Choose an assigned location to save an override.</p> : null}
        {selectedStoreId && !organizationPolicy ? <p role="status" className="mb-4 text-sm">Save the organization default before adding a location override.</p> : null}
        <form className="space-y-5" onSubmit={(event) => {
          event.preventDefault();
          setMessage("");
          startTransition(async () => {
            const input = { storeId: selectedStoreId,
              pinMinLength, autoLockSeconds, lockOnBackground, lockAfterCheckout,
              expectedVersion: version };
            const result = mode === "SHARED_LOCATION_PIN"
              ? await saveSharedStationAccessPolicyAction({ ...input, allowSharedDrawerSales })
              : await saveStationAccessPolicyAction(mode === "OWNER_QUICK_ACCESS" || current?.mode === "OWNER_QUICK_ACCESS"
                ? {...input, ownerQuickAccessEnabled: mode === "OWNER_QUICK_ACCESS",pinRequired:true} : {...input,pinRequired});
            setMessage(result.message);
            if (result.ok) { setVersion(result.policy.version); router.refresh(); }
          });
        }}>
          <div className="space-y-2">
            <Label htmlFor="station-access-mode">Access mode</Label>
            <select id="station-access-mode" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={mode} disabled={pending || (selectedStoreId === null && !canManageOrganizationDefault)}
              onChange={(event) => setMode(event.target.value as typeof mode)}>
              <option value="INDIVIDUAL_OPERATOR_PIN">Individual employee PIN</option>
              {ownerModeEnabled || current?.mode === "OWNER_QUICK_ACCESS" ? <option value="OWNER_QUICK_ACCESS">Owner quick access — owner PIN</option> : null}
              {sharedModeAllowed && sharedProfileConfigured ? <option value="SHARED_LOCATION_PIN">Shared location PIN</option> : null}
            </select>
          </div>
          {mode==="INDIVIDUAL_OPERATOR_PIN"?<label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1" checked={pinRequired} disabled={pending||current?.mode==="OWNER_QUICK_ACCESS"||(selectedStoreId!==null&&organizationPolicy?.pinRequired!==false)} onChange={event=>setPinRequired(event.target.checked)}/>
            <span>Require a POS PIN when opening this station.
              <span className="mt-1 block text-xs text-muted-foreground">When off, a signed-in employee opens the main POS using their existing permissions. Saved station transactions must be resolved first. Owner and shared access keep PIN enabled.</span>
              {selectedStoreId&&organizationPolicy?.pinRequired!==false?<span className="mt-1 block text-xs">The organization requires PIN. This location cannot turn it off.</span>:null}
              {current?.mode==="OWNER_QUICK_ACCESS"?<span className="mt-1 block text-xs">Save individual access first before changing its PIN requirement.</span>:null}
            </span>
          </label>:null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="station-pin-min">Minimum PIN length</Label>
              <Input id="station-pin-min" type="number" min={mode === "OWNER_QUICK_ACCESS" ? 6 : 4} max={12} required disabled={!canSave}
                value={pinMinLength} onChange={(event) => setPinMinLength(Number(event.target.value))} />
              <p className="text-xs text-muted-foreground">4–12 for routine staff/shared PINs; owner quick access requires 6–12. Four digits is an explicit lower-security setting.</p>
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
          {mode === "SHARED_LOCATION_PIN" ? <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1" checked={allowSharedDrawerSales} disabled={!canSave}
              onChange={(event) => setAllowSharedDrawerSales(event.target.checked)} />
            <span>Allow ordinary shared cash sales under a shift opened by an identifiable manager. This does not permit shared shift control or cash payouts.</span>
          </label> : null}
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
