"use client";
import {WebStationFullCashier,type WebStationFullCashierProps} from './web-station-full-cashier';
import {inspectWebWorkspaceRoute} from './web-station-workspace-store';
import {WebStationDiscountApproval} from "./web-station-discount-approval";
import {stationDiscountApprovalSchema,stationApprovalMatchesCheckout,type StationDiscountApproval,type StationOperation} from "@tindio/contracts/station-operations";
import {stationCheckoutLinesMatch,stationPricingMatches} from "@tindio/contracts/station-cash-catalog";
import {ManualPriceDialog,ModifierPicker} from "./pos-item-editors";
import {defaultStationPricing,reviewStationCartPricing,type StationPricing,configureStationItem,mergeStationConfiguredCart,stationCartLineKey,stationCartItemToPosItem,stationConfiguredLineTotalMinor,stationQuantitySchema,type StationConfiguredLine} from "@tindio/contracts/station-cash-catalog";

import {stationCashTenderChoices,stationCashTenderInput,stationCashTenderFeedback} from "@tindio/contracts/station-cash-tender";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { posStationReceiptDetailSchema, stationReceiptMatchesCheckout,
  type PosStationReceiptDetail as ReceiptDetail, type StationReceiptReference } from "@tindio/contracts/station-receipt";
import type { StationActionGate } from "@tindio/contracts/station-shift";

import { posStationCashCheckoutSuccessSchema,
  type PosStationCashCheckoutRequest } from "@tindio/contracts/station-checkout";
import { formatStationCashMinor, POS_STATION_CHECKOUT_UNCONFIRMED_MESSAGE, POS_STATION_CHECKOUT_UNKNOWN_MESSAGE,
  posStationCashCheckoutOutcomeSuccessSchema } from
  "@tindio/contracts/station-checkout-outcome";
import type { PosStationCashCatalog } from "@tindio/contracts/station-cash-catalog";
import { POS_CASHIER_COPY as copy, type PosOperatorGrantResponse } from "@tindio/contracts/station-operator";
import styles from "./web-station.module.css";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PosDeviceIdentity } from "@/features/offline/offline-store";
import {
  acknowledgeStationSale, cancelStationPendingSale, completeStationPendingSale,
  readStationPendingSale, reserveStationPendingSale, stationSaleScope,
  readStationCashDraft, saveStationCashDraft,
  type StationPendingSale, type StationSaleCompletion,
} from "@/features/pos/station-pending-sale";
import { stationPost } from "@/features/pos/web-station-api";

type ActiveGrant = Extract<PosOperatorGrantResponse, { ok: true }>;
type CartItem = StationConfiguredLine;

