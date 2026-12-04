"use client";

import { useEffect, useRef, useState } from "react";
import { POS_STATION_RECEIPT_REVIEW_HELP, posStationReceiptDetailSchema,
  stationReceiptMatchesCheckout, type StationReceiptReference, type PosStationReceiptDetail } from "@tindio/contracts/station-receipt";
import type { PosOperatorGrantResponse } from "@tindio/contracts/station-operator";
import { formatStationCashMinor } from "@tindio/contracts/station-checkout-outcome";
import { Button } from "@/components/ui/button";
import type { PosDeviceIdentity } from "@/features/offline/offline-store";
import { stationPost } from "./web-station-api";

export function WebStationReceipts({ identity, grant, receipts, visible }: {
  identity: PosDeviceIdentity; grant: Extract<PosOperatorGrantResponse, { ok: true }>;
  receipts: StationReceiptReference[]; visible: boolean;
}) {
  const [detail, setDetail] = useState<PosStationReceiptDetail | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => { generation.current += 1;
    const timer = setTimeout(() => { setBusy(false); setDetail(null); setMessage(""); }, 0);
    return () => { clearTimeout(timer); generation.current += 1; }; }, [visible, grant.sessionId]);
  async function review(reference: StationReceiptReference) {
    if (!visible || reference.operatorKind !== grant.operator.kind || reference.employeeId !== grant.operator.employeeId) return;
    const current = ++generation.current;
    setBusy(true); setDetail(null); setMessage("Checking receipt…");
    try {
      const raw = await stationPost<unknown>("receipts/detail", identity, { grant: grant.grant, receiptId: reference.receiptId });
      if (generation.current !== current) return;
      const parsed = posStationReceiptDetailSchema.safeParse(raw);
      if (!parsed.success || !stationReceiptMatchesCheckout(parsed.data, reference)) {
        setMessage("Receipt could not be verified or access was denied. Return to Sell to review any pending result."); return;
      }
      setDetail(parsed.data); setMessage("Receipt verified.");
    } catch { if (generation.current === current) setMessage("Receipt is unavailable. Check the connection and try again."); }
    finally { if (generation.current === current) setBusy(false); }
  }
  return <section hidden={!visible} aria-busy={busy} className="space-y-4" aria-labelledby="station-receipts-title">
    <h2 id="station-receipts-title" className="text-lg font-semibold">Recent receipts</h2>
    <p className="text-sm text-muted-foreground">{POS_STATION_RECEIPT_REVIEW_HELP}</p>
    {!receipts.length ? <p>No receipts from this unlock session yet. Return to Sell for any saved checkout that needs recovery.</p> : null}
    <ul className="space-y-2">{receipts.map(receipt => <li key={receipt.receiptId}>
      <Button type="button" variant="outline" onClick={() => { void review(receipt); }}>
        Receipt {receipt.receiptNumber} · {formatStationCashMinor(receipt.totalMinor, receipt.currencyCode)}</Button>
    </li>)}</ul>
    <p role="status" aria-live="polite">{message}</p>
    {detail ? <div className="space-y-2 rounded-xl border p-4" aria-label="Reviewed receipt">
      <h3 className="font-semibold">Receipt {detail.receipt.number} · {detail.sale.operator.label}</h3>
      {detail.items.map(item => <p key={item.id}>{item.name}{item.modifiers?.length?" · "+item.modifiers.join(", "):""} × {item.quantity} · {formatStationCashMinor(item.lineTotalMinor, detail.sale.currencyCode)}</p>)}
      {detail.sale.subtotalMinor!==undefined?<p>Subtotal {formatStationCashMinor(detail.sale.subtotalMinor,detail.sale.currencyCode)} · Discount −{formatStationCashMinor(detail.sale.discountMinor??0,detail.sale.currencyCode)} · Tax {formatStationCashMinor(detail.sale.taxMinor??0,detail.sale.currencyCode)}{detail.sale.taxIsInclusive?' (included)':''}</p>:null}
      <p>Total {formatStationCashMinor(detail.sale.totalMinor, detail.sale.currencyCode)}</p>
      {detail.payments.map(payment => <p key={payment.id}>{payment.name}: {formatStationCashMinor(payment.amountMinor, detail.sale.currencyCode)}
        {payment.tenderedMinor !== null ? ` · Received ${formatStationCashMinor(payment.tenderedMinor, detail.sale.currencyCode)}` : ""}
        {payment.changeMinor !== null ? ` · Change ${formatStationCashMinor(payment.changeMinor, detail.sale.currencyCode)}` : ""}</p>)}
    </div> : null}
  </section>;
}
