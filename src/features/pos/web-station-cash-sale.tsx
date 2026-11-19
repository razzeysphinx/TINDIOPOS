"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";

import { posStationCashCheckoutSuccessSchema,
  type PosStationCashCheckoutRequest } from "@tindio/contracts/station-checkout";
import { posStationCashCheckoutOutcomeSuccessSchema } from
  "@tindio/contracts/station-checkout-outcome";
import type { PosStationCashCatalog } from "@tindio/contracts/station-cash-catalog";
import type { PosOperatorGrantResponse } from "@tindio/contracts/station-operator";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PosDeviceIdentity } from "@/features/offline/offline-store";
import {
  acknowledgeStationSale, cancelStationPendingSale, completeStationPendingSale,
  readStationPendingSale, reserveStationPendingSale, stationSaleScope,
  type StationPendingSale, type StationSaleCompletion,
} from "@/features/pos/station-pending-sale";
import { stationPost } from "@/features/pos/web-station-api";

type ActiveGrant = Extract<PosOperatorGrantResponse, { ok: true }>;
type CartItem = PosStationCashCatalog["items"][number] & { quantity: number };

const receiptDetailSchema = z.object({
  receipt: z.object({ id: z.uuid(), number: z.number().int().positive() }),
  sale: z.object({ id: z.uuid(), storeId: z.uuid(), registerId: z.uuid(),
    currencyCode: z.string().length(3), cashierName: z.string().min(1),
    operator: z.object({
      kind: z.enum(["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR", "LEGACY_EMPLOYEE", "LEGACY_UNATTRIBUTED"]),
      integrity: z.enum(["VERIFIED", "LEGACY", "BROKEN"]),
      operatorSessionId: z.uuid().nullable(), employeeId: z.uuid().nullable(),
      label: z.string().min(1),
    }),
    totalMinor: z.number().int().nonnegative() }),
  items: z.array(z.object({ id: z.uuid(), name: z.string(),
    quantity: z.number().positive(), lineTotalMinor: z.number().int() })),
  payments: z.array(z.object({ id: z.uuid(), name: z.string(),
    amountMinor: z.number().int(), tenderedMinor: z.number().int().nullable(),
    changeMinor: z.number().int().nullable() })),
});
type ReceiptDetail = z.infer<typeof receiptDetailSchema>;

