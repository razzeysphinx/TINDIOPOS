import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { assertStationPayInOwner, recoverStationPayIn, type StationPayInIntent, type StationHistory, type StationOperation, STATION_PAY_IN_RECOVERY_HELP } from "@tindio/contracts/station-operations";
import { stationReceiptMatchesCheckout, type PosStationReceiptDetail } from "@tindio/contracts/station-receipt";
import { formatStationCashMinor } from "@tindio/contracts/station-checkout-outcome";
import type { StationActionGate } from "@tindio/contracts/station-shift";
import * as Crypto from "expo-crypto";
import { Pressable, Text, TextInput, View } from "react-native";
import type { MobileDeviceIdentity } from "../device/device-store";
import { stationPayInStore } from "./station-pay-in-store";
import { stationOperation, stationReceiptDetail, type StationGrant } from "./station-api";
import { stationCashAmountMinor as amountMinor } from "./station-cash-amount";
const newKey = () => Crypto.randomUUID();
const touch = { minHeight: 48, padding: 12, borderWidth: 1, borderColor: "#c8d1c4", borderRadius: 8, justifyContent: "center" as const };
const input = { minHeight: 48, padding: 12, borderWidth: 1, borderColor: "#869783", borderRadius: 8, color: "#182d28" };
function NativeOperationButton({ label, onPress, disabled, onActivity }: {
    label: string;
    onPress: () => void;
    disabled: boolean;
    onActivity: () => void;
}) { return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} style={touch} onPress={() => { onActivity(); onPress(); }}><Text>{label}</Text></Pressable>; }
export function StationOperations({ identity, grant, storeId, registerId, destination, shiftId, currency, operationGate, onBlocked, onAcknowledged, onActivity }: {
    identity: MobileDeviceIdentity;
    grant: StationGrant;
    storeId: string;
    registerId: string;
    destination: string;
    shiftId: string | null;
    currency: string | null;
    operationGate: StationActionGate;
    onBlocked: (value: boolean) => void;
    onAcknowledged: () => void;
    onActivity: () => void;
}) {
    const actor = { organizationId: identity.organizationId, deviceId: identity.credential.deviceId, storeId, registerId, employeeId: grant.operator.employeeId };
    const store = useMemo(() => stationPayInStore(identity.organizationId, identity.credential.deviceId), [identity.organizationId, identity.credential.deviceId]);
    const send = useCallback(async (operation: StationOperation) => {
        const result = await stationOperation(identity, grant, operation);
        if (result.storeId !== storeId || result.registerId !== registerId)
            throw new Error("Station operation scope changed.");
        return result;
    }, [identity, grant, storeId, registerId]);
    const receiptDetail = (receiptId: string) => stationReceiptDetail(identity, grant, receiptId);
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
    if (destination === "sell" && !intent && !message) return null;
    return <View style={{ gap: 12 }}>
    {intent ? <Text accessibilityLiveRegion="polite">Saved cash addition: {formatStationCashMinor(intent.payIn.amountMinor, intent.currencyCode)} · {{ PENDING: "Outcome unconfirmed", COMPLETED: "Recorded", CANCELLED: "Cancelled" }[intent.state]}. Open Shift and cash to recover or acknowledge it.</Text> : null}
    <View style={{ display: destination === "shift" ? "flex" : "none", gap: 12 }}><Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 18 }}>Add cash to drawer</Text>
      {intent ? <><Text>{STATION_PAY_IN_RECOVERY_HELP}</Text><Text>{intent.payIn.reason} · {formatStationCashMinor(intent.payIn.amountMinor, intent.currencyCode)}</Text>
        {intent.state === "PENDING" ? <>{<NativeOperationButton label={"Check cash addition outcome"} onPress={() => void act("pay-in-outcome")} disabled={busy || !cap?.cashPayIn} onActivity={onActivity}/>}
          {intent.payIn.originalSessionId === grant.sessionId ? <NativeOperationButton label={"Retry same cash addition"} onPress={() => void act("pay-in")} disabled={busy || !cap?.cashPayIn} onActivity={onActivity}/> : null}
          {confirm === "cancel" ? <><Text>Cancel only if this request has not recorded cash? Recorded cash will be returned as completed.</Text>{<NativeOperationButton label={"Confirm cancel unrecorded cash addition"} onPress={() => void act("pay-in-cancel")} disabled={busy || !cap?.cashPayIn} onActivity={onActivity}/>}{<NativeOperationButton label={"Keep request"} onPress={() => setConfirm(null)} disabled={busy} onActivity={onActivity}/>}</> : <NativeOperationButton label={"Cancel unrecorded cash addition"} onPress={() => setConfirm("cancel")} disabled={busy || !cap?.cashPayIn} onActivity={onActivity}/>}</> :
                <NativeOperationButton label={"Acknowledge cash addition"} onPress={() => void act("ack")} disabled={busy} onActivity={onActivity}/>}</> :
            cap?.cashPayIn && shiftId ? <><Text>Cash addition amount</Text><TextInput accessibilityLabel="Cash addition amount" keyboardType="decimal-pad" value={cash} onChangeText={value => { setCash(value); setConfirm(null); onActivity(); }} editable={!busy} style={input}/><Text>Cash addition reason</Text><TextInput accessibilityLabel="Cash addition reason" value={reason} maxLength={500} onChangeText={value => { setReason(value); setConfirm(null); onActivity(); }} editable={!busy} style={input}/>
          {confirm === "add" ? <><Text>Record {formatStationCashMinor(amountMinor(cash) ?? 0, currency)} added to this drawer for {reason.trim()}?</Text>{<NativeOperationButton label={"Confirm cash addition"} onPress={() => void act("new")} disabled={busy} onActivity={onActivity}/>}{<NativeOperationButton label={"Keep editing"} onPress={() => setConfirm(null)} disabled={busy} onActivity={onActivity}/>}</> : <NativeOperationButton label={"Review cash addition"} onPress={() => setConfirm("add")} disabled={busy || !(amountMinor(cash) ?? 0) || reason.trim().length < 2} onActivity={onActivity}/>}</> :
                <Text>Cash additions require an eligible named operator, an owned open drawer, current permission and the verified station operations service. Ask an authorized manager if unavailable.</Text>}
    </View>
    <View style={{ display: destination === "receipts" ? "flex" : "none", gap: 12 }}><Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 18 }}>Receipt history</Text><Text>All pages of your receipts on this device and register, across unlock sessions. Online access and current receipt permission are required.</Text>
      <Text>Receipt number</Text><TextInput accessibilityLabel="History receipt number" keyboardType="number-pad" value={search} maxLength={18} onChangeText={value => { setSearch(value.replace(/\D/g, "")); setHistory(null); setDetail(null); historyGeneration.current++; if (!cashInFlight.current)
        setBusy(false); onActivity(); }} style={input}/>
      {<NativeOperationButton label={"Search receipt history"} onPress={() => void loadHistory()} disabled={busy || !cap?.receiptHistory} onActivity={onActivity}/>}
      {!cap?.receiptHistory ? <Text>History service is unavailable or this operator lacks receipt access.</Text> : null}
      {history?.items.map(item => <View key={item.receiptId}>{<NativeOperationButton label={'Receipt ' + item.receiptNumber + ' · ' + formatStationCashMinor(item.totalMinor, item.currencyCode)} onPress={() => void review(item)} disabled={busy} onActivity={onActivity}/>}<Text>{new Date(item.issuedAt).toLocaleString()}</Text></View>)}
      {history?.nextCursor ? <NativeOperationButton label={"Older receipts"} onPress={() => void loadHistory(history.nextCursor)} disabled={busy} onActivity={onActivity}/> : null}
      {detail ? <View accessibilityLabel="Historical receipt"><Text accessibilityRole="header">Receipt {detail.receipt.number} · {detail.sale.operator.label}</Text>{detail.items.map(item => <Text key={item.id}>{item.name} × {item.quantity} · {formatStationCashMinor(item.lineTotalMinor, detail.sale.currencyCode)}</Text>)}<Text>Total {formatStationCashMinor(detail.sale.totalMinor, detail.sale.currencyCode)}</Text>{detail.payments.map(payment => <Text key={payment.id}>{payment.name}: {formatStationCashMinor(payment.amountMinor, detail.sale.currencyCode)}{payment.tenderedMinor !== null ? ' · Received ' + formatStationCashMinor(payment.tenderedMinor, detail.sale.currencyCode) : ''}{payment.changeMinor !== null ? ' · Change ' + formatStationCashMinor(payment.changeMinor, detail.sale.currencyCode) : ''}</Text>)}</View> : null}
    </View>{destination !== "sell" ? <NativeOperationButton label={"Refresh cash and receipt access"} onPress={() => void refreshAccess()} disabled={busy} onActivity={onActivity}/> : null}<Text accessibilityLiveRegion="polite">{message}</Text>
  </View>;
}
