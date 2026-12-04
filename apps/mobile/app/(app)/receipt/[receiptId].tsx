import { isRefundQuantity, remainingRefundQuantity } from "@tindio/contracts/refund";
import {useFinancialAction} from '../../../src/features/session/financial-action-recovery';
import {useTerminalDevice} from '../../../src/features/device/use-terminal-device';
import * as Crypto from "expo-crypto";
import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { router,useLocalSearchParams } from "expo-router";
import type {
  PosPaymentMethod,
  PosReceiptDetail,
} from "@tindio/contracts";
import { CashierReceiptSummary } from "../../../src/features/cashier/cashier-receipt-summary";
import { formatMoney } from "../../../src/features/cashier/cashier-format";
import { useBusinessContext } from "../../../src/features/business/use-business-context";
import {
  deliverPosV2Receipt,
  fetchPosV2ReceiptDetail,
  fetchPosV2Reference,
} from "../../../src/lib/tindio-api";
import { TindioButton } from "../../../src/ui/tindio-button";
import { TindioCard } from "../../../src/ui/tindio-card";
import { TindioFeedback } from "../../../src/ui/tindio-feedback";
import { TindioInput } from "../../../src/ui/tindio-input";
import { TindioScreen } from "../../../src/ui/tindio-screen";
import { TindioListItem, TindioWorkspaceSection } from "../../../src/ui/tindio-workspace";