function minorFromCash(value: string): number | null {
  if (!/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor > 0 && minor <= 1_000_000_000_000
    ? minor : null;
}

export function WebStationCashSale({ catalog, identity, grant, storeId, registerId,
  lockAfterCheckout, onAccessLost, onCartChange }: {
  catalog: PosStationCashCatalog;
  identity: PosDeviceIdentity;
  grant: ActiveGrant;
  storeId: string;
  registerId: string;
  lockAfterCheckout: boolean;
  onAccessLost: () => void;
  onCartChange: (hasCart: boolean) => void;
}) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [methodId, setMethodId] = useState("");
  const [tender, setTender] = useState("");
  const [pending, setPending] = useState<StationPendingSale | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [receiptDetail, setReceiptDetail] = useState<ReceiptDetail | null>(null);
  const busyRef = useRef(false);
  const scope = stationSaleScope(identity.organizationId, identity.deviceId);
  const actorMatches = (value: StationPendingSale) => value.operatorKind === grant.operator.kind
    && value.employeeId === grant.operator.employeeId;
  const formatMoney = (minor: number) => new Intl.NumberFormat(undefined,
    { style: "currency", currency: catalog.currencyCode }).format(minor / 100);
  const totalMinor = cart.reduce((sum, item) => sum + item.priceMinor * item.quantity, 0);
  const tenderedMinor = minorFromCash(tender);

  useEffect(() => {
    onCartChange(cart.length > 0);
    return () => onCartChange(false);
  }, [cart.length, onCartChange]);

  async function checkOutcome(value: StationPendingSale) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      const raw = await stationPost<unknown>("checkout/cash/outcome", identity,
        { grant: grant.grant, idempotencyKey: value.checkout.idempotencyKey });
      const parsed = posStationCashCheckoutOutcomeSuccessSchema.safeParse(raw);
      if (!parsed.success) {
        setMessage("Sale outcome could not be checked. Keep this pending record and retry when connected.");
        return;
      }
      const result = parsed.data;
      if (result.organizationId !== identity.organizationId
        || result.storeId !== storeId || result.registerId !== registerId
        || result.deviceId !== identity.deviceId
        || result.currentOperatorSessionId !== grant.sessionId
        || result.idempotencyKey !== value.checkout.idempotencyKey) {
        onAccessLost();
        setMessage("Station scope changed. Verify access again.");
        return;
      }
      if (result.status === "UNKNOWN") {
        setMessage("Sale outcome is still unknown. Do not start another sale. Retry this exact sale only if the original session is still active, or ask a manager to reconcile it.");
        return;
      }
      if (result.status === "CANCELLED") {
        if (result.originalOperatorSessionId !== value.originalSessionId) {
          setMessage("Reconciled key did not match this sale. Keep the record for manager review.");
          return;
        }
        const updated = await cancelStationPendingSale(scope,
          value.checkout.idempotencyKey);
        setPending(updated); setCart([]); setTender("");
        setMessage("A manager closed this sale key before it charged. Acknowledge the reconciliation before starting another sale.");
        return;
      }
      if (result.operatorKind !== value.operatorKind
        || result.employeeId !== value.employeeId
        || result.originalOperatorSessionId !== value.originalSessionId
        || result.paymentMethodId !== value.checkout.cash.paymentMethodId
        || result.tenderedMinor !== value.checkout.cash.tenderedMinor
        || result.changeMinor !== result.tenderedMinor - result.totalMinor) {
        setMessage("Recovered sale details do not match the pending record. Ask a manager to reconcile it.");
        return;
      }
      const completion: StationSaleCompletion = {
        saleId: result.saleId, receiptId: result.receiptId,
        receiptNumber: result.receiptNumber, totalMinor: result.totalMinor,
        changeMinor: result.changeMinor,
      };
      const updated = await completeStationPendingSale(scope,
        value.checkout.idempotencyKey, completion);
      setPending(updated); setCart([]); setTender("");
      setMessage("Sale completed. Check the receipt and change, then acknowledge it.");
    } catch {
      setMessage("Sale outcome is unavailable. The pending record is kept. Check again when connected.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  useEffect(() => {
    let active = true;
    setStorageReady(false);
    void readStationPendingSale(scope).then((value) => {
      if (!active) return;
      if (value && (value.organizationId !== identity.organizationId
        || value.deviceId !== identity.deviceId || value.storeId !== storeId
        || value.registerId !== registerId)) {
        setMessage("Stored sale scope changed. Ask a manager to review station storage.");
        return;
      }
      setPending(value);
      setStorageReady(true);
      if (value && value.state === "PENDING"
        && value.operatorKind === grant.operator.kind
        && value.employeeId === grant.operator.employeeId) {
        void checkOutcome(value);
      }
    }).catch(() => {
      if (active) setMessage("Station sale storage is unavailable. Checkout is blocked.");
    });
    return () => { active = false; };
    // Recheck a durable sale only when the operator session or station changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, storeId, registerId, grant.sessionId]);

  function addItem(item: PosStationCashCatalog["items"][number]) {
    if (pending || !storageReady || busy) return;
    setCart((current) => {
      const index = current.findIndex((line) => line.productId === item.productId
        && line.variantId === item.variantId);
      if (index >= 0) return current.map((line, at) => at === index
        ? { ...line, quantity: Math.min(10_000, line.quantity + 1) } : line);
      return current.length >= 100 ? current : [...current, { ...item, quantity: 1 }];
    });
  }

  function changeQuantity(item: CartItem, delta: number) {
    if (pending || !storageReady || busy) return;
    setCart((current) => current.map((line) => line.productId === item.productId
      && line.variantId === item.variantId
      ? { ...line, quantity: line.quantity + delta } : line)
      .filter((line) => line.quantity > 0));
  }

  async function sendSale(value: StationPendingSale) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      const raw = await stationPost<unknown>("checkout/cash", identity,
        { grant: grant.grant, checkout: value.checkout });
      const parsed = posStationCashCheckoutSuccessSchema.safeParse(raw);
      if (!parsed.success
        || parsed.data.operator.kind !== value.operatorKind
        || parsed.data.operator.employeeId !== value.employeeId
        || parsed.data.operator.sessionId !== value.originalSessionId
        || parsed.data.changeMinor !== value.checkout.cash.tenderedMinor - parsed.data.totalMinor) {
        setMessage("Checkout was sent, but its result is unconfirmed. Check the outcome before taking another payment.");
        return;
      }
      const completion: StationSaleCompletion = {
        saleId: parsed.data.saleId, receiptId: parsed.data.receiptId,
        receiptNumber: parsed.data.receiptNumber, totalMinor: parsed.data.totalMinor,
        changeMinor: parsed.data.changeMinor,
      };
      const updated = await completeStationPendingSale(scope,
        value.checkout.idempotencyKey, completion);
      setPending(updated); setCart([]); setTender("");
      setMessage("Sale completed. Check the receipt and change, then acknowledge it.");
      if (lockAfterCheckout) onAccessLost();
    } catch {
      setMessage("Checkout result is uncertain. The original sale key is saved. Check the outcome before taking another payment.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  async function checkout() {
    if (!storageReady || pending || busyRef.current || !cart.length) return;
    const selectedMethod = methodId || catalog.cashPaymentMethods[0]?.id;
    if (!selectedMethod || !tenderedMinor || !Number.isSafeInteger(totalMinor)
      || tenderedMinor < totalMinor || totalMinor <= 0) {
      setMessage("Enter enough cash for the current cart and select a cash method.");
      return;
    }
    const checkoutValue: PosStationCashCheckoutRequest["checkout"] = {
      idempotencyKey: crypto.randomUUID(),
      items: cart.map((item) => ({ productId: item.productId,
        variantId: item.variantId, quantity: item.quantity })),
      cash: { paymentMethodId: selectedMethod, tenderedMinor },
    };
    const value: StationPendingSale = {
      scope, organizationId: identity.organizationId, deviceId: identity.deviceId,
      storeId, registerId, operatorKind: grant.operator.kind,
      employeeId: grant.operator.employeeId, originalSessionId: grant.sessionId,
      createdAt: new Date().toISOString(), checkout: checkoutValue,
      state: "PENDING", completion: null,
    };
    try {
      await reserveStationPendingSale(value);
      setPending(value);
    } catch {
      try { setPending(await readStationPendingSale(scope)); } catch { /* Keep checkout blocked. */ }
      setMessage("Could not reserve the sale in station storage. Checkout was not sent.");
      return;
    }
    await sendSale(value);
  }

  async function acknowledge() {
    if (!pending || !["COMPLETED", "CANCELLED"].includes(pending.state)
      || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    const wasCancelled = pending.state === "CANCELLED";
    try {
      await acknowledgeStationSale(scope, pending.checkout.idempotencyKey);
      setPending(null); setReceiptDetail(null);
      setMessage(wasCancelled ? "Reconciled key acknowledged. Ready for another sale."
        : "Sale acknowledged. Ready for another sale.");
    } catch {
      setMessage("Could not acknowledge the sale in station storage. Retry.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  async function loadReceipt(receiptId: string) {
    if (busyRef.current || !pending || pending.completion?.receiptId !== receiptId
      || !actorMatches(pending)) return;
    busyRef.current = true; setBusy(true);
    try {
      const raw = await stationPost<unknown>("receipts/detail", identity,
        { grant: grant.grant, receiptId });
      const parsed = receiptDetailSchema.safeParse(raw);
      if (!parsed.success || parsed.data.receipt.id !== receiptId
        || parsed.data.sale.id !== pending.completion.saleId
        || parsed.data.sale.storeId !== storeId
        || parsed.data.sale.registerId !== registerId
        || parsed.data.sale.totalMinor !== pending.completion.totalMinor
        || parsed.data.receipt.number !== pending.completion.receiptNumber) {
        setMessage("Receipt detail could not be verified. Keep the completed sale for review.");
        return;
      }
      setReceiptDetail(parsed.data);
      setMessage("Receipt detail loaded from the station service.");
    } catch {
      setMessage("Receipt detail is unavailable. Keep the completed sale and retry.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  return <div className="space-y-4 border-t pt-4">
    <h3 className="font-semibold">Cash checkout</h3>
    {message ? <p role="status" className="text-sm">{message}</p> : null}
    {!storageReady ? <p className="text-sm text-muted-foreground">
      Checking station sale storage. Checkout is blocked until this finishes.</p> : null}
    {pending ? <div className="space-y-3 rounded-md border p-3 text-sm">
      {actorMatches(pending) ? pending.state === "COMPLETED" && pending.completion ? <>
        <p className="font-medium">Receipt #{pending.completion.receiptNumber}</p>
        <p>Total {formatMoney(pending.completion.totalMinor)} · Change {formatMoney(pending.completion.changeMinor)}</p>
        <Button type="button" variant="outline" disabled={busy}
          onClick={() => { void loadReceipt(pending.completion!.receiptId); }}>
          View receipt detail</Button>
        {receiptDetail?.receipt.id === pending.completion.receiptId ? <div
          className="space-y-2 rounded-md border p-3" aria-label="Receipt detail">
          <p className="font-medium">{receiptDetail.sale.operator.label} · Receipt #{receiptDetail.receipt.number}</p>
          <ul>{receiptDetail.items.map((item) => <li key={item.id}
            className="flex justify-between gap-2"><span>{item.name} × {item.quantity}</span>
            <span>{formatMoney(item.lineTotalMinor)}</span></li>)}</ul>
          <p className="font-semibold">Total {formatMoney(receiptDetail.sale.totalMinor)}</p>
          {receiptDetail.payments.map((payment) => <p key={payment.id}>
            {payment.name}: {formatMoney(payment.amountMinor)}
            {payment.tenderedMinor !== null ? ` · Received ${formatMoney(payment.tenderedMinor)}` : ""}
            {payment.changeMinor !== null ? ` · Change ${formatMoney(payment.changeMinor)}` : ""}
          </p>)}
        </div> : null}
        <Button type="button" disabled={busy} onClick={() => { void acknowledge(); }}>
          Acknowledge completed sale</Button>
      </> : pending.state === "CANCELLED" ? <>
        <p className="font-medium">Manager reconciliation confirmed</p>
        <p>This checkout key is closed on the server. No sale was recorded for it.</p>
        <Button type="button" disabled={busy} onClick={() => { void acknowledge(); }}>
          Acknowledge reconciled key</Button>
      </> : <>
        <p className="font-medium">Pending sale {pending.checkout.idempotencyKey.slice(0, 8)}</p>
        <p>Keep the same sale key until its outcome is known.</p>
        <p>Give a manager this sale key and original session ID for Back Office reconciliation.</p>
        <p>Sale key: <code className="break-all">{pending.checkout.idempotencyKey}</code></p>
        <p>Original session: <code className="break-all">{pending.originalSessionId}</code></p>
        <a className="inline-flex min-h-11 items-center rounded-md border px-3 underline"
          href={`/back-office/checkout-reconciliation?key=${encodeURIComponent(pending.checkout.idempotencyKey)}&session=${encodeURIComponent(pending.originalSessionId)}`}
          target="_blank" rel="noopener noreferrer">Open manager review in Back Office</a>
        <Button type="button" disabled={busy} onClick={() => { void checkOutcome(pending); }}>
          Check sale outcome</Button>
        {pending.originalSessionId === grant.sessionId ? <Button type="button"
          variant="outline" disabled={busy} onClick={() => { void sendSale(pending); }}>
          Retry the same sale</Button> : null}
      </> : <p>A sale from another operator needs reconciliation before this station can start a new sale.</p>}
    </div> : <>
      <ul className="max-h-72 space-y-2 overflow-y-auto text-sm">
        {catalog.items.map((item) => <li key={`${item.productId}:${item.variantId ?? "simple"}`}
          className="flex items-center justify-between gap-3 rounded-md border p-2">
          <span className="min-w-0 truncate">{item.name}</span>
          <span className="shrink-0">{formatMoney(item.priceMinor)}</span>
          <Button type="button" size="sm" variant="outline" disabled={!storageReady || busy}
            onClick={() => addItem(item)}>Add</Button>
        </li>)}
      </ul>
      {cart.length ? <div className="space-y-2 rounded-md border p-3 text-sm">
        <p className="font-medium">Cart</p>
        {cart.map((item) => <div key={`${item.productId}:${item.variantId ?? "simple"}`}
          className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate">{item.name} × {item.quantity}</span>
          <span>{formatMoney(item.priceMinor * item.quantity)}</span>
          <Button type="button" size="sm" variant="outline" disabled={busy}
            aria-label={`Remove one ${item.name}`} onClick={() => changeQuantity(item, -1)}>−</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy || item.quantity >= 10_000}
            aria-label={`Add one ${item.name}`} onClick={() => changeQuantity(item, 1)}>+</Button>
        </div>)}
        <p className="font-semibold">Estimated total {formatMoney(totalMinor)}</p>
        <div className="space-y-1"><Label htmlFor="station-cash-method">Cash method</Label>
          <select id="station-cash-method" className="w-full rounded-md border bg-background p-2"
            value={methodId || catalog.cashPaymentMethods[0]?.id || ""}
            onChange={(event) => setMethodId(event.target.value)}>
            {catalog.cashPaymentMethods.map((method) => <option key={method.id} value={method.id}>
              {method.name}</option>)}
          </select></div>
        <div className="space-y-1"><Label htmlFor="station-cash-tender">Cash received</Label>
          <Input id="station-cash-tender" inputMode="decimal" value={tender}
            maxLength={13}
            onChange={(event) => setTender(event.target.value)} /></div>
        <Button type="button" disabled={busy || !storageReady || !tenderedMinor
          || tenderedMinor < totalMinor || !catalog.cashPaymentMethods.length}
          onClick={() => { void checkout(); }}>Complete cash sale</Button>
      </div> : null}
    </>}
  </div>;
}
