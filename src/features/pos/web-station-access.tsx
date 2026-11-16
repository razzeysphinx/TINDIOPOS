"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type {
  PosEligibleOperator, PosOperatorGrantResponse, PosOperatorListResponse,
  PosStationBootstrapResponse,
} from "@tindio/contracts/station-operator";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listPosDeviceIdentities, type PosDeviceIdentity } from "@/features/offline/offline-store";
import { stationPost } from "@/features/pos/web-station-api";
import { WebStationShift } from "@/features/pos/web-station-shift";

type ReadyBootstrap = Extract<PosStationBootstrapResponse, { ok: true }>;
type ActiveGrant = Extract<PosOperatorGrantResponse, { ok: true }>;

const recovery: Record<string, string> = {
  STATION_REVOKED: "This station was revoked. Ask an authorized manager to enroll it again.",
  STATION_NOT_ENROLLED: "This browser is not enrolled. Ask an authorized manager to enroll this station.",
  STATION_BINDING_INVALID: "The station binding changed. Ask an authorized manager to review it.",
  CLIENT_UPGRADE_REQUIRED: "Update this browser station before continuing.",
  ACCESS_MODE_MISMATCH: "The access policy changed. Reload the station to continue.",
  POLICY_CHANGED: "The access policy changed. Reload the station to continue.",
  PIN_LOCKED: "Too many PIN attempts. Wait before trying again or ask a manager for help.",
  PIN_NOT_SET: "The PIN is not ready. Ask a manager to set it in Back Office.",
  PIN_INVALID: "That PIN was not accepted. Try again.",
  OPERATOR_UNAUTHORIZED: "This employee cannot use this station. Ask a manager to review access.",
  GRANT_REVOKED: "This operator session was revoked. Enter a PIN to continue.",
  GRANT_EXPIRED: "This operator session expired. Enter a PIN to continue.",
  PERMISSION_CHANGED: "Operator permissions changed. Enter a PIN to continue.",
  SERVICE_UNAVAILABLE: "Station service is unavailable. Check the connection and retry.",
};

