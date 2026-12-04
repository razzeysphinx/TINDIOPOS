"use client";

import {stationEntryRoute} from "@tindio/contracts/station-operator";
import {PosV2TerminalShell} from "./pos-v2-terminal-shell";
import {hasCustody} from "@/features/offline/browser-custody";
import {STATION_CONNECTION_COPY} from "@tindio/contracts/station-connectivity";
import {WebStationPinPad} from "./web-station-pin-pad";
import {assertStationPayInOwner} from "@tindio/contracts/station-operations";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  POS_STATION_ACCESS_MESSAGES as recovery,
  isNamedStationAccess, POS_ACCESS_PRESENTATION, POS_CASHIER_COPY as copy, OWNER_PIN_ACCESS_HELP,
  type PosEligibleOperator, type PosOperatorGrantResponse, type PosOperatorListResponse,
  type PosStationBootstrapResponse,
} from "@tindio/contracts/station-operator";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { listPosDeviceIdentities, type PosDeviceIdentity } from "@/features/offline/offline-store";
import { stationPost, stationConnection } from "@/features/pos/web-station-api";
import { WebStationShift } from "@/features/pos/web-station-shift";
import { readStationPendingSale, readStationPayIn, readStationCashDraft, stationSaleScope } from "@/features/pos/station-pending-sale";
import styles from "./web-station.module.css";

type ReadyBootstrap = Extract<PosStationBootstrapResponse, { ok: true }>;
type ActiveGrant = Extract<PosOperatorGrantResponse, { ok: true }>;

