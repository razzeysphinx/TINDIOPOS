"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatStationOutageAmount, parseStationOutageAmount, stationOutageSettingsSaveInputSchema, type StationOutageSettings } from "@tindio/contracts/station-outage-settings";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveStationOutageSettingsAction } from "./station-outage-settings-actions";

export function StationOutageSettingsControl({ settings, locationName }: { settings: StationOutageSettings; locationName: string }) {
  const router = useRouter();
  const configuration = settings.configuration;
  const currencyChanged = configuration !== null && configuration.currencyCode !== settings.currencyCode;
  const [enabled, setEnabled] = useState(configuration?.enabled ?? false);
  const [ttl, setTtl] = useState(configuration ? String(configuration.ttlSeconds) : "");
  const [count, setCount] = useState(configuration ? String(configuration.maxSales) : "");
  const [perSale, setPerSale] = useState(configuration && !currencyChanged ? formatStationOutageAmount(configuration.maxSaleMinor) : "");
  const [total, setTotal] = useState(configuration && !currencyChanged ? formatStationOutageAmount(configuration.maxTotalMinor) : "");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const binding = settings.policy && {
    storeId: settings.storeId, policyId: settings.policy.id, policyVersion: settings.policy.version,
    expectedConfigVersion: configuration?.configVersion ?? null,
  };
  function save(operation: "configure" | "disable") {
    if (!binding) return;
    const input = operation === "disable" ? { ...binding, operation } : {
      ...binding, operation, enabled, currencyCode: settings.currencyCode,
      ttlSeconds: /^\d+$/.test(ttl) ? Number(ttl) : null,
      maxSales: /^\d+$/.test(count) ? Number(count) : null,
      maxSaleMinor: parseStationOutageAmount(perSale), maxTotalMinor: parseStationOutageAmount(total),
    };
    const parsed = stationOutageSettingsSaveInputSchema.safeParse(input);
    if (!parsed.success) { setMessage("Choose a lifetime of 1–900 seconds, 1–10,000 sales, and positive cash limits with per-sale no higher than total."); return; }
    setMessage("");
    startTransition(async () => {
      try {
        const result = await saveStationOutageSettingsAction(parsed.data);
        setMessage(result.message);
        if (result.ok) router.refresh();
      } catch { setMessage("Could not save. Check your connection, then refresh before retrying."); }
    });
  }
  return <Card>
    <CardHeader>
      <CardTitle>Short-outage cash limits</CardTitle>
      <CardDescription>{locationName}. Owners choose the allowance for new permits under this exact access policy.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4 text-sm">
      <p>An already signed-in employee can continue simple cash sales briefly in the same active app. Locking, switching employee, backgrounding or restarting requires an online sign-in. Saving limits does not activate offline selling on its own.</p>
      {!settings.policy ? <p className="text-muted-foreground">Save an access policy for this scope first. Locations inheriting the organization policy use its limits.</p> : <>
        {!configuration ? <p>No allowance is configured. Enter each limit before saving.</p> : null}
        {configuration && configuration.policyVersion !== settings.policy.version ? <p role="alert">The access policy changed. These limits cannot issue new permits until you review and save them for the current policy.</p> : null}
        {currencyChanged ? <p role="alert">The currency changed from {configuration?.currencyCode} to {settings.currencyCode}. Enter new cash amounts; saved amounts are not converted.</p> : null}
        {!settings.policy.eligible ? <p role="alert">New permits require individual employee access. You can save disabled limits or disable existing limits here.</p> : null}
        <form onSubmit={event => { event.preventDefault(); save("configure"); }} className="space-y-4">
          <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
            <legend className="sr-only">Allowance for {locationName}</legend>
            <div className="space-y-2"><Label htmlFor="outage-currency">Currency</Label><Input id="outage-currency" value={settings.currencyCode} readOnly /></div>
            <div className="space-y-2"><Label htmlFor="outage-lifetime">Permit lifetime (seconds, 1–900)</Label><Input id="outage-lifetime" type="number" min="1" max="900" step="1" required value={ttl} onChange={event => setTtl(event.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="outage-count">Maximum sales (1–10,000)</Label><Input id="outage-count" type="number" min="1" max="10000" step="1" required value={count} onChange={event => setCount(event.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="outage-per-sale">Maximum per sale ({settings.currencyCode})</Label><Input id="outage-per-sale" inputMode="decimal" required value={perSale} onChange={event => setPerSale(event.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="outage-total">Maximum total cash ({settings.currencyCode})</Label><Input id="outage-total" inputMode="decimal" required value={total} onChange={event => setTotal(event.target.value)} /></div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} disabled={!settings.policy.eligible && !enabled} onChange={event => setEnabled(event.target.checked)} />Allow new permits with these limits</label>
          </fieldset>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={pending || (enabled && !settings.policy.eligible)}>{pending ? "Saving…" : "Save limits"}</Button>
            {configuration?.enabled ? <Button type="button" variant="outline" disabled={pending} onClick={() => save("disable")}>Disable new permits</Button> : null}
          </div>
        </form>
        <p className="text-muted-foreground">Changes apply to new permits. Already issued permits retain their signed expiry and limits until they expire or the app invalidates them. Existing accepted sales remain available for synchronization.</p>
      </>}
      <p role="status" aria-live="polite">{message}</p>
    </CardContent>
  </Card>;
}