export function WebStationAccess() {
  const [identities, setIdentities] = useState<PosDeviceIdentity[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [station, setStation] = useState<ReadyBootstrap | null>(null);
  const [operators, setOperators] = useState<PosEligibleOperator[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [pin, setPin] = useState("");
  const [grant, setGrant] = useState<ActiveGrant | null>(null);
  const [status, setStatus] = useState("Checking enrolled stations…");
  const [busy, setBusy] = useState(false);
  const lastActivityAt = useRef(Date.now());
  const refreshing = useRef(false);
  const grantGeneration = useRef(0);
  const identity = identities.find((item) => item.organizationId === selectedId) ?? null;
  const visibleOperators = operators.filter((operator) =>
    `${operator.displayName} ${operator.employeeNumber}`.toLocaleLowerCase()
      .includes(employeeSearch.trim().toLocaleLowerCase()));

  useEffect(() => {
    void listPosDeviceIdentities().then((found) => {
      setIdentities(found);
      setSelectedId(found[0]?.organizationId ?? "");
      setStatus(found.length ? "Select an enrolled station to continue." :
        "This browser has no enrolled station. Ask an authorized manager to enroll it.");
    }).catch(() => setStatus("Station storage is unavailable. Check browser storage and retry."));
  }, []);

  const bootstrap = useCallback(async () => {
    if (!identity) return;
    grantGeneration.current += 1;
    setBusy(true); setStation(null); setGrant(null); setOperators([]);
    setStatus("Verifying station…");
    try {
      const result = await stationPost<PosStationBootstrapResponse>("bootstrap", identity);
      if (!result.ok) { setStatus(recovery[result.reason] ?? "Station verification failed. Ask a manager for help."); return; }
      if (result.organizationId !== identity.organizationId || result.deviceId !== identity.deviceId) {
        setStatus("Station identity did not match. Ask a manager to review enrollment."); return;
      }
      setStation(result);
      setStatus("Station verified. Enter an operator PIN to unlock.");
      if (result.policy.mode === "INDIVIDUAL_OPERATOR_PIN") {
        const list = await stationPost<PosOperatorListResponse>("operators", identity);
        if (!list.ok) { setStatus(recovery[list.reason] ?? "Operator list is unavailable."); return; }
        setOperators(list.operators);
        setEmployeeId(list.operators[0]?.employeeId ?? "");
      }
    } catch { setStatus(recovery.SERVICE_UNAVAILABLE); }
    finally { setBusy(false); }
  }, [identity]);

  const lock = useCallback(async () => {
    if (!identity || !grant) return;
    grantGeneration.current += 1;
    const current = grant;
    setGrant(null); setPin(""); setStatus("Station locked. Enter a PIN to switch or resume.");
    try {
      const result = await stationPost<{ ok: boolean }>("operator/lock", identity, { grant: current.grant });
      if (!result.ok) {
        setStation(null);
        setStatus("Station locked here. Reconnect and verify the station before unlocking again.");
      }
    } catch {
      setStation(null);
      setStatus("Station locked here. Reconnect before unlocking again.");
    }
  }, [grant, identity]);

  const refreshGrant = useCallback(async () => {
    if (!identity || !grant || !station || refreshing.current) return;
    const generation = grantGeneration.current;
    refreshing.current = true;
    try {
      const result = await stationPost<PosOperatorGrantResponse>("operator/refresh", identity,
        { grant: grant.grant });
      if (generation !== grantGeneration.current) return;
      if (!result.ok || result.sessionId !== grant.sessionId
        || result.operator.kind !== grant.operator.kind
        || result.operator.employeeId !== grant.operator.employeeId
        || result.policyVersion !== station.policy.version
        || Date.parse(result.expiresAt) <= Date.now()) {
        await lock();
        setStatus(!result.ok ? recovery[result.reason] ?? "Operator access changed. Enter a PIN again."
          : "Operator access changed. Enter a PIN again.");
        return;
      }
      setGrant(result);
    } catch {
      if (generation !== grantGeneration.current) return;
      await lock();
      setStatus("Station connection was lost. Verify the station before unlocking again.");
    } finally { refreshing.current = false; }
  }, [grant, identity, lock, station]);

  useEffect(() => {
    if (!grant || !station) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => { clearTimeout(timer); timer = setTimeout(() => { void lock(); },
      Math.max(0, Math.min(station.policy.autoLockSeconds * 1000
        - (Date.now() - lastActivityAt.current),
        Date.parse(grant.expiresAt) - Date.now()))); };
    const activity = () => { lastActivityAt.current = Date.now(); reset(); };
    const visibility = () => {
      if (document.hidden && station.policy.lockOnBackground) void lock();
      else if (!document.hidden) void refreshGrant();
    };
    reset();
    const interval = window.setInterval(() => { void refreshGrant(); }, 60_000);
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    document.addEventListener("visibilitychange", visibility);
    return () => { clearTimeout(timer); window.clearInterval(interval);
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
      document.removeEventListener("visibilitychange", visibility); };
  }, [grant, station, lock, refreshGrant]);

  async function unlock() {
    if (!identity || !station || busy) return;
    setBusy(true); setStatus("Checking PIN…");
    try {
      const result = await stationPost<PosOperatorGrantResponse>(
        station.policy.mode === "INDIVIDUAL_OPERATOR_PIN" ? "unlock/employee" : "unlock/shared",
        identity, station.policy.mode === "INDIVIDUAL_OPERATOR_PIN" ? { employeeId, pin } : { pin },
      );
      setPin("");
      if (!result.ok) { setStatus(recovery[result.reason] ?? "Unlock was denied. Ask a manager for help."); return; }
      lastActivityAt.current = Date.now();
      grantGeneration.current += 1;
      setGrant(result);
      setStatus(`${result.operator.displayName} unlocked this station.`);
    } catch { setPin(""); setStatus(recovery.SERVICE_UNAVAILABLE); }
    finally { setBusy(false); }
  }

  return <main className="min-h-svh bg-background px-4 py-8 sm:px-6">
    <section className="mx-auto max-w-lg space-y-6 rounded-xl border bg-card p-5 shadow-sm sm:p-8">
      <div><p className="text-sm font-semibold text-primary">TINDIO station</p>
        <h1 className="mt-1 text-2xl font-semibold">Operator access</h1></div>
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{status}</p>
      {identities.length > 1 ? <div className="space-y-2"><Label htmlFor="station-choice">Enrolled organization</Label>
        <select id="station-choice" className="w-full rounded-md border bg-background p-3"
          disabled={busy || Boolean(grant)}
          value={selectedId} onChange={(event) => { setSelectedId(event.target.value); setStation(null); setGrant(null); }}>
          {identities.map((item) => <option key={item.organizationId} value={item.organizationId}>
            {item.binding?.deviceName ?? item.organizationId}
          </option>)}
        </select></div> : null}
      {identity && !station ? <Button type="button" disabled={busy} onClick={() => { void bootstrap(); }}>
        {busy ? "Verifying…" : "Verify station"}</Button> : null}
      {station ? <div className="space-y-5">
        <div className="rounded-md border bg-muted/40 p-3 text-sm">
          <p className="font-medium">{station.deviceName}</p>
          <p>Location {station.storeId} · Register {station.registerId}</p>
          <p>{station.policy.mode === "SHARED_LOCATION_PIN" ? "Shared location access" : "Individual employee access"}</p>
        </div>
        {grant ? <div className="space-y-3"><p className="font-medium">Active operator: {grant.operator.displayName}</p>
          <p className="text-xs text-muted-foreground">Unsubmitted cart items clear when the station locks or switches operators. Sent sales remain in station recovery.</p>
          <Button type="button" variant="outline" onClick={() => { void lock(); }}>Lock and switch operator</Button>
          {identity ? <WebStationShift identity={identity} grant={grant}
            storeId={station.storeId} registerId={station.registerId}
            lockAfterCheckout={station.policy.lockAfterCheckout}
            onAccessLost={() => { void lock(); }} /> : null}
        </div> : <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void unlock(); }}>
          {station.policy.mode === "INDIVIDUAL_OPERATOR_PIN" ? <div className="space-y-2">
            {operators.length > 8 ? <><Label htmlFor="station-employee-search">Find employee</Label>
              <Input id="station-employee-search" type="search" value={employeeSearch}
                autoComplete="off" onChange={(event) => setEmployeeSearch(event.target.value)} /></> : null}
            <Label htmlFor="station-employee">Employee</Label>
            <select id="station-employee" value={visibleOperators.some((operator) => operator.employeeId === employeeId) ? employeeId : ""}
              onChange={(event) => setEmployeeId(event.target.value)}
              className="w-full rounded-md border bg-background p-3">
              {!visibleOperators.some((operator) => operator.employeeId === employeeId)
                ? <option value="">Select an employee</option> : null}
              {visibleOperators.map((operator) => <option key={operator.employeeId} value={operator.employeeId}
                disabled={!operator.pinReady}>{operator.displayName}{operator.pinReady ? "" : " · PIN setup needed"}</option>)}
            </select>{!visibleOperators.length ? <p>No matching employees.</p> : null}</div>
            : <p className="text-sm">Shared activity is recorded as a shared location operator, not an individual employee.</p>}
          <div className="space-y-2"><Label htmlFor="station-pin">Operator PIN</Label>
            <Input id="station-pin" type="password" inputMode="numeric" autoComplete="off"
              value={pin} maxLength={12} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} /></div>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Numeric keypad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) =>
              <Button key={digit} type="button" variant="outline" className="min-h-11"
                disabled={busy || pin.length >= 12} aria-label={`Enter ${digit}`}
                onClick={() => setPin((current) => `${current}${digit}`)}>{digit}</Button>)}
            <Button type="button" variant="outline" className="min-h-11"
              disabled={busy || !pin.length} aria-label="Clear PIN"
              onClick={() => setPin("")}>Clear</Button>
            <Button type="button" variant="outline" className="min-h-11"
              disabled={busy || pin.length >= 12} aria-label="Enter 0"
              onClick={() => setPin((current) => `${current}0`)}>0</Button>
            <Button type="button" variant="outline" className="min-h-11"
              disabled={busy || !pin.length} aria-label="Delete last PIN digit"
              onClick={() => setPin((current) => current.slice(0, -1))}>Delete</Button>
          </div>
          <Button type="submit" disabled={busy || pin.length < station.policy.pinMinLength
            || (station.policy.mode === "INDIVIDUAL_OPERATOR_PIN"
              && !visibleOperators.some((operator) => operator.employeeId === employeeId && operator.pinReady))}>
            {busy ? "Checking…" : "Unlock station"}</Button>
          <Button type="button" variant="ghost" disabled={busy}
            onClick={() => { void bootstrap(); }}>Verify again</Button>
        </form>}
      </div> : null}
    </section>
  </main>;
}
