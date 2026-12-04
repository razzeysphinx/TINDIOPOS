"use client";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { assertStationPayInOwner, recoverStationPayIn, stationOperationResultSchema, type StationPayInIntent, type StationHistory, type StationOperation, STATION_PAY_IN_RECOVERY_HELP } from "@tindio/contracts/station-operations";
import { stationReceiptMatchesCheckout, type PosStationReceiptDetail } from "@tindio/contracts/station-receipt";
import { formatStationCashMinor } from "@tindio/contracts/station-checkout-outcome";
import type { StationActionGate } from "@tindio/contracts/station-shift";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PosDeviceIdentity } from "@/features/offline/offline-store";
import type { PosOperatorGrantResponse } from "@tindio/contracts/station-operator";
import { readStationPayIn, reserveStationPayIn, settleStationPayIn, acknowledgeStationPayIn, stationSaleScope } from "./station-pending-sale";
import { stationPost } from "./web-station-api";
import { posStationReceiptDetailSchema } from "@tindio/contracts/station-receipt";
type Grant = Extract<PosOperatorGrantResponse, {
    ok: true;
}>;
const amountMinor = (value: string) => /^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$/.test(value) ? Math.round(Number(value) * 100) : null;
const newKey = () => crypto.randomUUID();
export function WebStationOperations({ identity, grant, storeId, registerId, destination, shiftId, currency, operationGate, onBlocked, onAcknowledged }: {
    identity: PosDeviceIdentity;
    grant: Grant;
    storeId: string;
    registerId: string;
    destination: string;
    shiftId: string | null;
    currency: string | null;
    operationGate: StationActionGate;
    onBlocked: (value: boolean) => void;
    onAcknowledged: () => void;
}) {
    const onActivity = () => { };
    const actor = { organizationId: identity.organizationId, deviceId: identity.deviceId, storeId, registerId, employeeId: grant.operator.employeeId };
    const scope = stationSaleScope(identity.organizationId, identity.deviceId);
    const store = useMemo(() => ({ read: () => readStationPayIn(scope), reserve: reserveStationPayIn, settle: (key: string, result: Parameters<typeof settleStationPayIn>[2]) => settleStationPayIn(scope, key, result), acknowledge: (key: string, employee: string) => acknowledgeStationPayIn(scope, key, employee) }), [scope]);
    const send = useCallback(async (operation: StationOperation) => {
        const parsed = stationOperationResultSchema.safeParse(await stationPost("operations", identity, { grant: grant.grant, operation }));
        if (!parsed.success)
            throw new Error("The station service could not confirm this request. Check the saved outcome before trying again.");
        const result = parsed.data;
        if (result.organizationId !== identity.organizationId || result.deviceId !== identity.deviceId || result.storeId !== storeId || result.registerId !== registerId || result.currentOperatorSessionId !== grant.sessionId)
            throw new Error("Station operation scope changed.");
        return result;
    }, [identity, grant.grant, grant.sessionId, storeId, registerId]);
    const receiptDetail = async (receiptId: string) => posStationReceiptDetailSchema.parse(await stationPost("receipts/detail", identity, { grant: grant.grant, receiptId }));
    const [cap, setCap] = useState<{
        cashPayIn: boolean;
        receiptHistory: boolean;
    } | null>(null);
    const [intent, setIntent] = useState<StationPayInIntent | null>(null);
    const [cash, setCash] = useState("");
    const [reason, setReason] = useState("");
    const [confirm, setConfirm] = useState<"add" | "cancel" | null>(null);
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const [history, setHistory] = useState<StationHistory | null>(null);
    const [search, setSearch] = useState("");
    const [detail, setDetail] = useState<PosStationReceiptDetail | null>(null);
    const generation = useRef(0);
    const historyGeneration = useRef(0);
    const currentRef = useRef({ grant, send });
    useEffect(() => { currentRef.current = { grant, send }; }, [grant, send]);
    const visibleRef = useRef(destination);
    const cashInFlight = useRef(false);
    useEffect(() => { visibleRef.current = destination; }, [destination]);
    useEffect(() => {
        const epoch = ++generation.current;
        let mounted = true;
        const timer = setTimeout(() => { setCap(null); setIntent(null); setHistory(null); setDetail(null); setBusy(false); setConfirm(null); }, 0);
        void (async () => {
            try {
                const saved = await store.read();
                if (saved)
                    assertStationPayInOwner(saved, actor);
                if (mounted && generation.current === epoch) {
                    setIntent(saved);
                    onBlocked(Boolean(saved));
                }
            }
            catch {
                if (mounted && generation.current === epoch) {
                    onBlocked(true);
                    setMessage("Saved cash work needs its original operator or authorized review. Selling remains blocked.");
                }
            }
            try {
                const result = await currentRef.current.send({ action: "capabilities" });
                if (mounted && generation.current === epoch && result.kind === "CAPABILITIES")
                    setCap(result);
            }
            catch {
                if (mounted && generation.current === epoch)
                    setCap(null);
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Monotonic counters invalidate requests, not DOM nodes.
        return () => { mounted = false; clearTimeout(timer); generation.current++; historyGeneration.current++; };
        // Store and actor are scoped by the parent identity/session. Grant refresh alone must retain the workspace.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [store, grant.sessionId]);
    useEffect(() => {
        historyGeneration.current++;
        const timer = setTimeout(() => {
            setDetail(null);
            setConfirm(null);
            if (!cashInFlight.current) setBusy(false);
        }, 0);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- This monotonic counter intentionally invalidates pending requests during cleanup.
        return () => { clearTimeout(timer); historyGeneration.current++; };
    }, [destination]);
    async function refreshLocal(epoch: number) { const saved = await store.read(); if (saved)
        assertStationPayInOwner(saved, actor); if (epoch === generation.current) {
        setIntent(saved);
        onBlocked(Boolean(saved));
    } return saved; }
    async function act(action: "new" | "pay-in" | "pay-in-outcome" | "pay-in-cancel" | "ack") {
        const release = operationGate.tryAcquire();
        if (!release)
            return;
        const epoch = generation.current;
        cashInFlight.current = true;
        setBusy(true);
        setMessage("");
        onActivity();
        try {
            let saved = await store.read();
            if (saved)
                assertStationPayInOwner(saved, actor);
            if (action === "new") {
                const amount = amountMinor(cash);
                if (!cap?.cashPayIn || !shiftId || amount === null || amount <= 0 || reason.trim().length < 2 || actor.employeeId === null)
                    throw new Error("Enter a positive amount and a reason for your open drawer.");
                saved = { ...actor, employeeId: actor.employeeId, currencyCode: currency, payIn: { shiftId, amountMinor: amount, reason: reason.trim(), idempotencyKey: newKey(), originalSessionId: grant.sessionId }, state: "PENDING", result: null };
                await store.reserve(saved);
                await refreshLocal(epoch);
            }
            if (!saved)
                throw new Error("No saved cash addition is available.");
            if (action === "ack") {
                await store.acknowledge(saved.payIn.idempotencyKey, saved.employeeId);
                await refreshLocal(epoch);
                if (epoch === generation.current) {
                    setCash("");
                    setReason("");
                    setConfirm(null);
                    setMessage("Cash addition acknowledged.");
                    onAcknowledged();
                }
                return;
            }
            if ((action === "new" || action === "pay-in") && saved.payIn.originalSessionId !== currentRef.current.grant.sessionId)
                throw new Error("Check the original outcome. A new unlock cannot submit this cash addition again.");
            await recoverStationPayIn(store, currentRef.current.send, action === "new" ? "pay-in" : action);
            saved = await refreshLocal(epoch);
            if (epoch === generation.current) {
                setConfirm(null);
                setMessage(saved?.state === "PENDING" ? "No recorded outcome yet. Retry the same request in its original session, or cancel the unrecorded request." : saved?.state === "COMPLETED" ? "Cash addition recorded. Acknowledge the result before continuing." : "Request cancelled. No cash was recorded for this request. If cash is already in the drawer, record it again or remove it before closing.");
            }
        }
        catch (cause) {
            if (epoch === generation.current) {
                setMessage(cause instanceof Error ? cause.message : "Cash addition is unconfirmed. Keep it for recovery.");
                try {
                    await refreshLocal(epoch);
                }
                catch {
                    onBlocked(true);
                }
            }
        }
        finally {
            release();
            cashInFlight.current = false;
            if (epoch === generation.current)
                setBusy(false);
        }
    }
    async function refreshAccess() {
        const epoch = generation.current;
        onActivity();
        try {
            await refreshLocal(epoch);
            const result = await currentRef.current.send({ action: "capabilities" });
            if (epoch === generation.current && result.kind === "CAPABILITIES") {
                setCap(result);
                setMessage("Cash and receipt access refreshed.");
            }
        }
        catch {
            if (epoch === generation.current)
                setMessage("Cash and receipt access is unavailable. Reconnect or ask an authorized manager.");
        }
    }
    async function loadHistory(cursor: StationHistory["nextCursor"] = null) {
        const epoch = ++historyGeneration.current;
        setBusy(true);
        setDetail(null);
        setHistory(null);
        setMessage("Loading authorized receipt history…");
        onActivity();
        try {
            const result = await currentRef.current.send({ action: "receipt-history", search, cursor });
            if (epoch !== historyGeneration.current || visibleRef.current !== "receipts")
                return;
            if (result.kind !== "RECEIPT_HISTORY" || result.items.some(item => item.storeId !== actor.storeId || item.registerId !== actor.registerId || item.employeeId !== actor.employeeId || item.operatorKind !== grant.operator.kind))
                throw new Error("Receipt history scope changed.");
            setHistory(result);
            setMessage(result.items.length ? "Authorized receipt history loaded." : "No matching receipts for this operator and station.");
        }
        catch {
            if (epoch === historyGeneration.current)
                setMessage("Receipt history is unavailable or access was denied. Reconnect and retry. Recent unlock-session references remain below.");
        }
        finally {
            if (epoch === historyGeneration.current)
                setBusy(false);
        }
    }
    async function review(item: StationHistory["items"][number]) {
        const epoch = ++historyGeneration.current;
        setBusy(true);
        setDetail(null);
        setMessage("Verifying receipt…");
        onActivity();
        try {
            const result = await receiptDetail(item.receiptId);
            if (epoch !== historyGeneration.current || visibleRef.current !== "receipts")
                return;
            if (!stationReceiptMatchesCheckout(result, item))
                throw new Error("Receipt does not match history.");
            setDetail(result);
            setMessage("Receipt verified.");
        }
        catch {
            if (epoch === historyGeneration.current)
                setMessage("Receipt could not be verified. Access and saved work are unchanged.");
        }
        finally {
            if (epoch === historyGeneration.current)
                setBusy(false);
        }
    }
    return <section hidden={destination === "sell" && !intent && !message} className="space-y-3" aria-label="Cash recovery and receipt history">
    {intent ? <p role="status">Saved cash addition: {formatStationCashMinor(intent.payIn.amountMinor, intent.currencyCode)} · {{ PENDING: "Outcome unconfirmed", COMPLETED: "Recorded", CANCELLED: "Cancelled" }[intent.state]}. Open Shift and cash to recover or acknowledge it.</p> : null}
    <div hidden={destination !== "shift"} className="space-y-3 rounded-xl border p-4">
      <h3 className="font-semibold">Add cash to drawer</h3>
      {intent ? <><p>{STATION_PAY_IN_RECOVERY_HELP}</p><p>{intent.payIn.reason} · {formatStationCashMinor(intent.payIn.amountMinor, intent.currencyCode)}</p>
        {intent.state === "PENDING" ? <><Button disabled={busy || !cap?.cashPayIn} onClick={() => void act("pay-in-outcome")}>Check cash addition outcome</Button>
          {intent.payIn.originalSessionId === grant.sessionId ? <Button disabled={busy || !cap?.cashPayIn} onClick={() => void act("pay-in")}>Retry same cash addition</Button> : null}
          {confirm === "cancel" ? <><p>Cancel only if this request has not recorded cash? Recorded cash will be returned as completed.</p><Button disabled={busy || !cap?.cashPayIn} onClick={() => void act("pay-in-cancel")}>Confirm cancel unrecorded cash addition</Button><Button disabled={busy} onClick={() => setConfirm(null)}>Keep request</Button></> : <Button disabled={busy || !cap?.cashPayIn} onClick={() => setConfirm("cancel")}>Cancel unrecorded cash addition</Button>}
        </> : <Button disabled={busy} onClick={() => void act("ack")}>Acknowledge cash addition</Button>}</> :
            cap?.cashPayIn && shiftId ? <><label className="block">Cash addition amount<Input aria-label="Cash addition amount" inputMode="decimal" value={cash} onChange={event => { setCash(event.target.value); setConfirm(null); }} disabled={busy}/></label><label className="block">Cash addition reason<Input aria-label="Cash addition reason" maxLength={500} value={reason} onChange={event => { setReason(event.target.value); setConfirm(null); }} disabled={busy}/></label>
          {confirm === "add" ? <><p>Record {formatStationCashMinor(amountMinor(cash) ?? 0, currency)} added to this drawer for {reason.trim()}?</p><Button disabled={busy} onClick={() => void act("new")}>Confirm cash addition</Button><Button disabled={busy} onClick={() => setConfirm(null)}>Keep editing</Button></> : <Button disabled={busy || !(amountMinor(cash) ?? 0) || reason.trim().length < 2} onClick={() => setConfirm("add")}>Review cash addition</Button>}</> : <p>Cash additions require an eligible named operator, an owned open drawer, current permission and the verified station operations service. Ask an authorized manager if unavailable.</p>}
    </div>
    <div hidden={destination !== "receipts"} className="space-y-3 rounded-xl border p-4"><h3 className="font-semibold">Receipt history</h3><p>All pages of your receipts on this device and register, across unlock sessions. Online access and current receipt permission are required.</p>
      <label className="block">Receipt number<Input aria-label="History receipt number" inputMode="numeric" maxLength={18} value={search} onChange={event => { setSearch(event.target.value.replace(/\D/g, "")); setHistory(null); setDetail(null); historyGeneration.current++; if (!cashInFlight.current)
        setBusy(false); }}/></label>
      <Button disabled={busy || !cap?.receiptHistory} onClick={() => void loadHistory()}>Search receipt history</Button>
      {!cap?.receiptHistory ? <p>History service is unavailable or this operator lacks receipt access.</p> : null}
      {history?.items.map(item => <div key={item.receiptId}><Button variant="outline" disabled={busy} onClick={() => void review(item)}>Receipt {item.receiptNumber} · {formatStationCashMinor(item.totalMinor, item.currencyCode)}</Button><p className="text-sm">{new Date(item.issuedAt).toLocaleString()}</p></div>)}
      {history?.nextCursor ? <Button disabled={busy} onClick={() => void loadHistory(history.nextCursor)}>Older receipts</Button> : null}
      {detail ? <div aria-label="Historical receipt"><h4>Receipt {detail.receipt.number} · {detail.sale.operator.label}</h4>{detail.items.map(item => <p key={item.id}>{item.name} × {item.quantity} · {formatStationCashMinor(item.lineTotalMinor, detail.sale.currencyCode)}</p>)}<p>Total {formatStationCashMinor(detail.sale.totalMinor, detail.sale.currencyCode)}</p>{detail.payments.map(payment => <p key={payment.id}>{payment.name}: {formatStationCashMinor(payment.amountMinor, detail.sale.currencyCode)}{payment.tenderedMinor !== null ? ' · Received ' + formatStationCashMinor(payment.tenderedMinor, detail.sale.currencyCode) : ''}{payment.changeMinor !== null ? ' · Change ' + formatStationCashMinor(payment.changeMinor, detail.sale.currencyCode) : ''}</p>)}</div> : null}
    </div>
    {destination !== "sell" ? <Button disabled={busy} variant="outline" onClick={() => void refreshAccess()}>Refresh cash and receipt access</Button> : null}
    <p role="status" aria-live="polite">{message}</p>
  </section>;
}