export default function ReceiptDetailScreen() {
  const { receiptId } = useLocalSearchParams<{ receiptId: string }>();
  const { data, mode } = useBusinessContext();

  const startFinancialAction=useFinancialAction();
  const terminal=useTerminalDevice(data?.core.organization.id);
  const savingRefund=useRef(false);
  const [action,setAction]=useState<"receipt"|"refund"|"delivery">("receipt");
  const [loadedScope,setLoadedScope]=useState(""),[reloadCount,setReloadCount]=useState(0);
  const [detail, setDetail] = useState<PosReceiptDetail | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PosPaymentMethod[]>([]);
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [recipient, setRecipient] = useState("");
  const [reason, setReason] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [returnToStock, setReturnToStock] = useState(false);
  const [deliveryKey, setDeliveryKey] = useState(() => Crypto.randomUUID());
  const [message, setMessage] = useState("");
  const [deliveryPending, setDeliveryPending] = useState(false);
  const [refundPending, setRefundPending] = useState(false);

  const core = data?.core;
  const canRead=Boolean(core?.permissions.includes("receipts.view"));
  const detailScope=(core?.organization.id??"")+":"+(core?.employee.id??"")+":"+receiptId+":"+mode+":"+canRead+":"+(core?.storeIds??[]).join(",");
  const canRefund = Boolean(core?.permissions.includes("sales.refund"));
  const canDeliver = Boolean(core?.permissions.includes("receipts.reprint"));

  useEffect(() => {
    if (!core || !canRead || mode !== "online" || !receiptId) return;

    let active = true;

    void Promise.all([
      fetchPosV2ReceiptDetail(core.organization.id, receiptId),
      canRefund?fetchPosV2Reference(core.organization.id).catch(()=>null):Promise.resolve(null),
    ]).then(([nextDetail, reference]) => {
      if (!active) return;

      if(nextDetail.receipt.id!==receiptId||!core.storeIds.includes(nextDetail.sale.storeId)){setLoadedScope(detailScope);setDetail(null);setMessage("Receipt access changed or the receipt could not be verified.");return;}
      setLoadedScope(detailScope);setAction("receipt");setMessage("");
      setDetail(nextDetail);
      setRecipient(nextDetail.customerEmail ?? "");

      const methods = (reference?.reference.paymentMethods??[]).filter(
        (method) => method.storeId === nextDetail.sale.storeId,
      );

      setPaymentMethods(methods);
      setPaymentMethodId(methods[0]?.id ?? "");
      setQuantities(
        Object.fromEntries(
          nextDetail.items.map((item) => [item.id, "0"]),
        ),
      );
    }).catch(() => {
      if (active){setLoadedScope(detailScope);setDetail(null);setMessage("Receipt unavailable. Check your connection and try again.");}
    });

    return () => {
      active = false;
    };
  }, [core, mode, receiptId,canRead,canRefund,detailScope,reloadCount]);

  const refundedBySaleItem = useMemo(() => {
    const map = new Map<string, number>();

    for (const refund of detail?.refunds ?? []) {
      for (const item of refund.items) {
        map.set(
          item.saleItemId,
          (map.get(item.saleItemId) ?? 0) + item.quantity,
        );
      }
    }

    return map;
  }, [detail]);

  const selectedRefundItems = useMemo(
    () =>
      (detail?.items ?? []).flatMap((item) => {
        const remaining = remainingRefundQuantity(item.quantity, refundedBySaleItem.get(item.id) ?? 0);
        const requested = Number(quantities[item.id] ?? 0);

        if (!isRefundQuantity(requested, item.quantity, refundedBySaleItem.get(item.id) ?? 0) || requested > remaining) {
          return [];
        }

        return [{
          saleItemId: item.id,
          quantity: requested,
          returnToStock,
        }];
      }),
    [detail, quantities, refundedBySaleItem, returnToStock],
  );

  if (!core||!canRead) return <TindioScreen><TindioFeedback description="Select an authorized business before viewing this receipt." kind="restriction" title="Receipt workspace unavailable" /></TindioScreen>;

  if (mode !== "online") {
    return <TindioScreen><TindioFeedback description="Official receipt detail, delivery, and refunds require connectivity. Saved device records remain available in receipt history." kind="restriction" title="Official receipt is online only" /></TindioScreen>;
  }

  const back=()=>{if(router.canGoBack())router.back();else router.replace('/(app)/receipts');};
  if(loadedScope!==detailScope||!detail||detail.receipt.id!==receiptId||!core.storeIds.includes(detail.sale.storeId))return <TindioScreen><TindioFeedback kind={loadedScope===detailScope?'restriction':'loading'} title={loadedScope===detailScope?'Receipt unavailable':'Loading receipt…'} description={loadedScope===detailScope?message:'Checking the official receipt.'}/><TindioButton variant="secondary" onPress={()=>setReloadCount(value=>value+1)}>Retry receipt</TindioButton><TindioButton variant="ghost" onPress={back}>Back to receipts</TindioButton></TindioScreen>;

  const delivery = async () => {
    if (deliveryPending || !canDeliver || !recipient.trim()) return;

    setDeliveryPending(true);
    try {
      const result = await deliverPosV2Receipt(
        core.organization.id,
        receiptId,
        {
          receiptId,
          recipient: recipient.trim(),
          idempotencyKey: deliveryKey,
        },
      );

      setMessage(result.message);

      if (result.ok) {
        setDeliveryKey(Crypto.randomUUID());
      }
    } catch {
      setMessage(
        "Receipt delivery status is unknown. Retry this unchanged request to reuse the same operation identity.",
      );
    } finally {
      setDeliveryPending(false);
    }
  };

  const loyaltyPoints = detail.sale.loyaltyPointsRedeemed ?? 0;
  const needsRefundPayment = !(loyaltyPoints > 0 && detail.sale.totalMinor === detail.sale.loyaltyRedemptionMinor);
  const fullLoyaltyReturn = !loyaltyPoints || (detail.refunds.length === 0 && selectedRefundItems.length === detail.items.length
    && detail.items.every((item) => selectedRefundItems.some((selected) => selected.saleItemId === item.id && selected.quantity === item.quantity)));
  const refund=async()=>{
    if (!fullLoyaltyReturn) { setMessage('Select the full original sale to restore loyalty points. Partial loyalty refunds are not supported.'); return; }
    const identity=terminal.identity,binding=identity?.binding;
    if(savingRefund.current||refundPending||!canRefund||(needsRefundPayment&&!paymentMethodId)||reason.trim().length<2||!selectedRefundItems.length)return;
    if(terminal.loading||!identity||!binding||binding.storeId!==detail.sale.storeId){setMessage('Restore this store’s enrolled terminal before refunding.');return;}
    savingRefund.current=true;setRefundPending(true);
    try{
      await startFinancialAction({organizationId:core.organization.id,employeeId:core.employee.id,deviceId:identity.credential.deviceId,storeId:binding.storeId,registerId:binding.registerId},
        {kind:'REFUND',receiptId,receiptNumber:detail.receipt.number,saleId:detail.sale.id,values:{paymentMethodId:needsRefundPayment?paymentMethodId:null,idempotencyKey:Crypto.randomUUID(),reason:reason.trim(),referenceNumber:needsRefundPayment?referenceNumber.trim():"",items:selectedRefundItems.map(item=>({...item}))}});
    }catch(error){setMessage(error instanceof Error?error.message:'Refund could not be saved. No new refund was sent.');}
    finally{savingRefund.current=false;setRefundPending(false);}
  };

  return (
    <TindioScreen scroll testID="official-receipt-workspace">
      <TindioButton variant="ghost" disabled={refundPending||deliveryPending} onPress={back}>Back to receipts</TindioButton>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><TindioButton variant={action==="receipt"?"primary":"secondary"} disabled={refundPending||deliveryPending} onPress={()=>setAction("receipt")}>Receipt</TindioButton>{canDeliver?<TindioButton variant="secondary" disabled={refundPending||deliveryPending} onPress={()=>setAction("delivery")}>Email receipt</TindioButton>:null}{canRefund?<TindioButton variant="secondary" disabled={refundPending||deliveryPending} onPress={()=>setAction("refund")}>Refund items</TindioButton>:null}</View>
      <CashierReceiptSummary
        cashierName={detail.sale.cashierName}
        operator={detail.sale.operator}
        currencyCode={detail.sale.currencyCode}
        discountMinor={detail.sale.discountMinor}
        issuedAt={detail.receipt.issuedAt}
        lines={detail.items.map((item) => ({
          detail: item.sku,
          id: item.id,
          name: item.name,
          quantity: item.quantity,
          totalMinor: item.lineTotalMinor,
          unit: item.unit,
        }))}
        organizationName={detail.sale.organizationName}
        payments={detail.payments.map((payment) => ({
          amountMinor: payment.amountMinor,
          changeMinor: payment.changeMinor,
          id: payment.id,
          name: payment.name,
          tenderedMinor: payment.tenderedMinor,
        }))}
        reference={String(detail.receipt.number)}
        registerName={detail.sale.registerName}
        status="official"
        storeName={detail.sale.storeName}
        subtotalMinor={detail.sale.subtotalMinor}
        taxMinor={detail.sale.taxMinor}
        totalMinor={detail.sale.totalMinor}
      />

      {canRefund && action==="refund" ? (
        <TindioWorkspaceSection description="Fractional sale lines must be returned in their full remaining quantity." title="Refundable items">
          {loyaltyPoints > 0 ? <>
            <Text>Full-sale return: restore {loyaltyPoints} original points and return {formatMoney(detail.sale.totalMinor - (detail.sale.loyaltyRedemptionMinor ?? 0), detail.sale.currencyCode)} as payment.</Text>
            <TindioButton onPress={() => setQuantities(Object.fromEntries(detail.items.map((item) => [item.id, String(remainingRefundQuantity(item.quantity, refundedBySaleItem.get(item.id) ?? 0))])))}>Select full sale</TindioButton>
          </> : null}
          {detail.items.map((item) => {
            const refunded = refundedBySaleItem.get(item.id) ?? 0;
            const refundable = remainingRefundQuantity(item.quantity, refunded);
            return (
              <TindioCard description={`Purchased ${item.quantity} ${item.unit} / refundable ${refundable}`} key={item.id} title={item.name}>
                {Number.isInteger(item.quantity) ? (
                <TindioInput accessibilityLabel={`Refund quantity for ${item.name}`} editable={refundable > 0} keyboardType="number-pad" label="Refund quantity" onChangeText={(value) => setQuantities((current) => ({ ...current, [item.id]: value.replace(/[^\d]/g, "") }))} placeholder="0" value={quantities[item.id] ?? "0"} />
                ) : (
                  <TindioListItem title={`Return full remaining ${refundable} ${item.unit}`}
                    selected={refundable > 0 && Number(quantities[item.id] ?? 0) === refundable}
                    onPress={() => { if (refundable > 0) setQuantities((current) => ({ ...current, [item.id]: Number(current[item.id] ?? 0) === refundable ? "0" : String(refundable) })); }} />
                )}
              </TindioCard>
            );
          })}
        </TindioWorkspaceSection>
      ) : null}

      {detail.refunds.length ? (
        <TindioWorkspaceSection title="Refund history">
          {detail.refunds.map((entry) => (
            <TindioCard description={entry.reason} key={entry.id} title={`Refund #${entry.number} / ${formatMoney(entry.totalMinor, detail.sale.currencyCode)}`}>
              {entry.loyaltyPointsRestored ? <Text>Restored {entry.loyaltyPointsRestored} original points; payment returned {formatMoney(entry.totalMinor - (entry.loyaltyValueRestoredMinor ?? 0), detail.sale.currencyCode)}.</Text> : null}
              {entry.items.map((item) => <Text key={item.id}>{item.name} / {item.quantity} {item.unit}</Text>)}
            </TindioCard>
          ))}
        </TindioWorkspaceSection>
      ) : null}

      {canDeliver && action==="delivery" ? (
        <TindioCard description="Delivery uses a stable operation identity when an outcome is unknown." title="Email receipt">
          <TindioInput keyboardType="email-address" label="Recipient" onChangeText={setRecipient} placeholder="Email recipient" value={recipient} />
          <TindioButton busy={deliveryPending} disabled={!recipient.trim()} onPress={() => void delivery()}>Email receipt</TindioButton>
        </TindioCard>
      ) : null}

      {canRefund && action==="refund" ? (
        <TindioCard description="Refunds are online only. An unknown result must be retried unchanged with the original identity." title="Submit refund">
          {paymentMethods.map((method) => (
            <TindioListItem
              detail={method.requiresReference ? "Reference required" : undefined}
              key={method.id}
              onPress={() => setPaymentMethodId(method.id)}
              selected={paymentMethodId === method.id}
              title={method.name}
            />
          ))}
          <TindioInput label="Refund reference" maxLength={120} onChangeText={setReferenceNumber} placeholder="Reference" value={referenceNumber} />
          <TindioInput label="Refund reason" maxLength={500} onChangeText={setReason} placeholder="Required reason" value={reason} />
          <TindioListItem onPress={() => setReturnToStock((current) => !current)} selected={returnToStock} title="Return eligible items to stock" />
          <TindioButton
            busy={refundPending}
            disabled={
              (needsRefundPayment && !paymentMethodId)
              || reason.trim().length < 2
              || selectedRefundItems.length === 0
              || !fullLoyaltyReturn
            }
            onPress={() => void refund()}
            variant="destructive"
          >
            Submit selected refund
          </TindioButton>
        </TindioCard>
      ) : null}

      {message ? <TindioFeedback description={message} kind="review" title="Receipt update" /> : null}
    </TindioScreen>
  );
}
