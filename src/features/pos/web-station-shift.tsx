"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  posStationShiftCloseSuccessSchema, posStationShiftOpenSuccessSchema,
  posStationShiftStatusSuccessSchema,
} from "@tindio/contracts/station-shift";
import type { PosOperatorGrantResponse } from "@tindio/contracts/station-operator";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PosDeviceIdentity } from "@/features/offline/offline-store";
import { readStationPendingSale, stationSaleScope } from
  "@/features/pos/station-pending-sale";
import { stationPost } from "@/features/pos/web-station-api";
import { WebStationCashCatalog } from "@/features/pos/web-station-cash-catalog";

type ActiveGrant = Extract<PosOperatorGrantResponse, { ok: true }>;
type Shift = NonNullable<ReturnType<typeof posStationShiftStatusSuccessSchema.parse>["shift"]>;

function cashMinor(value: string): number | null {
  if (!/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor <= 1_000_000_000_000
    ? minor : null;
}
function reasonOf(value: unknown) {
  return value && typeof value === "object" && "reason" in value
    ? String(value.reason) : "SERVICE_UNAVAILABLE";
}
const accessLostReasons = new Set(["GRANT_REVOKED", "GRANT_EXPIRED",
  "POLICY_CHANGED", "PERMISSION_CHANGED", "OPERATOR_LOCKED", "STATION_REVOKED"]);

export function WebStationShift({ identity, grant, storeId, registerId,
  lockAfterCheckout, onAccessLost }: {
  identity: PosDeviceIdentity; grant: ActiveGrant;
  storeId: string; registerId: string;
  lockAfterCheckout: boolean; onAccessLost: () => void;
}) {
  const [shift, setShift] = useState<Shift | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openingCash, setOpeningCash] = useState("0.00");
  const [openingNote, setOpeningNote] = useState("");
  const [countedCash, setCountedCash] = useState("");
  const [closingNote, setClosingNote] = useState("");
  const [message, setMessage] = useState("Checking register shift…");
  const busyRef = useRef(false);
  const hasCartRef = useRef(false);
  const onCartChange = useCallback((hasCart: boolean) => { hasCartRef.current = hasCart; }, []);
  const scope = stationSaleScope(identity.organizationId, identity.deviceId);

  const load = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      const raw = await stationPost<unknown>("shifts/status", identity,
        { grant: grant.grant });
      const parsed = posStationShiftStatusSuccessSchema.safeParse(raw);
      if (!parsed.success || parsed.data.organizationId !== identity.organizationId
        || parsed.data.deviceId !== identity.deviceId
        || parsed.data.storeId !== storeId || parsed.data.registerId !== registerId
        || parsed.data.operatorSessionId !== grant.sessionId) {
        if (accessLostReasons.has(reasonOf(raw))) onAccessLost();
        setReady(false); setMessage("Shift status is unavailable. Verify station access and retry.");
        return;
      }
      setShift(parsed.data.shift); setReady(true);
      setMessage(parsed.data.shift ? "Register shift is open."
        : "No open shift is assigned to this register.");
    } catch {
      setReady(false); setMessage("Shift status is unavailable. Check the connection and retry.");
    } finally { busyRef.current = false; setBusy(false); }
  }, [grant.grant, grant.sessionId, identity, onAccessLost, registerId, storeId]);

  useEffect(() => { void load(); }, [load]);

  async function openShift() {
    const amount = cashMinor(openingCash);
    if (busyRef.current || amount === null || grant.operator.kind !== "INDIVIDUAL_OPERATOR") return;
    busyRef.current = true; setBusy(true);
    try {
      const raw = await stationPost<unknown>("shifts/open", identity,
        { grant: grant.grant, openingCashMinor: amount,
          openingNote: openingNote.trim() });
      const parsed = posStationShiftOpenSuccessSchema.safeParse(raw);
      if (!parsed.success || parsed.data.operatorSessionId !== grant.sessionId) {
        if (accessLostReasons.has(reasonOf(raw))) onAccessLost();
        setMessage("Shift opening was not confirmed. Check shift status before retrying.");
        return;
      }
      setMessage("Register shift opened. Loading its custody details…");
    } catch { setMessage("Shift opening was not confirmed. Check shift status before retrying."); }
    finally { busyRef.current = false; setBusy(false); void load(); }
  }

  async function closeShift() {
    if (!shift || busyRef.current || grant.operator.kind !== "INDIVIDUAL_OPERATOR"
      || shift.custodianEmployeeId !== grant.operator.employeeId) return;
    const count = cashMinor(countedCash);
    if (count === null) { setMessage("Enter the counted drawer cash before closing."); return; }
    if (hasCartRef.current) {
      setMessage("Clear or complete the current cart before closing this shift.");
      return;
    }
    busyRef.current = true; setBusy(true);
    try {
      const pending = await readStationPendingSale(scope);
      if (pending) {
        setMessage("Resolve and acknowledge the station sale before closing this shift.");
        return;
      }
      const raw = await stationPost<unknown>("shifts/close", identity,
        { grant: grant.grant, shiftId: shift.id, countedCashMinor: count,
          closingNote: closingNote.trim() });
      const parsed = posStationShiftCloseSuccessSchema.safeParse(raw);
      if (!parsed.success || parsed.data.shiftId !== shift.id
        || parsed.data.operatorSessionId !== grant.sessionId
        || parsed.data.countedCashMinor !== count) {
        if (accessLostReasons.has(reasonOf(raw))) onAccessLost();
        setMessage("Shift close was not confirmed. Retry the same count or review the shift audit.");
        return;
      }
      setShift(null); setCountedCash(""); setClosingNote("");
      setMessage(`Shift closed. Expected cash ${parsed.data.expectedCashMinor / 100}, counted ${count / 100}, difference ${parsed.data.differenceMinor / 100}.`);
    } catch {
      setMessage("Shift close was not confirmed. Retry the same count or review the shift audit.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  return <section className="space-y-4 border-t pt-4" aria-labelledby="station-shift-title">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="station-shift-title" className="font-semibold">Register shift</h2>
      <Button type="button" variant="outline" size="sm" disabled={busy}
        onClick={() => { void load(); }}>Refresh shift</Button>
    </div>
    <p role="status" className="text-sm">{message}</p>
    {ready && !shift ? grant.operator.kind === "INDIVIDUAL_OPERATOR" ?
      <div className="space-y-3 rounded-md border p-3">
        <div className="space-y-1"><Label htmlFor="station-opening-cash">Opening cash</Label>
          <Input id="station-opening-cash" inputMode="decimal" value={openingCash}
            onChange={(event) => setOpeningCash(event.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="station-opening-note">Opening note (optional)</Label>
          <Input id="station-opening-note" maxLength={500} value={openingNote}
            onChange={(event) => setOpeningNote(event.target.value)} /></div>
        <Button type="button" disabled={busy || cashMinor(openingCash) === null}
          onClick={() => { void openShift(); }}>Open register shift</Button>
      </div> : <p className="text-sm">An identifiable manager must open this
        drawer before shared operators can sell.</p> : null}
    {ready && shift ? <>
      <p className="text-sm">Open shift {shift.id.slice(0, 8)} · Custodian
        {shift.custodianEmployeeId === grant.operator.employeeId ? " is this operator"
          : " is another authorized employee"}.</p>
      <WebStationCashCatalog identity={identity} grant={grant}
        storeId={storeId} registerId={registerId}
        lockAfterCheckout={lockAfterCheckout} onAccessLost={onAccessLost}
        onCartChange={onCartChange} />
      {grant.operator.kind === "INDIVIDUAL_OPERATOR"
        && shift.custodianEmployeeId === grant.operator.employeeId ?
          <div className="space-y-3 rounded-md border p-3">
            <h3 className="font-medium">Close register shift</h3>
            <div className="space-y-1"><Label htmlFor="station-counted-cash">Counted cash</Label>
              <Input id="station-counted-cash" inputMode="decimal" value={countedCash}
                onChange={(event) => setCountedCash(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="station-closing-note">Closing note (optional)</Label>
              <Input id="station-closing-note" maxLength={500} value={closingNote}
                onChange={(event) => setClosingNote(event.target.value)} /></div>
            <Button type="button" variant="outline" disabled={busy || cashMinor(countedCash) === null}
              onClick={() => { void closeShift(); }}>Close register shift</Button>
          </div> : null}
    </> : null}
  </section>;
}
