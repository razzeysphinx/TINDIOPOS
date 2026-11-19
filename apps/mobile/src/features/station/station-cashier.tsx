import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { PosStationCashCatalog } from "@tindio/contracts/station-cash-catalog";
import type { MobileDeviceIdentity } from "../device/device-store";
import {
  stationCashCatalog, stationCashCheckout, stationCashCheckoutOutcome,
  stationOpenShift, stationShiftStatus, type StationBootstrap, type StationGrant,
} from "./station-api";
import {
  completeStationCashIntent, loadStationCart, loadUnresolvedStationCashIntent, markStationCashIntent,
  prepareStationCashIntent, saveStationCart, type StationCartItem, type StationCashIntent,
} from "./station-cash-custody";
import { stationCashAmountMinor } from "./station-cash-amount";

const touch = { minHeight: 48, padding: 12, justifyContent: "center" as const };
const money = (minor: number, currency: string) => `${currency} ${(minor / 100).toFixed(2)}`;
const sameOperator = (intent: StationCashIntent, grant: StationGrant) =>
  intent.operatorKind === grant.operator.kind && intent.employeeId ===
    (grant.operator.kind === "INDIVIDUAL_OPERATOR" ? grant.operator.employeeId : null);

export function StationCashier({ identity, station, grant, onActivity, onSaleCompleted }: {
  identity: MobileDeviceIdentity; station: StationBootstrap; grant: StationGrant;
  onActivity: () => void; onSaleCompleted: () => void;
}) {
  const [catalog, setCatalog] = useState<PosStationCashCatalog | null>(null);
  const [shiftOpen, setShiftOpen] = useState<boolean | null>(null);
  const [shiftOwnedByAnother, setShiftOwnedByAnother] = useState(false);
  const [cart, setCart] = useState<StationCartItem[]>([]);
  const [intent, setIntent] = useState<StationCashIntent | null>(null);
  const [search, setSearch] = useState("");
  const [tendered, setTendered] = useState("");
  const [openingCash, setOpeningCash] = useState("0.00");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setBusy(true); setError(null);
    setCatalog(null); setShiftOpen(null); setShiftOwnedByAnother(false); setCart([]);
    try {
      const savedIntent = await loadUnresolvedStationCashIntent(identity);
      setIntent(savedIntent);
      const savedCart = await loadStationCart(identity, grant);
      setCart(savedCart);
      const status = await stationShiftStatus(identity, grant);
      const ownedByAnother = grant.operator.kind === "INDIVIDUAL_OPERATOR"
        && !!status.shift && status.shift.custodianEmployeeId !== grant.operator.employeeId;
      setShiftOwnedByAnother(ownedByAnother);
      setShiftOpen(Boolean(status.shift) && !ownedByAnother);
      setCatalog(await stationCashCatalog(identity, grant));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open the station cashier."); }
    finally { setBusy(false); }
  }, [identity, grant]);
  useEffect(() => { const timer = setTimeout(() => void reload(), 0); return () => clearTimeout(timer); }, [reload]);

  const updateCart = async (next: StationCartItem[]) => {
    if (busy || intent) return;
    onActivity(); setBusy(true); setError(null);
    try { await saveStationCart(identity, station, grant, next); setCart(next); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the cart."); }
    finally { setBusy(false); }
  };
  const add = (item: PosStationCashCatalog["items"][number]) => {
    const existing = cart.find((line) => line.productId === item.productId && line.variantId === item.variantId);
    if (existing) {
      if (existing.quantity >= 10_000) return;
      void updateCart(cart.map((line) => line === existing ? { ...line, quantity: line.quantity + 1 } : line));
    } else { void updateCart([...cart, { ...item, quantity: 1 }]); }
  };
  const changeQuantity = (target: StationCartItem, change: number) => {
    void updateCart(cart.flatMap((line) => line === target
      ? line.quantity + change > 0 ? [{ ...line, quantity: line.quantity + change }] : []
      : [line]));
  };
  const totalMinor = cart.reduce((sum, item) => sum + item.priceMinor * item.quantity, 0);
  const tenderedMinor = stationCashAmountMinor(tendered);
  const currency = catalog?.currencyCode ?? "PHP";
  const selectedPaymentMethodId = catalog?.cashPaymentMethods.some((method) => method.id === paymentMethodId)
    ? paymentMethodId : catalog?.cashPaymentMethods[0]?.id ?? "";

  const resolve = async (current: StationCashIntent) => {
    if (!sameOperator(current, grant)) {
      setError("This checkout belongs to a different operator. That operator must unlock to recover it.");
      return;
    }
    setBusy(true); setError(null); onActivity();
    try {
      const outcome = await stationCashCheckoutOutcome(identity, grant, current.idempotencyKey);
      if (outcome.status === "COMPLETED") {
        await completeStationCashIntent(identity, current.idempotencyKey, outcome);
        setCart([]); setIntent(null);
        setMessage(`Sale completed. Receipt ${outcome.receiptNumber}. Change ${money(outcome.changeMinor, currency)}.`);
        onSaleCompleted();
      } else if (outcome.status === "CANCELLED") {
        await markStationCashIntent(identity, current.idempotencyKey, "CANCELLED", outcome);
        setIntent(null); setMessage("Checkout was cancelled on the server. The saved cart is still here.");
      } else {
        await markStationCashIntent(identity, current.idempotencyKey, "UNKNOWN");
        setIntent({ ...current, state: "UNKNOWN" });
        setError("The sale outcome is still unknown. Do not take another payment. Check again or retry this same sale.");
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Cannot confirm this sale yet. Do not start another payment."); }
    finally { setBusy(false); }
  };
  const send = async (current: StationCashIntent) => {
    if (!sameOperator(current, grant)) { setError("The original operator must recover this checkout."); return; }
    setBusy(true); setError(null); onActivity();
    try {
      await markStationCashIntent(identity, current.idempotencyKey, "SUBMITTING");
      const result = await stationCashCheckout(identity, grant, current.payload);
      await completeStationCashIntent(identity, current.idempotencyKey, result);
      setCart([]); setIntent(null);
      setMessage(`Sale completed. Receipt ${result.receiptNumber}. Change ${money(result.changeMinor, currency)}.`);
      onSaleCompleted();
    } catch {
      await markStationCashIntent(identity, current.idempotencyKey, "UNKNOWN");
      const unknown = { ...current, state: "UNKNOWN" as const };
      setIntent(unknown);
      setError("The payment result is unconfirmed. Do not start another sale until this checkout is recovered.");
    } finally { setBusy(false); }
  };
  const checkout = async () => {
    if (!catalog || !shiftOpen || !cart.length || !selectedPaymentMethodId
      || tenderedMinor === null || tenderedMinor < totalMinor || !Number.isSafeInteger(totalMinor)) return;
    const payload = { idempotencyKey: Crypto.randomUUID(),
      items: cart.map((item) => ({ productId: item.productId, variantId: item.variantId, quantity: item.quantity })),
      cash: { paymentMethodId: selectedPaymentMethodId, tenderedMinor } };
    setBusy(true); setError(null);
    try {
      await prepareStationCashIntent(identity, station, grant, payload);
      const next: StationCashIntent = { organizationId: identity.organizationId,
        deviceId: identity.credential.deviceId, idempotencyKey: payload.idempotencyKey,
        operatorKind: grant.operator.kind,
        employeeId: grant.operator.kind === "INDIVIDUAL_OPERATOR" ? grant.operator.employeeId : null,
        payload, state: "PREPARED" };
      setIntent(next);
      await send(next);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not prepare checkout."); setBusy(false); }
  };
  const openShift = async () => {
    const amount = stationCashAmountMinor(openingCash);
    if (amount === null) { setError("Enter a valid opening cash amount."); return; }
    setBusy(true); setError(null); onActivity();
    try { await stationOpenShift(identity, grant, amount); setShiftOpen(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open the shift."); }
    finally { setBusy(false); }
  };

  return <View style={{ gap: 14 }}>
    <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "700" }}>Cashier</Text>
    {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: "#A32D2D" }}>{error}</Text> : null}
    {busy ? <Text>Checking cashier state…</Text> : null}
    {shiftOpen === false ? <View style={{ gap: 8 }}>
      <Text>{shiftOwnedByAnother
        ? "This register shift belongs to another employee. An authorized manager must close it before you can sell."
        : "No shift is open on this register."}</Text>
      {!shiftOwnedByAnother && grant.operator.kind === "INDIVIDUAL_OPERATOR" ? <>
        <TextInput accessibilityLabel="Opening cash amount" value={openingCash} onChangeText={setOpeningCash}
          keyboardType="decimal-pad" style={{ minHeight: 48, borderWidth: 1, padding: 10 }} />
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void openShift()} style={touch}><Text>Open shift</Text></Pressable>
      </> : !shiftOwnedByAnother ? <Text>An individual operator with shift permission must open the shift.</Text> : null}
    </View> : null}
    {intent ? <View style={{ gap: 8 }}>
      <Text accessibilityRole="header">Checkout recovery required</Text>
      <Text>Keep this cart and payment together until TINDIO confirms the outcome.</Text>
      <Pressable accessibilityRole="button" disabled={busy || !sameOperator(intent, grant)} onPress={() => void resolve(intent)} style={touch}><Text>Check sale outcome</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={busy || !sameOperator(intent, grant)} onPress={() => void send(intent)} style={touch}><Text>Retry same sale</Text></Pressable>
    </View> : null}
    {shiftOpen && !intent && catalog ? <>
      <TextInput accessibilityLabel="Search products" value={search} onChangeText={(value) => { setSearch(value); onActivity(); }} placeholder="Product name or SKU" placeholderTextColor="#5C6963"
        style={{ minHeight: 48, borderWidth: 1, padding: 10 }} />
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => { onActivity(); void stationCashCatalog(identity, grant, search).then(setCatalog).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not search products.")); }} style={touch}><Text>Search catalog</Text></Pressable>
      {catalog.items.map((item) => <Pressable key={`${item.productId}:${item.variantId ?? "simple"}`}
        accessibilityRole="button" accessibilityLabel={`Add ${item.name}, ${money(item.priceMinor, currency)}`}
        disabled={busy} onPress={() => add(item)} style={touch}><Text>{item.name} · {money(item.priceMinor, currency)}</Text></Pressable>)}
      <Text accessibilityRole="header">Cart</Text>
      {cart.map((item) => <View key={`${item.productId}:${item.variantId ?? "simple"}`} style={{ gap: 4 }}>
        <Text>{item.name} · {item.quantity} × {money(item.priceMinor, currency)}</Text>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove one ${item.name}`} disabled={busy} onPress={() => changeQuantity(item, -1)} style={touch}><Text>−</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Add one ${item.name}`} disabled={busy} onPress={() => changeQuantity(item, 1)} style={touch}><Text>+</Text></Pressable>
        </View>
      </View>)}
      <Text>Total: {money(totalMinor, currency)}</Text>
      {!catalog.cashPaymentMethods.length ? <Text accessibilityRole="alert">No cash payment method is configured for this station.</Text> : null}
      {catalog.cashPaymentMethods.map((method) => <Pressable key={method.id} accessibilityRole="radio"
        accessibilityState={{ selected: selectedPaymentMethodId === method.id }}
        onPress={() => { setPaymentMethodId(method.id); onActivity(); }} style={touch}>
        <Text>{selectedPaymentMethodId === method.id ? "● " : "○ "}{method.name}</Text>
      </Pressable>)}
      <TextInput accessibilityLabel="Cash tendered" value={tendered} onChangeText={(value) => { setTendered(value); onActivity(); }} placeholder="Cash tendered" placeholderTextColor="#5C6963"
        keyboardType="decimal-pad" style={{ minHeight: 48, borderWidth: 1, padding: 10 }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Complete cash sale"
        disabled={busy || !selectedPaymentMethodId || !cart.length || tenderedMinor === null || tenderedMinor < totalMinor || !Number.isSafeInteger(totalMinor)}
        onPress={() => void checkout()} style={[touch, { backgroundColor: "#173D35" }]}>
        <Text style={{ color: "white" }}>Complete cash sale</Text>
      </Pressable>
    </> : null}
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void reload()} style={touch}><Text>Refresh cashier</Text></Pressable>
  </View>;
}