function minorFromCash(value: string): number | null {
  if (!/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor > 0 && minor <= 1_000_000_000_000
    ? minor : null;
}

export function WebStationCashSale(props:WebStationFullCashierProps){
  return <StationCashierRoute key={JSON.stringify([props.identity.organizationId,props.identity.deviceId,props.storeId,props.registerId,props.grant.sessionId,props.grant.operator.employeeId])} {...props}/>;
}
function StationCashierRoute(props:WebStationFullCashierProps){
  const [route,setRoute]=useState<'loading'|'legacy'|'workspace'|'blocked'>('loading'),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{let live=true;void inspectWebWorkspaceRoute(props.identity).then(mode=>{
    if(!live)return;
    if(props.grant.operator.kind==='SHARED_LOCATION_OPERATOR'){
      if(mode==='saved-workspace'){setError('A named employee owns this saved workspace. Unlock with its original employee.');setRoute('blocked');}else setRoute('legacy');
    }else setRoute(mode==='legacy'?'legacy':'workspace');
  }).catch(cause=>{if(live){setError(cause instanceof Error?cause.message:'Saved station work could not be inspected.');setRoute('blocked');}});return()=>{live=false;};
  // This wrapper is keyed by the verified station and operator session.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[retry]);
  if(route==='loading')return <p role="status">Checking saved station work...</p>;
  if(route==='blocked')return <div><p role="alert">{error}</p><Button onClick={()=>setRetry(value=>value+1)}>Retry saved workspace</Button></div>;
  if(route==='workspace')return <WebStationFullCashier {...props}/>;
  if(props.destination==='tickets')return <div className="space-y-2"><p>Finish the original saved cash workflow in Sell before opening the ticket workspace.</p><Button variant="outline" onClick={()=>setRetry(value=>value+1)}>Check saved cash work</Button></div>;
  return <><LegacyWebStationCashSale {...props}/>{props.grant.operator.kind==='INDIVIDUAL_OPERATOR'?<Button variant="outline" onClick={()=>setRetry(value=>value+1)}>Open full cashier after finishing saved cash work</Button>:null}</>;
}

function LegacyWebStationCashSale({ catalog, catalogControls, catalogPaging, productsAvailable = true, identity, grant, storeId, registerId,
  lockAfterCheckout, onAccessLost, onCartChange, canSell, operationGate, onReceipt }: {
  catalog: PosStationCashCatalog;
  catalogControls?: ReactNode; catalogPaging?: ReactNode; productsAvailable?: boolean;
  identity: PosDeviceIdentity;
  grant: ActiveGrant;
  storeId: string;
  registerId: string;
  lockAfterCheckout: boolean;
  onAccessLost: () => void;
  onCartChange: (hasCart: boolean) => void;
  canSell: boolean; operationGate: StationActionGate; onReceipt: (receipt: StationReceiptReference) => void;
}) {
  const [configuration,setConfiguration]=useState<{item:PosStationCashCatalog["items"][number];price:number|null;stage:"price"|"modifiers";ids:string[];editingKey?:string}|null>(null);
  const [pricing,setPricing]=useState<StationPricing>(defaultStationPricing);
  const [approvalReview,setApprovalReview]=useState<{payload:PosStationCashCheckoutRequest['checkout'];initial:StationDiscountApproval|null;preparing:boolean}|null>(null);
  const approvalRef=useRef<typeof approvalReview>(null);
  const cancelApproval=()=>{approvalRef.current=null;setApprovalReview(null);};
  const [cart, setCart] = useState<CartItem[]>([]);
  const [methodId, setMethodId] = useState("");
  const [tender, setTender] = useState("");
  const [pending, setPending] = useState<StationPendingSale | null>(null);
  const [readyStorageKey, setReadyStorageKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [receiptDetail, setReceiptDetail] = useState<ReceiptDetail | null>(null);
  const [discardRequested, setDiscardRequested] = useState(false);
  const [pane, setPane] = useState<"products" | "cart">("products");
  const panePositions = useRef({ products: 0, cart: 0 });
  const paneFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(paneFrame.current), []);
  const changePane = (next: "products" | "cart") => {
    if (next === pane) return;
    panePositions.current[pane] = window.scrollY;
    setPane(next);
    cancelAnimationFrame(paneFrame.current);
    paneFrame.current = requestAnimationFrame(() => window.scrollTo({ top: panePositions.current[next], behavior: "instant" }));
  };
  const busyRef = useRef(false);
  const scope = stationSaleScope(identity.organizationId, identity.deviceId);
  const storageKey = `${scope}:${storeId}:${registerId}:${grant.sessionId}`;
  const storageReady = readyStorageKey === storageKey;
  const actorMatches = (value: Pick<StationPendingSale, "operatorKind" | "employeeId">) => value.operatorKind === grant.operator.kind
    && value.employeeId === grant.operator.employeeId;
  const formatMoney = (minor: number) => new Intl.NumberFormat(undefined,
    { style: "currency", currency: catalog.currencyCode }).format(minor / 100);
  const formatPendingMoney = (minor: number) => formatStationCashMinor(minor, pending?.currencyCode);
  const formatReceiptMoney = (minor: number) => formatStationCashMinor(minor, receiptDetail?.sale.currencyCode);
  const pricingReview=reviewStationCartPricing(cart,pricing,catalog),totals=pricingReview.totals;
  const totalMinor=totals.totalMinor;
  const tenderedMinor = minorFromCash(tender);
  const tenderFeedback=stationCashTenderFeedback(totalMinor,tenderedMinor);
  useEffect(() => {
    if (pending?.state === "COMPLETED" && pending.completion
      && pending.operatorKind === grant.operator.kind && pending.employeeId === grant.operator.employeeId) {
      onReceipt({ ...pending.completion, storeId: pending.storeId, registerId: pending.registerId,
        originalSessionId: pending.originalSessionId, operatorKind: pending.operatorKind,
        employeeId: pending.employeeId, currencyCode: pending.currencyCode });
    }
  }, [pending, grant.operator.kind, grant.operator.employeeId, onReceipt]);

  useEffect(() => {
    onCartChange(cart.length > 0);
    return () => onCartChange(false);
  }, [cart.length, onCartChange]);

  useEffect(()=>{approvalRef.current=null;const timer=setTimeout(()=>setApprovalReview(null),0);return()=>clearTimeout(timer);},[scope,storeId,registerId,grant.sessionId]);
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
        setMessage(POS_STATION_CHECKOUT_UNKNOWN_MESSAGE);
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
    void Promise.all([readStationPendingSale(scope), readStationCashDraft(scope)]).then(([value, draft]) => {
      if (!active) return;
      if (value && (value.organizationId !== identity.organizationId
        || value.deviceId !== identity.deviceId || value.storeId !== storeId
        || value.registerId !== registerId)) {
        setMessage("Stored sale scope changed. Ask a manager to review station storage.");
        return;
      }
      setPending(value);
      if (!value && draft) {
        if (draft.storeId !== storeId || draft.registerId !== registerId || !actorMatches(draft)) {
          setMessage("A saved cart belongs to another operator or station binding. Its original operator must resume or discard it.");
          return;
        }
        setCart(draft.items);setPricing(draft.pricing??defaultStationPricing());
        setMessage("Saved cart restored for this operator. Prices are estimates until checkout confirms them.");
      }
      setReadyStorageKey(storageKey);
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

  async function updateCart(next: CartItem[],nextPricing:StationPricing=pricing) {
    if (approvalRef.current || pending || !storageReady || busyRef.current) return;
    const release = operationGate.tryAcquire();
    if (!release) return;
    busyRef.current = true; setBusy(true);
    try {
      await saveStationCashDraft({ organizationId: identity.organizationId, deviceId: identity.deviceId,
        storeId, registerId, operatorKind: grant.operator.kind, employeeId: grant.operator.employeeId,pricing:nextPricing }, next);
      setCart(next);setPricing(next.length?nextPricing:defaultStationPricing()); setDiscardRequested(false);
    } catch { setMessage("Could not save this cart change. The previous saved cart is retained."); }
    finally { release(); busyRef.current = false; setBusy(false); }
  }

  function commitConfiguration(item:PosStationCashCatalog["items"][number],price:number|null,ids:string[],editingKey?:string){
    try{const line=configureStationItem(item,price,ids);const next=mergeStationConfiguredCart(cart,line,editingKey);setConfiguration(null);void updateCart(next);}
    catch(cause){setMessage(cause instanceof Error?cause.message:"Could not configure item.");}
  }
  function addItem(item:PosStationCashCatalog["items"][number],editing?:CartItem){
    if(!canSell||busy||pending)return;
    const state={item,price:editing?.unitPriceMinor??null,ids:editing?.modifierOptionIds??[],editingKey:editing?stationCartLineKey(editing):undefined};
    if(item.isVariablePrice)setConfiguration({...state,stage:"price"});
    else if(item.modifierGroups?.length)setConfiguration({...state,stage:"modifiers"});
    else commitConfiguration(item,null,[],state.editingKey);
  }
  function setQuantity(item:CartItem,value:number){
    if(!stationQuantitySchema.safeParse(value).success||(!item.allowFractionalQuantity&&!Number.isInteger(value))){setMessage("Enter a supported item quantity with up to three decimals.");return;}
    void updateCart(cart.map(line=>stationCartLineKey(line)===stationCartLineKey(item)?{...line,quantity:value}:line));
  }
  function changeQuantity(item:CartItem,delta:number){
    if(item.quantity+delta<=0){void updateCart(cart.filter(line=>stationCartLineKey(line)!==stationCartLineKey(item)));return;}
    setQuantity(item,Math.round((item.quantity+delta)*1000)/1000);
  }

  async function sendSale(value: StationPendingSale, alreadyAcquired = false) {
    if (!canSell || (busyRef.current && !alreadyAcquired)) return;
    const release = alreadyAcquired ? null : operationGate.tryAcquire();
    if (!alreadyAcquired && !release) return;
    busyRef.current = true; setBusy(true);
    try {
      const raw = await stationPost<unknown>("checkout/cash", identity,
        { grant: grant.grant, checkout: value.checkout });
      const parsed = posStationCashCheckoutSuccessSchema.safeParse(raw);
      if (!parsed.success
        || parsed.data.operator.kind !== value.operatorKind
        || parsed.data.operator.employeeId !== value.employeeId
        || parsed.data.operator.sessionId !== value.originalSessionId
        || (value.checkout.expectedTotalMinor!==undefined&&parsed.data.totalMinor!==value.checkout.expectedTotalMinor)
        || parsed.data.changeMinor !== value.checkout.cash.tenderedMinor - parsed.data.totalMinor) {
        setMessage(POS_STATION_CHECKOUT_UNCONFIRMED_MESSAGE);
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
      setMessage(POS_STATION_CHECKOUT_UNCONFIRMED_MESSAGE);
    } finally { release?.(); busyRef.current = false; setBusy(false); }
  }

  const sendApproval=(operation:StationOperation)=>stationPost<unknown>('operations',identity,{grant:grant.grant,operation});
  async function persistCandidate(checkoutValue:PosStationCashCheckoutRequest['checkout']){    const value: StationPendingSale = {
      scope, organizationId: identity.organizationId, deviceId: identity.deviceId,
      storeId, registerId, operatorKind: grant.operator.kind,
      employeeId: grant.operator.employeeId, originalSessionId: grant.sessionId,
      currencyCode: catalog.currencyCode,
      createdAt: new Date().toISOString(), checkout: checkoutValue,
      state: "PENDING", completion: null,
    };

      await reserveStationPendingSale(value);
      setPending(value);
      await sendSale(value, true);
  }
  async function completeApproved(result:StationDiscountApproval){
    const current=approvalRef.current;if(!current||pending||result.originalSessionId!==grant.sessionId||result.checkoutKey!==current.payload.idempotencyKey)return;
    const payload=current.payload;
    if(!stationCheckoutLinesMatch(cart,payload.items)||!stationPricingMatches(pricing,payload.pricing)||payload.expectedTotalMinor!==totalMinor||payload.cash.tenderedMinor!==tenderedMinor||payload.cash.paymentMethodId!==(methodId||catalog.cashPaymentMethods[0]?.id)){cancelApproval();setMessage('Sale changed. Request a new approval.');return;}
    const release=operationGate.tryAcquire();if(!release)return;busyRef.current=true;setBusy(true);
    try{cancelApproval();await persistCandidate({...payload,...(result.requestId?{approvalRequestId:result.requestId}:{})});}
    catch{try{setPending(await readStationPendingSale(scope));}catch{}setMessage('Approved checkout is unconfirmed. Review the saved sale before another payment.');}
    finally{release();busyRef.current=false;setBusy(false);}
  }
  async function checkout(){
    if(approvalRef.current||pricingReview.error||!canSell||!storageReady||pending||busyRef.current||!cart.length)return;
    const selectedMethod=methodId||catalog.cashPaymentMethods[0]?.id;
    if(!selectedMethod||!tenderedMinor||totalMinor<=0||tenderedMinor<totalMinor)return;
    const checkoutValue: PosStationCashCheckoutRequest["checkout"] = {
      idempotencyKey: crypto.randomUUID(),...(catalog.pricing?{configurationVersion:4 as const,pricing}:{configurationVersion:2 as const}),expectedTotalMinor:totalMinor,
      items: cart.map((item) => ({ productId: item.productId,
        variantId: item.variantId, quantity: item.quantity,unitPriceMinor:item.unitPriceMinor??null,modifierOptionIds:item.modifierOptionIds??[] })),
      cash: { paymentMethodId: selectedMethod, tenderedMinor },
    };

    const release=operationGate.tryAcquire();if(!release)return;busyRef.current=true;setBusy(true);
    try{
      if(checkoutValue.pricing?.discountId){
        const review={payload:checkoutValue,initial:null,preparing:true};approvalRef.current=review;setApprovalReview(review);
        const result=stationDiscountApprovalSchema.parse(await sendApproval({action:'approval-prepare',checkout:checkoutValue}));
        if(approvalRef.current?.payload.idempotencyKey!==checkoutValue.idempotencyKey)return;
        if(!stationApprovalMatchesCheckout(result,checkoutValue)||result.originalSessionId!==grant.sessionId||result.employeeId!==grant.operator.employeeId)throw Error('Approval response does not match this sale.');
        if(result.decision==='ALLOWED'){cancelApproval();await persistCandidate(checkoutValue);}
        else if(result.decision==='APPROVAL_REQUIRED'||result.decision==='APPROVED'){const next={payload:checkoutValue,initial:result,preparing:false};approvalRef.current=next;setApprovalReview(next);}
        else{cancelApproval();setMessage('This discount is denied, expired or unavailable.');}
        return;
      }
      await persistCandidate(checkoutValue);
    }catch{if(approvalRef.current?.preparing){const saved={...approvalRef.current,preparing:false};approvalRef.current=saved;setApprovalReview(saved);}try{setPending(await readStationPendingSale(scope));}catch{}setMessage('Checkout could not be confirmed. Keep the same key for review.');}
    finally{release();busyRef.current=false;setBusy(false);}
  }

  async function acknowledge() {
    if (!pending || !["COMPLETED", "CANCELLED"].includes(pending.state)
      || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    const wasCancelled = pending.state === "CANCELLED";
    try {
      const restored = wasCancelled ? await readStationCashDraft(scope) : null;
      if (restored && (!actorMatches(restored) || restored.storeId !== storeId || restored.registerId !== registerId)) {
        throw new Error("Saved cart ownership changed.");
      }
      await acknowledgeStationSale(scope, pending.checkout.idempotencyKey);
      if (wasCancelled){setCart(restored?.items??[]);setPricing(restored?.pricing??defaultStationPricing());}else setPricing(defaultStationPricing());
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
    busyRef.current = true; setBusy(true); setReceiptDetail(null);
    try {
      const raw = await stationPost<unknown>("receipts/detail", identity,
        { grant: grant.grant, receiptId });
      const parsed = posStationReceiptDetailSchema.safeParse(raw);
      if (!parsed.success || !stationReceiptMatchesCheckout(parsed.data, {
        ...pending.completion, storeId, registerId, originalSessionId: pending.originalSessionId,
        operatorKind: pending.operatorKind, employeeId: pending.employeeId, currencyCode: pending.currencyCode,
      })) {
        setMessage("Receipt detail could not be verified. Keep the completed sale for review.");
        return;
      }
      setReceiptDetail(parsed.data);
      setMessage("Receipt detail loaded from the station service.");
    } catch {
      setMessage("Receipt detail is unavailable. Keep the completed sale and retry.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  return <div className="space-y-3">
    {configuration?.stage==="price"?<ManualPriceDialog currencyCode={catalog.currencyCode} item={stationCartItemToPosItem(configuration.item)} initialMinor={configuration.price}
      onCancel={()=>setConfiguration(null)} onConfirm={price=>{if(configuration.item.modifierGroups?.length)setConfiguration({...configuration,price,stage:"modifiers"});else commitConfiguration(configuration.item,price,[],configuration.editingKey);}}/>:
      configuration?<ModifierPicker currencyCode={catalog.currencyCode} item={stationCartItemToPosItem(configuration.item)} groups={configuration.item.modifierGroups??[]} initialIds={configuration.ids}
        onCancel={()=>setConfiguration(null)} onConfirm={options=>commitConfiguration(configuration.item,configuration.price,options.map(option=>option.id),configuration.editingKey)}/>:null}

    <h3 className="sr-only">Cash checkout</h3>
    {message ? <p role="status" className="text-sm">{message}</p> : null}
    {!storageReady ? <p className="text-sm text-muted-foreground">
      Checking station sale storage. Checkout is blocked until this finishes.</p> : null}
    {!canSell ? <p role="status">Confirm an eligible open shift in Shift and cash before taking a payment. Saved checkout recovery remains available.</p> : null}
    {pending ? <div className="space-y-3 rounded-md border p-3 text-sm">
      {actorMatches(pending) ? pending.state === "COMPLETED" && pending.completion ? <>
        <p className="font-medium">Receipt #{pending.completion.receiptNumber}</p>
        <p>Total {formatPendingMoney(pending.completion.totalMinor)} · Change {formatPendingMoney(pending.completion.changeMinor)}</p>
        <Button type="button" variant="outline" disabled={busy}
          onClick={() => { void loadReceipt(pending.completion!.receiptId); }}>
          View receipt detail</Button>
        {receiptDetail?.receipt.id === pending.completion.receiptId ? <div
          className="space-y-2 rounded-md border p-3" aria-label="Receipt detail">
          <p className="font-medium">{receiptDetail.sale.operator.label} · Receipt #{receiptDetail.receipt.number}</p>
          <ul>{receiptDetail.items.map((item) => <li key={item.id}
            className="flex justify-between gap-2"><span>{item.name}{item.modifiers?.length?" · "+item.modifiers.join(", "):""} × {item.quantity}</span>
            <span>{formatReceiptMoney(item.lineTotalMinor)}</span></li>)}</ul>
          {receiptDetail.sale.subtotalMinor!==undefined?<p>Subtotal {formatReceiptMoney(receiptDetail.sale.subtotalMinor)} · Discount −{formatReceiptMoney(receiptDetail.sale.discountMinor??0)} · Tax {formatReceiptMoney(receiptDetail.sale.taxMinor??0)}{receiptDetail.sale.taxIsInclusive?' (included)':''}</p>:null}
          <p className="font-semibold">Total {formatReceiptMoney(receiptDetail.sale.totalMinor)}</p>
          {receiptDetail.payments.map((payment) => <p key={payment.id}>
            {payment.name}: {formatReceiptMoney(payment.amountMinor)}
            {payment.tenderedMinor !== null ? ` · Received ${formatReceiptMoney(payment.tenderedMinor)}` : ""}
            {payment.changeMinor !== null ? ` · Change ${formatReceiptMoney(payment.changeMinor)}` : ""}
          </p>)}
        </div> : null}
        <Button type="button" disabled={busy} onClick={() => { void acknowledge(); }}>
          {copy.nextSale}</Button>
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
      {approvalReview?.preparing?<p role="status">Checking sale approval…</p>:approvalReview?<WebStationDiscountApproval candidate={approvalReview.payload} initial={approvalReview.initial} send={sendApproval} onReady={result=>void completeApproved(result)} onCancel={cancelApproval}/>:null}
      <div className={styles.tabs} role="group" aria-label="Cashier view">
        <Button type="button" variant={pane === "products" ? "default" : "outline"} aria-pressed={pane === "products"} onClick={() => changePane("products")}>{copy.products}</Button>
        <Button type="button" variant={pane === "cart" ? "default" : "outline"} aria-pressed={pane === "cart"} onClick={() => changePane("cart")}>{copy.cart} ({cart.reduce((sum, item) => sum + item.quantity, 0)})</Button>
      </div>
      <div className={styles.panes}>
      <div className={pane === "cart" ? styles.hiddenCompact : ""}>
      {catalogControls}
      <ul aria-label="Products" className={`${styles.products} text-sm`}>
        {!catalog.items.length ? <li>No matching products at this location.</li> : null}
        {catalog.items.map((item) => <li key={`${item.productId}:${item.variantId ?? "simple"}`}>
          <button type="button" className={styles.product} aria-label={`Add ${item.name}, ${item.isVariablePrice?'Manual price':formatMoney(item.priceMinor)}`}
            disabled={!canSell || !productsAvailable || !storageReady || busy} onClick={() => addItem(item)}>
            <span className="font-medium">{item.name}</span>
            <span>{item.isVariablePrice?'Manual price':formatMoney(item.priceMinor)}</span>
            <span className="text-xs text-muted-foreground">{item.sku ?? item.unit}</span>
          </button>
        </li>)}
      </ul>
      {catalogPaging}
      </div>
      <div aria-label="Cart and payment" className={`${styles.cart} ${pane === "products" ? styles.hiddenCompact : ""} space-y-3 text-sm`}>
        <h3 className="text-lg font-semibold">{copy.cart}</h3>
      {pricingReview.error?<p role="alert">{pricingReview.error}</p>:null}
      {cart.length&&catalog.pricing?<fieldset disabled={busy||!!pending} className="grid gap-2"><legend>Sale details</legend>
        {catalog.pricing.canApplyDiscounts||pricing.discountId?<label>Discount<select aria-label="Sale discount" value={pricing.discountId??''} onChange={event=>void updateCart(cart,{...pricing,discountId:event.target.value||null})}>
          <option value="">No discount</option>{catalog.pricing.discounts.map(discount=><option key={discount.id} value={discount.id}>{discount.name}</option>)}</select></label>:null}
        <label>Tax<select aria-label="Sale tax" value={pricing.taxRateId??''} onChange={event=>void updateCart(cart,{...pricing,taxRateId:event.target.value||null})}>
          <option value="">Default tax{catalog.pricing.taxRates.some(tax=>tax.isDefault)?'':' (none configured)'}</option>{catalog.pricing.taxRates.map(tax=><option key={tax.id} value={tax.id}>{tax.name}{tax.isInclusive?' (included)':''}</option>)}</select></label>
        <p>Subtotal {formatMoney(totals.subtotalMinor)} · Discount −{formatMoney(totals.discountMinor)} · Tax {formatMoney(totals.taxMinor)}{totals.taxInclusive?' (included)':''}</p>
      </fieldset>:null}
      {cart.length ? <>
        {cart.map((item) => <div key={stationCartLineKey(item)}
          className={styles.line}>
          <span>{item.name} × {item.quantity}</span>
          <span>{formatMoney(stationConfiguredLineTotalMinor(item))}</span>
          {item.modifiers?.length?<span>{item.modifiers.map(option=>option.name).join(", ")}</span>:null}
          {(item.isVariablePrice||item.modifierGroups?.length)?<Button type="button" variant="outline" disabled={busy||!!pending} onClick={()=>addItem(item,item)}>Edit options</Button>:null}
          <label className="grid gap-1">Quantity<Input aria-label={item.name+" quantity"} type="number" min={item.allowFractionalQuantity?0.001:1} max={10000} step={item.allowFractionalQuantity?0.001:1} disabled={busy||!!pending} value={item.quantity} onChange={event=>setQuantity(item,Number(event.target.value))}/></label>
          <div className={styles.quantity}>
          <Button type="button" size="sm" variant="outline" disabled={busy}
            aria-label={`Remove one ${item.name}`} onClick={() => changeQuantity(item, -1)}>−</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy || item.quantity+1>=10_000}
            aria-label={`Add one ${item.name}`} onClick={() => changeQuantity(item, 1)}>+</Button>
          </div>
        </div>)}
        <p className="text-xl font-semibold">Total {formatMoney(totalMinor)}</p>
        {cart.length ? <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{copy.savedCart}</p>
          {discardRequested ? <>
            <p role="alert">Discard this unsent cart? This cannot remove a prepared or submitted checkout.</p>
            <Button type="button" disabled={busy} onClick={() => { void updateCart([]); }}>Confirm discard cart</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setDiscardRequested(false)}>Keep cart</Button>
          </> : <Button type="button" variant="outline" disabled={busy} onClick={() => setDiscardRequested(true)}>Discard saved cart</Button>}
        </div> : null}
        <div className="space-y-1"><Label htmlFor="station-cash-method">Cash method</Label>
          <select id="station-cash-method" className="w-full rounded-md border bg-background p-2"
            value={methodId || catalog.cashPaymentMethods[0]?.id || ""}
            onChange={(event) => setMethodId(event.target.value)}>
            {catalog.cashPaymentMethods.map((method) => <option key={method.id} value={method.id}>
              {method.name}</option>)}
          </select></div>
        <div className="flex flex-wrap gap-2" aria-label="Cash amount shortcuts">{stationCashTenderChoices(totalMinor,catalog.currencyCode).map((amount,index)=><Button key={amount} type="button" variant="outline" disabled={busy||!storageReady||!canSell||!!pending} onClick={()=>setTender(stationCashTenderInput(amount))}>{index===0?"Exact amount":formatMoney(amount)}</Button>)}</div>
        <div className="space-y-1"><Label htmlFor="station-cash-tender">{copy.received}</Label>
          <Input id="station-cash-tender" disabled={busy||!storageReady||!canSell||!!pending} inputMode="decimal" value={tender}
            maxLength={13}
            onChange={(event) => setTender(event.target.value)} /></div>
        <p aria-live="polite">{tenderFeedback.kind==="CHANGE"?"Change: "+formatMoney(tenderFeedback.amountMinor!):tenderFeedback.kind==="SHORT"?"Still needed: "+formatMoney(tenderFeedback.amountMinor!):"Enter cash received"}</p>
        <Button type="button" disabled={!canSell || busy || !storageReady || !tenderedMinor
          || tenderedMinor < totalMinor || !catalog.cashPaymentMethods.length}
          onClick={() => { void checkout(); }}>{copy.complete}</Button>
      </> : <p className="text-muted-foreground">Add products to start a sale.</p>}
      </div>
      </div>
      {cart.length ? <div className={styles.summary} aria-label="Saved cart summary">
        <span className={styles.summaryAmount}>{cart.reduce((sum, item) => sum + item.quantity, 0)} items · {formatMoney(totalMinor)}</span>
        <Button type="button" onClick={() => { changePane(pane === "cart" ? "products" : "cart"); }}>{pane === "cart" ? "Back to products" : "View cart"}</Button>
      </div> : null}
    </>}
  </div>;
}
