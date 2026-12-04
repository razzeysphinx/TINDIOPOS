"use client";
import {inspectWebWorkspaceRoute} from "./web-station-workspace-store";
import {WebStationSupportingWorkspace} from './web-station-supporting-workspace';
import {WebStationOperations} from "./web-station-operations";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  posStationShiftCloseSuccessSchema, posStationShiftOpenSuccessSchema,
  posStationShiftStatusSuccessSchema,
  POS_STATION_SECTIONS, POS_STATION_CASH_HANDOFF, createStationActionGate, type PosStationSection,
} from "@tindio/contracts/station-shift";
import { rememberStationReceipt, type StationReceiptReference } from "@tindio/contracts/station-receipt";
import { formatStationCashMinor } from "@tindio/contracts/station-checkout-outcome";
import type { PosOperatorGrantResponse } from "@tindio/contracts/station-operator";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Menu } from "lucide-react";
import styles from "./web-station.module.css";
import type { PosDeviceIdentity } from "@/features/offline/offline-store";
import { readStationPayIn, readStationPendingSale, readStationCashDraft, stationSaleScope } from
  "@/features/pos/station-pending-sale";
import { stationPost } from "@/features/pos/web-station-api";
import { WebStationCashCatalog } from "@/features/pos/web-station-cash-catalog";
import { WebStationReceipts } from "./web-station-receipts";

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
  const [supportMode,setSupportMode]=useState<boolean|null>(grant.operator.kind==='INDIVIDUAL_OPERATOR'?null:false);
  const [shift, setShift] = useState<Shift | null>(null);
  const [cashBlocked,setCashBlocked]=useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openingCash, setOpeningCash] = useState("0.00");
  const [openingNote, setOpeningNote] = useState("");
  const [countedCash, setCountedCash] = useState("");
  const [closingNote, setClosingNote] = useState("");
  const [message, setMessage] = useState("Checking register shift…");
  const [destination, setDestination] = useState<PosStationSection>("sell");
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [receipts, setReceipts] = useState<StationReceiptReference[]>([]);
  const [closeRequested, setCloseRequested] = useState(false);
  const [currency, setCurrency] = useState<string | null>(null);
  const [operationGate] = useState(createStationActionGate);
  const rememberReceipt = useCallback((receipt: StationReceiptReference) => setReceipts(previous => rememberStationReceipt(previous, receipt)), []);
  const rememberCurrency = useCallback((value: string) => setCurrency(value), []);
  const busyRef = useRef(false);
  const hasCartRef = useRef(false);
  const knownShiftId = useRef<string | null>(null);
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
      if (knownShiftId.current !== (parsed.data.shift?.id ?? null)) {
        setCloseRequested(false); setCountedCash(""); setClosingNote("");
      }
      knownShiftId.current = parsed.data.shift?.id ?? null;
      setShift(parsed.data.shift); setReady(true);
      setMessage(parsed.data.shift ? "Register shift is open."
        : "No open shift is assigned to this register.");
    } catch {
      setReady(false); setMessage("Shift status is unavailable. Check the connection and retry.");
    } finally { busyRef.current = false; setBusy(false); }
  }, [grant.grant, grant.sessionId, identity, onAccessLost, registerId, storeId]);

  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);

  useEffect(()=>{let active=true;const inspect=()=>{void inspectWebWorkspaceRoute(identity).then(route=>{if(active)setSupportMode(grant.operator.kind==='INDIVIDUAL_OPERATOR'&&route!=='legacy');}).catch(()=>{if(active){setSupportMode(null);setMessage('Saved workspace custody could not be read. Restore access before continuing.');}});};inspect();window.addEventListener('tindio-station-workspace-changed',inspect);return()=>{active=false;window.removeEventListener('tindio-station-workspace-changed',inspect);};},[identity,grant.sessionId,grant.operator.kind]);
  async function openShift() {
    const amount = cashMinor(openingCash);
    if (busyRef.current || amount === null || grant.operator.kind !== "INDIVIDUAL_OPERATOR") return;
    if (openingNote.trim().length === 1) { setMessage("Use at least two characters for an optional note."); return; }
    const release = operationGate.tryAcquire();
    if (!release) return;
    busyRef.current = true; setBusy(true);
    try {
      if (await inspectWebWorkspaceRoute(identity)==='saved-workspace') { setMessage("Complete or discard the saved workspace and acknowledge its checkout before opening a shift."); return; }
      if (await readStationPayIn(scope)) { setMessage("Recover and acknowledge the saved cash addition before opening a shift."); return; }
      if (await readStationPendingSale(scope)) { setMessage("Resolve and acknowledge the saved checkout before opening a shift."); return; }
      setReady(false);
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
    finally { release(); busyRef.current = false; setBusy(false); void load(); }
  }

  async function closeShift() {
    if (!closeRequested || !shift || busyRef.current || grant.operator.kind !== "INDIVIDUAL_OPERATOR"
      || shift.custodianEmployeeId !== grant.operator.employeeId) return;
    const count = cashMinor(countedCash);
    if (count === null) { setMessage("Enter the counted drawer cash before closing."); return; }
    if (closingNote.trim().length === 1) { setMessage("Use at least two characters for an optional note."); return; }
    if (hasCartRef.current) {
      setMessage("Clear or complete the current cart before closing this shift.");
      return;
    }
    const release = operationGate.tryAcquire();
    if (!release) return;
    busyRef.current = true; setBusy(true);
    try {
      if (await inspectWebWorkspaceRoute(identity)==='saved-workspace') { setMessage("Complete or discard the saved workspace and acknowledge its checkout before closing this shift."); return; }
      const pending = await readStationPendingSale(scope);
      const draft = await readStationCashDraft(scope);
      if (pending || draft?.items.length || await readStationPayIn(scope)) {
        setMessage("Complete or discard the saved cart and acknowledge any checkout before closing this shift.");
        return;
      }
      setReady(false);
      const raw = await stationPost<unknown>("shifts/close", identity,
        { grant: grant.grant, shiftId: shift.id, countedCashMinor: count,
          closingNote: closingNote.trim() });
      const parsed = posStationShiftCloseSuccessSchema.safeParse(raw);
      if (!parsed.success || parsed.data.shiftId !== shift.id
        || parsed.data.operatorSessionId !== grant.sessionId
        || parsed.data.countedCashMinor !== count
        || parsed.data.differenceMinor !== parsed.data.countedCashMinor - parsed.data.expectedCashMinor) {
        if (accessLostReasons.has(reasonOf(raw))) onAccessLost();
        setMessage("Shift close is unconfirmed. Refresh shift status before another drawer action.");
        return;
      }
      setShift(null); setReady(true); setCloseRequested(false); setCountedCash(""); setClosingNote("");
      setMessage(`Shift closed. Expected ${formatStationCashMinor(parsed.data.expectedCashMinor, currency)}, counted ${formatStationCashMinor(count, currency)}, difference ${formatStationCashMinor(parsed.data.differenceMinor, currency)}.`);
    } catch {
      setMessage("Shift close is unconfirmed. Refresh shift status before another drawer action.");
    } finally { release(); busyRef.current = false; setBusy(false); }
  }

  return <section className="space-y-3" aria-label="POS workspace">
    <div className={styles.workspaceNavigation}>
      <Dialog.Root open={navigationOpen} onOpenChange={setNavigationOpen}>
        <DialogTrigger className="inline-flex min-h-12 items-center gap-2 rounded-md px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring" aria-label="Open POS menu"><Menu aria-hidden="true" className="size-5" />Menu</DialogTrigger>
        <DialogContent side="left" className="overflow-y-auto p-4">
          <DialogTitle className="mb-4 pr-10">TINDIO POS</DialogTitle>
          <nav aria-label="POS destinations" className="grid gap-2">{POS_STATION_SECTIONS.filter(item=>["sell","receipts","shift",...(supportMode?["tickets","transfers","time-clock","support"]:[])].includes(item.id)).map(item =>
            <Button key={item.id} type="button" className="justify-start" variant={destination === item.id ? "default" : "ghost"} aria-pressed={destination === item.id} onClick={() => { setDestination(item.id); setNavigationOpen(false); }}>{item.label}</Button>)}</nav>
        </DialogContent>
      </Dialog.Root>
      <h2 className="text-sm font-semibold">{POS_STATION_SECTIONS.find(item=>item.id===destination)?.label}</h2>
    </div>
    {supportMode===true?<WebStationSupportingWorkspace identity={identity} grant={grant} storeId={storeId} registerId={registerId} destination={destination} shiftId={ready&&shift?.custodianEmployeeId===grant.operator.employeeId?shift.id:null} currency={currency} operationGate={operationGate} onAccessLost={onAccessLost} onChanged={()=>void load()}/>:null}
    {supportMode===false?<WebStationOperations key={grant.sessionId} identity={identity} grant={grant} storeId={storeId} registerId={registerId} destination={destination} shiftId={ready && shift?.custodianEmployeeId===grant.operator.employeeId ? shift.id : null} currency={currency} operationGate={operationGate} onBlocked={setCashBlocked} onAcknowledged={load} />:null}
    {supportMode===false?<WebStationReceipts identity={identity} grant={grant} receipts={receipts} visible={destination === "receipts"} />:null}
    <div hidden={destination !== "shift" || supportMode===true&&!!shift} className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="station-shift-title" className="font-semibold">Register shift</h2>
      <Button type="button" variant="outline" size="sm" disabled={busy}
        onClick={() => { void load(); }}>Refresh shift</Button>
    </div>
    <p role="status" className="text-sm">{message}</p>
    <p className="text-sm text-muted-foreground">{POS_STATION_CASH_HANDOFF} <a className="underline" href="/back-office/shifts" target="_blank" rel="noopener noreferrer">Open Back Office shifts</a></p>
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
      <p className="text-sm text-muted-foreground">Shift open · Custodian
        {shift.custodianEmployeeId === grant.operator.employeeId ? " is this operator"
          : " is another authorized employee"}.</p>
      {grant.operator.kind === "INDIVIDUAL_OPERATOR"
        && shift.custodianEmployeeId === grant.operator.employeeId ?
          <div className="space-y-3 rounded-md border p-3">
            <h3 className="font-medium">Close register shift</h3>
            <div className="space-y-1"><Label htmlFor="station-counted-cash">Counted cash</Label>
              <Input id="station-counted-cash" inputMode="decimal" value={countedCash} disabled={busy || closeRequested}
                onChange={(event) => setCountedCash(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="station-closing-note">Closing note (optional)</Label>
              <Input id="station-closing-note" maxLength={500} value={closingNote} disabled={busy || closeRequested}
                onChange={(event) => setClosingNote(event.target.value)} /></div>
            {closeRequested ? <><p>Close this drawer with counted cash {formatStationCashMinor(cashMinor(countedCash) ?? 0, currency)}? Complete or discard saved work first.</p>
              <Button type="button" disabled={busy} onClick={() => { void closeShift(); }}>Confirm shift close</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setCloseRequested(false)}>Keep shift open</Button></>
              : <Button type="button" variant="outline" disabled={busy || cashMinor(countedCash) === null}
                onClick={() => setCloseRequested(true)}>Close register shift</Button>}
          </div> : null}
    </> : null}
    </div>
    <div hidden={destination !== "sell" && (destination !== "tickets" || supportMode===true)}>
      {!ready ? <p role="status">Refresh shift status in Shift and cash before another drawer action.</p> : null}
      <WebStationCashCatalog destination={supportMode?"sell":destination} identity={identity} grant={grant}
        storeId={storeId} registerId={registerId} lockAfterCheckout={lockAfterCheckout}
        onAccessLost={onAccessLost} onCartChange={onCartChange} operationGate={operationGate} onReceipt={rememberReceipt} onCurrency={rememberCurrency}
        canSell={(supportMode===true||supportMode===false&&!cashBlocked) && ready && !busy && !!shift && (grant.operator.kind === "SHARED_LOCATION_OPERATOR" || shift.custodianEmployeeId === grant.operator.employeeId)} />
    </div>
  </section>;
}
