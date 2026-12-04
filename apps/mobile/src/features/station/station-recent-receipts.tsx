import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { POS_STATION_RECEIPT_REVIEW_HELP, stationReceiptMatchesCheckout,
  type PosStationReceiptDetail, type StationReceiptReference } from "@tindio/contracts/station-receipt";
import { formatStationCashMinor } from "@tindio/contracts/station-checkout-outcome";
import type { MobileDeviceIdentity } from "../device/device-store";
import { stationReceiptDetail, type StationGrant } from "./station-api";

export function StationRecentReceipts({ identity, grant, receipts, visible, onActivity }: {
  identity: MobileDeviceIdentity; grant: StationGrant; receipts: StationReceiptReference[];
  visible: boolean; onActivity: () => void;
}) {
  const [detail, setDetail] = useState<PosStationReceiptDetail | null>(null);
  const [message, setMessage] = useState("");
  const generation = useRef(0);
  useEffect(() => { generation.current += 1;
    const timer = setTimeout(() => { setDetail(null); setMessage(""); }, 0);
    return () => { clearTimeout(timer); generation.current += 1; }; }, [visible, grant.sessionId]);
  async function review(reference: StationReceiptReference) {
    if (!visible || reference.operatorKind !== grant.operator.kind || reference.employeeId !== grant.operator.employeeId) return;
    const current = ++generation.current;
    onActivity(); setDetail(null); setMessage("Checking receipt…");
    try {
      const result = await stationReceiptDetail(identity, grant, reference.receiptId);
      if (generation.current !== current) return;
      if (!stationReceiptMatchesCheckout(result, reference)) { setMessage("Receipt could not be verified. Return to Sell to review any pending result."); return; }
      setDetail(result); setMessage("Receipt verified.");
    } catch { if (generation.current === current) setMessage("Receipt is unavailable or access was denied. Check the connection and try again."); }
  }
  return <View style={{ display: visible ? "flex" : "none", gap: 12 }}>
    <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: "700" }}>Recent receipts</Text>
    <Text>{POS_STATION_RECEIPT_REVIEW_HELP}</Text>
    {!receipts.length ? <Text>No receipts from this unlock session yet. Return to Sell for any saved checkout that needs recovery.</Text> : null}
    {receipts.map(receipt => <Pressable key={receipt.receiptId} accessibilityRole="button" onPress={() => void review(receipt)} style={{ minHeight: 48, padding: 12 }}>
      <Text>Receipt {receipt.receiptNumber} · {formatStationCashMinor(receipt.totalMinor, receipt.currencyCode)}</Text>
    </Pressable>)}
    <Text accessibilityLiveRegion="polite">{message}</Text>
    {detail ? <View style={{ gap: 8 }} accessibilityLabel="Reviewed receipt">
      <Text accessibilityRole="header">Receipt {detail.receipt.number} · {detail.sale.operator.label}</Text>
      {detail.items.map(item => <Text key={item.id}>{item.name}{item.modifiers?.length?" · "+item.modifiers.join(", "):""} × {item.quantity} · {formatStationCashMinor(item.lineTotalMinor, detail.sale.currencyCode)}</Text>)}
      {detail.sale.subtotalMinor!==undefined?<Text>Subtotal {formatStationCashMinor(detail.sale.subtotalMinor,detail.sale.currencyCode)} · Discount −{formatStationCashMinor(detail.sale.discountMinor??0,detail.sale.currencyCode)} · Tax {formatStationCashMinor(detail.sale.taxMinor??0,detail.sale.currencyCode)}{detail.sale.taxIsInclusive?' (included)':''}</Text>:null}
      <Text>Total {formatStationCashMinor(detail.sale.totalMinor, detail.sale.currencyCode)}</Text>
      {detail.payments.map(payment => <Text key={payment.id}>{payment.name}: {formatStationCashMinor(payment.amountMinor, detail.sale.currencyCode)}
        {payment.tenderedMinor !== null ? ` · Received ${formatStationCashMinor(payment.tenderedMinor, detail.sale.currencyCode)}` : ""}
        {payment.changeMinor !== null ? ` · Change ${formatStationCashMinor(payment.changeMinor, detail.sale.currencyCode)}` : ""}</Text>)}
    </View> : null}
  </View>;
}