export function WebStationAccess() {
  const [identities, setIdentities] = useState<PosDeviceIdentity[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [heldStationIds, setHeldStationIds] = useState<string[]>([]);
  const [accountEntry,setAccountEntry]=useState(false);
  const [station, setStation] = useState<ReadyBootstrap | null>(null);
  const [operators, setOperators] = useState<PosEligibleOperator[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [pin, setPin] = useState("");
  const [connectionLost,setConnectionLost]=useState(false);
  const verifying=useRef(false);
  const liveGrant=useRef<ActiveGrant|null>(null);
  const [pinHelp, setPinHelp] = useState(false);
  const [operatorMenuOpen, setOperatorMenuOpen] = useState(false);
  const [enrollmentLoaded, setEnrollmentLoaded] = useState(false);
  const [grant, setGrant] = useState<ActiveGrant | null>(null);
  const [status, setStatus] = useState("Checking enrolled stations…");
  const [busy, setBusy] = useState(false);
  const lastActivityAt = useRef(0);
  const refreshing = useRef(false);
  const grantGeneration = useRef(0);
  const mounted = useRef(false);
  const identity = identities.find((item) => item.organizationId === selectedId) ?? null;
  const visibleOperators = operators.filter((operator) =>
    `${operator.displayName} ${operator.employeeNumber}`.toLocaleLowerCase()
      .includes(employeeSearch.trim().toLocaleLowerCase()));

  useEffect(()=>{liveGrant.current=grant;},[grant]);
  useEffect(() => {
    mounted.current = true;
    const hide = () => { if (document.hidden) { grantGeneration.current += 1; setPin(""); } };
    document.addEventListener("visibilitychange", hide);
    return () => { mounted.current = false; grantGeneration.current += 1; document.removeEventListener("visibilitychange", hide); };
  }, []);

  useEffect(() => {
    let active = true;
    void listPosDeviceIdentities().then(async (found) => {
      const held = (await Promise.all(found.map(async item => {
        const scope = stationSaleScope(item.organizationId, item.deviceId);
        const records = await Promise.all([readStationPendingSale(scope), readStationCashDraft(scope), readStationPayIn(scope)]);
        return records.some(Boolean) ? item.organizationId : null;
      }))).filter((id): id is string => id !== null);
      if (!active) return;
      setEnrollmentLoaded(true);
      setIdentities(found);
      setHeldStationIds(held);
      setSelectedId(held[0] ?? found[0]?.organizationId ?? "");
      setStatus(found.length ? "Select an enrolled station to continue." :
        "This browser has no enrolled station. Ask an authorized manager to enroll it.");
    }).catch(() => { if (active) { setEnrollmentLoaded(true); setStatus("Station storage is unavailable. Check browser storage and retry."); } });
    return () => { active = false; };
  }, []);

  const bootstrap = useCallback(async () => {
    if(!identity||verifying.current||document.hidden)return;
    verifying.current=true;
    const generation=++grantGeneration.current;
    const current=()=>mounted.current&&generation===grantGeneration.current&&!document.hidden;
    setBusy(true);setAccountEntry(false);setStation(null);setGrant(null);setPin("");setOperators([]);setOperatorMenuOpen(false);
    setStatus("Verifying station…");
    let recoveringStationWork=false;
    try{
      const result=await stationPost<PosStationBootstrapResponse>("bootstrap",identity);
      if(!current())return;
      if(!result.ok){setStatus(recovery[result.reason]??"Station verification failed. Ask a manager for help.");return;}
      if(result.organizationId!==identity.organizationId||result.deviceId!==identity.deviceId){setStatus("Station identity did not match. Ask a manager to review enrollment.");return;}
      if(result.policy.mode==="OWNER_QUICK_ACCESS"&&process.env.NEXT_PUBLIC_TINDIO_OWNER_ACCESS_ENABLED!=="true"){setStatus("Owner access is not enabled on this app. Ask an owner to review station access.");return;}
      if(stationEntryRoute(result.policy,false)==="ACCOUNT"){
        const held=await hasCustody("tindio-station-sales",3,["pending-cash-sales","station-cash-pay-ins","station-cash-drafts"],()=>true);
        if(!current())return;
        if(!held){setStation(result);setConnectionLost(false);setAccountEntry(true);setStatus("Opening authorized POS…");return;}
        recoveringStationWork=true;
      }
      if(isNamedStationAccess(result.policy.mode)){
        const list=await stationPost<PosOperatorListResponse>("operators",identity);
        if(!current())return;
        if(!list.ok){setStatus(recovery[list.reason]??"Operator list is unavailable.");return;}
        setOperators(list.operators);setEmployeeId(list.operators[0]?.employeeId??"");
      }
      setStation(result);setConnectionLost(false);
      setStatus(recoveringStationWork?"Resolve saved station work with its original operator PIN before opening account POS.":"Station verified. Enter an operator PIN to unlock.");
    }catch{if(current()){setConnectionLost(true);setStatus(STATION_CONNECTION_COPY.reconnect);}}
    finally{verifying.current=false;if(current())setBusy(false);}
  },[identity]);

  useEffect(()=>{
    if(!identity)return;
    const lose=(kind:"CONNECTION_LOST"|"ACCESS_CHANGED")=>{
      grantGeneration.current+=1;
      const captured=liveGrant.current;liveGrant.current=null;
      setGrant(null);setPin("");setStation(null);setBusy(false);setPinHelp(false);
      setConnectionLost(kind==="CONNECTION_LOST");
      setStatus(kind==="ACCESS_CHANGED"?STATION_CONNECTION_COPY.changed:STATION_CONNECTION_COPY.reconnect);
      if(captured)void stationPost("operator/lock",identity,{grant:captured.grant}).catch(()=>undefined);
    };
    const unsubscribe=stationConnection.subscribe(event=>{if(event.organizationId===identity.organizationId&&event.deviceId===identity.deviceId)lose(event.kind);});
    const offline=()=>lose("CONNECTION_LOST");
    const online=()=>{if(!document.hidden)void bootstrap();};
    window.addEventListener("offline",offline);window.addEventListener("online",online);
    return ()=>{unsubscribe();window.removeEventListener("offline",offline);window.removeEventListener("online",online);};
  },[identity,bootstrap]);
  useEffect(()=>{
    if(!connectionLost)return;
    const timer=setInterval(()=>{if(navigator.onLine&&!document.hidden&&!verifying.current)void bootstrap();},10_000);
    return ()=>clearInterval(timer);
  },[connectionLost,bootstrap]);

  useEffect(() => {
    if (!identity) return;
    const timer = setTimeout(() => void bootstrap(), 0);
    return () => clearTimeout(timer);
  }, [identity, bootstrap]);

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

  const lockRef = useRef(lock);
  useEffect(() => { lockRef.current = lock; }, [lock]);
  const onAccessLost = useCallback(() => { void lockRef.current(); }, []);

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

  async function switchOperator() {
    if (!identity || !grant || busy) return;
    setBusy(true);
    try {
      const draft = await readStationCashDraft(stationSaleScope(identity.organizationId, identity.deviceId));
      if (draft || await readStationPayIn(stationSaleScope(identity.organizationId,identity.deviceId))) {
        setStatus("Explicitly discard the saved unsent cart before switching operators. Lock station keeps it for its original operator.");
        return;
      }
      await lock();
    } catch { setStatus("Saved cart access could not be verified. Lock the station and ask a manager for help."); }
    finally { setBusy(false); }
  }

  const pinAttempt = useRef(false);
  async function unlock(submittedPin = pin) {
    if (!identity || !station || busy || pinAttempt.current || document.hidden || submittedPin.length < station.policy.pinMinLength) return;
    const generation = grantGeneration.current;
    const current = () => mounted.current && generation === grantGeneration.current && !document.hidden;
    const pinOnly = station.policy.pinOnlyEntry === true && !pinHelp;
    pinAttempt.current = true;
    setBusy(true); setStatus("Checking PIN…"); setPin("");
    try {
      const draft = await readStationCashDraft(stationSaleScope(identity.organizationId, identity.deviceId));
      if (!current()) return;
      const cash=await readStationPayIn(stationSaleScope(identity.organizationId,identity.deviceId));
      const kind = isNamedStationAccess(station.policy.mode) ? "INDIVIDUAL_OPERATOR" : "SHARED_LOCATION_OPERATOR";
      const result = await stationPost<PosOperatorGrantResponse>(
        pinOnly ? "unlock/pin" : isNamedStationAccess(station.policy.mode) ? "unlock/employee" : "unlock/shared",
        identity, pinOnly ? { pin: submittedPin } : isNamedStationAccess(station.policy.mode) ? { employeeId, pin: submittedPin } : { pin: submittedPin },
      );
      if (!current()) {
        if (result.ok) await stationPost("operator/lock", identity, { grant: result.grant });
        return;
      }
      setPin("");
      if (!result.ok) { setStatus(recovery[result.reason] ?? "Unlock was denied. Ask a manager for help."); return; }
      if (result.policyVersion !== station.policy.version || !Number.isFinite(Date.parse(result.expiresAt)) || Date.parse(result.expiresAt) <= Date.now()
        || result.operator.kind !== kind || (!pinOnly && result.operator.employeeId !== (kind === "INDIVIDUAL_OPERATOR" ? employeeId : null))) {
        await stationPost("operator/lock", identity, { grant: result.grant });
        if (current()) setStatus("Operator access changed. Verify this station before unlocking again.");
        return;
      }
      try {
        if(cash)assertStationPayInOwner(cash,{organizationId:identity.organizationId,deviceId:identity.deviceId,storeId:station.storeId,registerId:station.registerId,employeeId:result.operator.employeeId});
        if(draft&&(draft.storeId!==station.storeId||draft.registerId!==station.registerId||draft.operatorKind!==result.operator.kind||draft.employeeId!==result.operator.employeeId))throw new Error("This saved cart belongs to another operator.");
      } catch {
        await stationPost("operator/lock",identity,{grant:result.grant});
        setStatus("Saved work belongs to another operator. Its original operator must enter their PIN to recover it.");return;
      }
      lastActivityAt.current = Date.now();
      grantGeneration.current += 1;
      setGrant(result); setPinHelp(false);
      setStatus(`${result.operator.displayName} unlocked this station.`);
    } catch { if (current()) {setPin(""); setStatus(recovery.SERVICE_UNAVAILABLE);} }
    finally { pinAttempt.current = false; if (mounted.current) setBusy(false); }
  }

  if(accountEntry&&station&&identity&&station.policy.pinRequired===false)return <PosV2TerminalShell key={station.organizationId} requiredOrganizationId={station.organizationId} requiredDeviceId={identity.deviceId}/>;
  if (!grant && !pinHelp && (identity || !enrollmentLoaded)) return <main className="flex min-h-svh flex-col items-center border-t-3 border-primary bg-white px-6 py-8">
    <p className="text-center text-3xl font-extrabold tracking-widest text-primary">TINDIO</p>
    <div className="flex w-full max-w-xl flex-1 flex-col justify-center py-8">
      {station?<WebStationPinPad clean value={pin} minimum={station.policy.pinMinLength}
        length={(station.policy.pinOnlyEntry && station.policy.mode==="INDIVIDUAL_OPERATOR_PIN" && station.policy.pinMinLength===4 ? 4 : isNamedStationAccess(station.policy.mode)?operators.find(item=>item.employeeId===employeeId)?.pinLength:station.policy.pinLength)??null}
        label="PIN" disabled={busy||(!station.policy.pinOnlyEntry&&isNamedStationAccess(station.policy.mode)&&!employeeId)}
        onChange={setPin} onComplete={value=>void unlock(value)} />:busy?<p role="status" className="text-center">Opening POS…</p>:null}
      {!station&&!busy?<><p className="text-center">{STATION_CONNECTION_COPY.browser}</p><Button type="button" className="mt-4" onClick={()=>void bootstrap()}>{STATION_CONNECTION_COPY.retry}</Button></>:null}
      {!busy&&status&&!["Checking enrolled stations…","Station verified. Enter an operator PIN to unlock.","Station locked. Enter a PIN to switch or resume."].includes(status)?<p role="status" className="mt-4 text-center text-sm">{status}</p>:null}
    </div>
    <button type="button" aria-label="PIN help" className="min-h-12 min-w-12 self-end text-2xl" onClick={()=>setPinHelp(true)}>⋯</button>
  </main>;
  return <main className={`${styles.shell} min-h-svh bg-background ${grant ? '' : 'px-4 py-4 sm:px-6'}`}>
    <section className={grant ? styles.workspace : `${styles.locked} mx-auto space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-6`}>
      {process.env.NEXT_PUBLIC_TINDIO_UPX_PREVIEW === "true" ? <p className="rounded-md bg-amber-100 p-2 text-xs text-amber-950" role="status">PREVIEW · sample data · no real payments</p> : null}
      <div className={styles.header}><div className={styles.identity}>
        <h1 className="text-sm font-semibold">{grant ? "TINDIO POS" : station?.deviceName || "Operator access"}</h1>
        {station ? <p className="text-xs text-muted-foreground">{grant ? `${station.deviceName} · ${grant.operator.displayName}` : POS_ACCESS_PRESENTATION[station.policy.mode].name}</p> : null}</div>
        {grant ? <Dialog.Root open={operatorMenuOpen} onOpenChange={setOperatorMenuOpen}>
          <DialogTrigger type="button" className="inline-flex min-h-12 items-center justify-center rounded-md border bg-card px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">Operator</DialogTrigger>
          <DialogContent className="space-y-4 p-5">
            <DialogTitle className="pr-8">Operator</DialogTitle><p className="text-sm text-muted-foreground">{grant.operator.displayName}</p>
            <div className="grid gap-2"><Button type="button" variant="outline" onClick={() => { setOperatorMenuOpen(false); void lock(); }}>{copy.lock}</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => { setOperatorMenuOpen(false); void switchOperator(); }}>{copy.switchOperator}</Button></div>
          </DialogContent>
        </Dialog.Root> : null}
      </div>
      <p role="status" aria-live="polite" className={grant && status.endsWith("unlocked this station.") ? "sr-only" : "text-sm text-muted-foreground"}>{status}</p>
      {identities.length > 1 ? <div className="space-y-2"><Label htmlFor="station-choice">Enrolled organization</Label>
        <select id="station-choice" className="w-full rounded-md border bg-background p-3"
          disabled={busy || Boolean(grant)}
          value={selectedId} onChange={(event) => { setSelectedId(event.target.value); setStation(null); setGrant(null); }}>
          {identities.map((item) => <option key={item.organizationId} value={item.organizationId}
            disabled={heldStationIds.length > 0 && !heldStationIds.includes(item.organizationId)}>
            {item.binding?.deviceName || "Prepared station"}
          </option>)}
        </select></div> : null}
      {identity && !station ? <Button type="button" disabled={busy} onClick={() => { void bootstrap(); }}>
        {busy ? "Verifying…" : "Verify station"}</Button> : null}
      {station ? <div className="space-y-5">
        {grant ? <div className="space-y-3">
          {identity ? <WebStationShift key={grant.sessionId} identity={identity} grant={grant}
            storeId={station.storeId} registerId={station.registerId}
            lockAfterCheckout={station.policy.lockAfterCheckout}
            onAccessLost={onAccessLost} /> : null}
        </div> : <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void unlock(); }}>
          {station.policy.mode==="OWNER_QUICK_ACCESS"?<p className="text-sm">{OWNER_PIN_ACCESS_HELP}</p>:null}
          {isNamedStationAccess(station.policy.mode) ? <div className="space-y-2">
            {operators.length > 8 ? <><Label htmlFor="station-employee-search">Find employee</Label>
              <Input id="station-employee-search" type="search" value={employeeSearch}
                autoComplete="off" onChange={(event) => setEmployeeSearch(event.target.value)} /></> : null}
            {operators.length===1&&!employeeSearch ? <p className="font-semibold">{operators[0].displayName}</p> : null}<Label className={operators.length===1&&!employeeSearch ? "sr-only" : undefined} htmlFor="station-employee">{station.policy.mode==="OWNER_QUICK_ACCESS"?"Owner":"Employee"}</Label>
            <select style={operators.length===1&&!employeeSearch ? { display: "none" } : undefined} id="station-employee" value={visibleOperators.some((operator) => operator.employeeId === employeeId) ? employeeId : ""}
              onChange={(event) => { setEmployeeId(event.target.value); setPin(""); }}
              className="w-full rounded-md border bg-background p-3">
              {!visibleOperators.some((operator) => operator.employeeId === employeeId)
                ? <option value="">{station.policy.mode==="OWNER_QUICK_ACCESS"?"Select an owner":"Select an employee"}</option> : null}
              {visibleOperators.map((operator) => <option key={operator.employeeId} value={operator.employeeId}
                disabled={!operator.pinReady}>{operator.displayName}{operator.pinReady ? "" : " · PIN setup needed"}</option>)}
            </select>{!visibleOperators.length ? <p>{station.policy.mode==="OWNER_QUICK_ACCESS"?"No eligible owner is assigned to this location. Ask an owner to review station access.":"No matching employees."}</p> : null}</div>
            : <p className="text-sm">Shared activity is recorded as a shared location operator, not an individual employee.</p>}
          <WebStationPinPad value={pin} minimum={station.policy.pinMinLength} length={(isNamedStationAccess(station.policy.mode) ? visibleOperators.find(item => item.employeeId === employeeId)?.pinLength : station.policy.pinLength) ?? null} label={POS_ACCESS_PRESENTATION[station.policy.mode].pinLabel} disabled={busy || (isNamedStationAccess(station.policy.mode) && !visibleOperators.some(item => item.employeeId === employeeId && item.pinReady))} onChange={setPin} onComplete={value => void unlock(value)} />
          <Button type="button" variant="ghost" disabled={busy}
            onClick={() => { void bootstrap(); }}>Verify again</Button>
        </form>}
      </div> : null}
    </section>
  </main>;
}
