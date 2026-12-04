import {StationDiscountApprovalPanel} from './station-discount-approval';
import {StationFullCashier} from './station-full-cashier';
import {recoverStationOutagePermits} from './station-outage-recovery';
import {stationWorkspace} from './station-workspace-api';
import {readWorkspaceState} from './station-workspace-store';
import {canReleaseTransactionCustody} from '../offline/transaction-custody';
import type {StationWorkspaceResult} from '@tindio/contracts/station-workspace';
import {ownerAccess} from '../session/owner-access-api';
import {stationDiscountApprovalSchema,stationApprovalMatchesCheckout,type StationDiscountApproval} from '@tindio/contracts/station-operations';
import {stationCheckoutLinesMatch,stationPricingMatches} from '@tindio/contracts/station-cash-catalog';
import {posItemKey} from "@tindio/contracts/cart";
import {defaultStationPricing,reviewStationCartPricing,type StationPricing,configureStationItem,mergeStationConfiguredCart,stationCartLineKey,stationCartItemToPosItem,stationQuantitySchema} from "@tindio/contracts/station-cash-catalog";
import {VariablePriceEditor,ModifierPicker} from "../cashier/cashier-editors";
import {StationOverlay} from "./station-overlay";
import type {PosCartLine} from "@tindio/contracts";
import {CashierCartWorkspace} from "../cashier/cashier-cart-workspace";
import {CashierTenderPanel} from "../cashier/cashier-tender-panel";
import {CashierShiftGate} from "../cashier/cashier-pos-frame";
import {TindioButton} from "../../ui/tindio-button";
import {SafeAreaView} from "react-native-safe-area-context";
import {stationCashTenderChoices,stationCashTenderInput} from "@tindio/contracts/station-cash-tender";
import {assertStationDeliveryReady} from "./station-delivery-custody";
import {syncStationOfflineOutboxBatches} from "../outbox/outbox-sync";
import { StationProductBrowser } from "./station-product-browser";
import {StationOperations} from "./station-operations";
import {stationPayInStore} from "./station-pay-in-store";
import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { ScrollView, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { POS_CASHIER_COPY as copy } from "@tindio/contracts/station-operator";
import { tindioTheme } from "../../ui/theme";
import { useTindioResponsiveLayout } from "../../ui/tindio-responsive";
import type { PosStationCashCatalog } from "@tindio/contracts/station-cash-catalog";
import { formatStationCashMinor, POS_STATION_CHECKOUT_UNCONFIRMED_MESSAGE,
  POS_STATION_CHECKOUT_UNKNOWN_MESSAGE } from "@tindio/contracts/station-checkout-outcome";
import type { MobileDeviceIdentity } from "../device/device-store";
import {
  stationOperation,stationCashCatalog, stationCashCheckout, stationCashCheckoutOutcome,
  stationOpenShift, stationCloseShift, stationShiftStatus, stationReceiptDetail, type StationBootstrap, type StationGrant,
} from "./station-api";
import {
  acknowledgeStationCashIntent, completeStationCashIntent, loadStationCartState,loadStationCart, loadUnresolvedStationCashIntent, markStationCashIntent,
  prepareStationCashIntent, saveStationCart, type StationCartItem, type StationCashIntent,
} from "./station-cash-custody";
import { stationCashAmountMinor } from "./station-cash-amount";
import { canSubmitStationCashIntent, stationCashCompletionMatchesIntent,
  stationCashIntentMatchesScope, stationCashOutcomeMatchesIntent } from "./station-cash-recovery";
import { createStationCashierOperationGate } from "./station-cashier-operation";
import { stationReceiptMatchesCheckout, rememberStationReceipt, type StationReceiptReference, type PosStationReceiptDetail } from "@tindio/contracts/station-receipt";
import { POS_STATION_SECTIONS, POS_STATION_CASH_HANDOFF } from "@tindio/contracts/station-shift";
import { StationRecentReceipts } from "./station-recent-receipts";

const touch = { minHeight: 48, minWidth: 48, borderRadius: 8, padding: 12, justifyContent: "center" as const };
const money = (minor: number, currency: string) => `${currency} ${(minor / 100).toFixed(2)}`;
const sameOperator = (intent: StationCashIntent, grant: StationGrant) =>
  intent.operatorKind === grant.operator.kind && intent.employeeId ===
    (grant.operator.kind === "INDIVIDUAL_OPERATOR" ? grant.operator.employeeId : null);

export function StationCashier(props:Parameters<typeof LegacyStationCashier>[0]){
  const {section}=useLocalSearchParams<{section?:string}>();
  const [reference,setReference]=useState<Extract<StationWorkspaceResult,{kind:'REFERENCE'}>|null>(null),[resolvedScope,setResolvedScope]=useState(''),[blocked,setBlocked]=useState(''),[retry,setRetry]=useState(0),[localPayment,setLocalPayment]=useState(false);
  const {identity,grant,station}=props;
  const [outageRecovery,setOutageRecovery]=useState({ready:false,message:''});
  const key=JSON.stringify([identity.organizationId,identity.credential.deviceId,station.storeId,station.registerId,grant.operator.employeeId,grant.sessionId,station.policy.version]);
  const fullForScope=reference?.currentOperatorSessionId===grant.sessionId&&reference?.organizationId===identity.organizationId&&reference?.deviceId===identity.credential.deviceId;
  const latestProps=useRef(props),fullForScopeRef=useRef(fullForScope);
  useLayoutEffect(()=>{latestProps.current=props;fullForScopeRef.current=fullForScope;},[props,fullForScope]);
  useEffect(()=>{let active=true;void (async()=>{
    const {identity,grant,station}=latestProps.current;
    if(grant.operator.kind!=='INDIVIDUAL_OPERATOR'||!grant.operator.employeeId){const custody=await canReleaseTransactionCustody();if(active){setReference(null);setBlocked(custody.summary.stationWorkspaceStates?'A saved workspace needs its original named employee. Enter that employee’s PIN to recover it.':'');setResolvedScope(key);}return;}
    let hasWorkspace=false,storageChecked=false;
    try{
      const state=await readWorkspaceState({organizationId:identity.organizationId,deviceId:identity.credential.deviceId,storeId:station.storeId,registerId:station.registerId,employeeId:grant.operator.employeeId});hasWorkspace=!!state;storageChecked=true;
      const recovery=state?.intent||state?.support?{ready:false,message:''}:await recoverStationOutagePermits(identity,grant);
      if(active)setOutageRecovery(recovery);
      // Old saved work must be resolved by its original implementation before migration.
      if(!state&&!(await canReleaseTransactionCustody()).ok){if(fullForScopeRef.current)throw Error('Resolve the original transaction custody before continuing.');if(active){setReference(null);setBlocked('');setResolvedScope(key);}return;}
      const result=await stationWorkspace(identity,grant,station,{action:'reference'});
      if(result.kind!=='REFERENCE')throw Error('Cashier workspace unavailable.');
      if(active){setReference(result);setBlocked('');setResolvedScope(key);}
    }catch(e){if(active){if(!fullForScopeRef.current)setReference(null);setBlocked(hasWorkspace||fullForScopeRef.current||!storageChecked?e instanceof Error?e.message:'Reconnect to restore the original saved station workspace.':'');setResolvedScope(key);}}
  })().catch(()=>{if(active){setBlocked('Saved transaction custody could not be read. Retry without clearing application storage.');setResolvedScope(key);}});return()=>{active=false;};},[key,retry]);
  if(resolvedScope!==key)return <Text>Opening cashier workspace…</Text>;
  if(blocked)return <View style={{gap:12}}><Text accessibilityRole="alert">{blocked}</Text><Text>Your original saved work remains on this device.</Text><TindioButton onPress={()=>setRetry(value=>value+1)}>Retry connection</TindioButton></View>;
  if(reference)return <StationFullCashier key={key} {...props} outageRecovery={outageRecovery} reference={reference} destination={POS_STATION_SECTIONS.some(item=>item.id===section)?section!:'sell'} paymentOpen={props.paymentOpen??localPayment} onPaymentOpenChange={props.onPaymentOpenChange??setLocalPayment}/>;
  if(section&&!['sell','receipts','shift'].includes(section))return <Text>These actions require an online named-employee workspace. Return to Sell to recover saved work, or reconnect and retry.</Text>;
  return <LegacyStationCashier {...props}/>;
}

function LegacyStationCashier({ identity, station, grant, onActivity, onSaleCompleted, pane, onPaneChange, onCartSummary, onShiftState, paymentOpen:controlledPaymentOpen, onPaymentOpenChange }: {
  identity: MobileDeviceIdentity; station: StationBootstrap; grant: StationGrant;
  onOutageHandler?:(handler:(()=>boolean)|null)=>void; onReconnect?:()=>void; routeActive?:boolean; isRouteActive?:()=>boolean;
  onActivity: () => void; onSaleCompleted: () => void;
  pane: "products" | "cart"; onPaneChange: (pane: "products" | "cart") => void;
  paymentOpen?:boolean; onPaymentOpenChange?:(open:boolean)=>void;
  onShiftState?:(open:boolean)=>void;
  onCartSummary: (summary: { quantity: number; total: string; visible: boolean; canCharge:boolean }) => void;
}) {
  const { allowsColumns } = useTindioResponsiveLayout();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const destination = POS_STATION_SECTIONS.some(item => item.id === section) ? section : "sell";
  const [localPaymentOpen,setLocalPaymentOpen]=useState(false);
  const paymentOpen=controlledPaymentOpen??localPaymentOpen;
  const setPaymentOpen=onPaymentOpenChange??setLocalPaymentOpen;
  const [shiftDialog,setShiftDialog]=useState(false);
  const [catalog, setCatalog] = useState<PosStationCashCatalog | null>(null);
  const [shiftOpen, setShiftOpen] = useState<boolean | null>(null);
  const [shiftOwnedByAnother, setShiftOwnedByAnother] = useState(false);
  const [shift, setShift] = useState<Awaited<ReturnType<typeof stationShiftStatus>>["shift"]>(null);
  const [openingNote, setOpeningNote] = useState("");
  const [countedCash, setCountedCash] = useState("");
  const [closingNote, setClosingNote] = useState("");
  const [closeRequested, setCloseRequested] = useState(false);
  const [recentReceipts, setRecentReceipts] = useState<StationReceiptReference[]>([]);
  const [cart, setCart] = useState<StationCartItem[]>([]);
  const [intent, setIntent] = useState<StationCashIntent | null>(null);
  const [tendered, setTendered] = useState("");
  const [openingCash, setOpeningCash] = useState("0.00");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [cashBlocked,setCashBlocked]=useState(true);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [operationGate] = useState(createStationCashierOperationGate);
  const [receiptDetail, setReceiptDetail] = useState<PosStationReceiptDetail | null>(null);
  const [discardRequested, setDiscardRequested] = useState(false);
  const knownShiftId = useRef<string | null>(null);
  const [configuration,setConfiguration]=useState<{item:PosStationCashCatalog["items"][number];price:number|null;stage:"price"|"modifiers";ids:string[];editingKey?:string}|null>(null);

  const [pricing,setPricing]=useState<StationPricing>(defaultStationPricing);

  const [approvalReview,setApprovalReview]=useState<{payload:StationCashIntent['payload'];initial:StationDiscountApproval|null;preparing:boolean}|null>(null);
  const approvalRef=useRef<typeof approvalReview>(null);
  const cancelApproval=useCallback(()=>{approvalRef.current=null;setApprovalReview(null);},[]);
  const reload = useCallback(async () => {
    const release = operationGate.tryAcquire();
    if (!release) return;
    setBusy(true); setError(null);
    cancelApproval();setCatalog(null); setShiftOpen(null); setShiftOwnedByAnother(false); setCart([]); setReceiptDetail(null);
    try {
      const savedIntent = await loadUnresolvedStationCashIntent(identity);
      setIntent(savedIntent);
      const savedState=await loadStationCartState(identity,grant,station);
      const savedCart=savedState.items;setPricing(savedIntent?.state==='COMPLETED'?defaultStationPricing():savedState.pricing);
      setCart(savedIntent?.state === "COMPLETED" ? [] : savedCart);
      await syncStationOfflineOutboxBatches(identity.organizationId,identity.credential.deviceId);
      await assertStationDeliveryReady(identity.organizationId);
      const status = await stationShiftStatus(identity, grant);
      if (status.storeId !== station.storeId || status.registerId !== station.registerId) throw new Error("Register shift scope changed. Lock POS and verify this station again.");
      if (knownShiftId.current !== (status.shift?.id ?? null)) {
        setCloseRequested(false); setCountedCash(""); setClosingNote("");
      }
      knownShiftId.current = status.shift?.id ?? null;
      setShift(status.shift);
      const ownedByAnother = grant.operator.kind === "INDIVIDUAL_OPERATOR"
        && !!status.shift && status.shift.custodianEmployeeId !== grant.operator.employeeId;
      setShiftOwnedByAnother(ownedByAnother);
      setShiftOpen(Boolean(status.shift) && !ownedByAnother);
      const nextCatalog = await stationCashCatalog(identity, grant);
      if (nextCatalog.storeId !== station.storeId || nextCatalog.registerId !== station.registerId) {
        throw new Error("Catalog station scope changed. Lock POS and verify this station again.");
      }
      setCatalog(nextCatalog);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open the station cashier."); }
    finally { release(); setBusy(false); }
  }, [identity, grant, station, operationGate,cancelApproval]);
  // Expiry-only refreshes must not collapse the cashier or replace an in-flight
  // cart/tender view. A changed credential, session, binding or policy reloads it.
  const reloadRef = useRef(reload);
  useEffect(() => { reloadRef.current = reload; }, [reload]);
  const accessKey = JSON.stringify([identity.organizationId, identity.credential.deviceId,
    identity.credential.secret, station.storeId, station.registerId, station.policy.version,
    grant.grant, grant.sessionId, grant.policyVersion, grant.operator.kind, grant.operator.employeeId]);
  useEffect(() => { const timer = setTimeout(() => void reloadRef.current(), 0); return () => clearTimeout(timer); }, [accessKey]);

  const updateCart = async (next: StationCartItem[],nextPricing:StationPricing=pricing) => {
    if (busy || intent || cashBlocked || approvalRef.current) return;
    const release = operationGate.tryAcquire();
    if (!release) return;
    onActivity(); setBusy(true); setError(null);
    try { await saveStationCart(identity, station, grant, next,nextPricing); setCart(next);setPricing(next.length?nextPricing:defaultStationPricing()); setDiscardRequested(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the cart."); }
    finally { release(); setBusy(false); }
  };
  const commitConfiguration=(item:PosStationCashCatalog["items"][number],price:number|null,ids:string[],editingKey?:string)=>{
    try{const line=configureStationItem(item,price,ids);const next=mergeStationConfiguredCart(cart,line,editingKey);setConfiguration(null);void updateCart(next);}
    catch(cause){setError(cause instanceof Error?cause.message:"Could not configure this item.");}
  };
  const add=(item:PosStationCashCatalog["items"][number],editingLine?:PosCartLine)=>{
    if(busy||cashBlocked||intent||approvalRef.current)return;
    const state={item,price:editingLine?.manualPriceMinor??null,ids:editingLine?.modifierOptionIds??[],editingKey:editingLine?posItemKey(editingLine):undefined};
    onActivity();
    if(item.isVariablePrice)setConfiguration({...state,stage:"price"});
    else if(item.modifierGroups?.length)setConfiguration({...state,stage:"modifiers"});
    else commitConfiguration(item,null,[],state.editingKey);
  };
  const pricingReview=reviewStationCartPricing(cart,pricing,catalog),totals=pricingReview.totals;
  const totalMinor=totals.totalMinor;
  const tenderedMinor = stationCashAmountMinor(tendered);

  const currency = catalog?.currencyCode ?? "PHP";
  const selectedPaymentMethodId = catalog?.cashPaymentMethods.some((method) => method.id === paymentMethodId)
    ? paymentMethodId : catalog?.cashPaymentMethods[0]?.id ?? "";
  const displayCart:PosCartLine[]=cart.map(item=>({...stationCartItemToPosItem(item),quantity:item.quantity,manualPriceMinor:item.unitPriceMinor??null,modifierOptionIds:item.modifierOptionIds??[],modifiers:item.modifiers??[]}));

  const unavailable=()=>setError("This action is unavailable for this station's selling policy.");
  useEffect(()=>{onShiftState?.(shiftOpen===true);},[shiftOpen,onShiftState]);
  const quantity = cart.reduce((sum, item) => sum + item.quantity, 0);
  useEffect(() => { onCartSummary({ quantity, total: money(totalMinor, currency), canCharge:!pricingReview.error&&totalMinor>0&&!busy&&!cashBlocked&&!!selectedPaymentMethodId&&!!cart.length&&shiftOpen===true&&!intent, visible: Boolean(destination === "sell" && shiftOpen && !intent && quantity) }); },
    [pricingReview.error,quantity, totalMinor, currency, shiftOpen, intent, onCartSummary, destination,busy,cashBlocked,selectedPaymentMethodId,cart.length]);
  useEffect(() => {
    if (intent?.state === "COMPLETED" && intent.completion && intent.operatorKind === grant.operator.kind && intent.employeeId === grant.operator.employeeId
      && stationCashIntentMatchesScope(intent, { organizationId: identity.organizationId, deviceId: identity.credential.deviceId, storeId: station.storeId, registerId: station.registerId })) {
      const reference: StationReceiptReference = { ...intent.completion, storeId: intent.storeId,
        registerId: intent.registerId, originalSessionId: intent.originalSessionId,
        operatorKind: intent.operatorKind, employeeId: intent.employeeId, currencyCode: intent.currencyCode };
      const timer = setTimeout(() => setRecentReceipts(previous => rememberStationReceipt(previous, reference)), 0);
      return () => clearTimeout(timer);
    }
  }, [intent, grant.operator.kind, grant.operator.employeeId, identity.organizationId, identity.credential.deviceId, station.storeId, station.registerId]);

  const resolve = async (current: StationCashIntent) => {
    const release = operationGate.tryAcquire();
    if (!release) return;
    if (!sameOperator(current, grant)) {
      release();
      setError("This checkout belongs to a different operator. That operator must unlock to recover it.");
      return;
    }
    setBusy(true); setError(null); onActivity();
    try {
      const outcome = await stationCashCheckoutOutcome(identity, grant, current.idempotencyKey);
      if (!stationCashOutcomeMatchesIntent(current, outcome, {
        organizationId: identity.organizationId, deviceId: identity.credential.deviceId,
        storeId: station.storeId, registerId: station.registerId, currentSessionId: grant.sessionId,
      })) {
        setError("The sale outcome does not match this saved checkout. Keep it for an authorized manager to reconcile.");
        return;
      }
      if (outcome.status === "COMPLETED") {
        await completeStationCashIntent(identity, current.idempotencyKey, outcome);
        setCart([]); setIntent({ ...current, state: "COMPLETED", completion: outcome });
        setMessage(`Sale completed. Receipt ${outcome.receiptNumber}. Change ${formatStationCashMinor(outcome.changeMinor, current.currencyCode)}.`);
        onSaleCompleted();
      } else if (outcome.status === "CANCELLED") {
        await markStationCashIntent(identity, current.idempotencyKey, "CANCELLED", outcome);
        setIntent({ ...current, state: "CANCELLED" });
        setMessage("Checkout was cancelled on the server. Acknowledge the reconciliation before continuing with the saved cart.");
      } else {
        await markStationCashIntent(identity, current.idempotencyKey, "UNKNOWN");
        setIntent({ ...current, state: "UNKNOWN" });
        setError(POS_STATION_CHECKOUT_UNKNOWN_MESSAGE);
      }
    } catch { setError(POS_STATION_CHECKOUT_UNKNOWN_MESSAGE); }
    finally { release(); setBusy(false); }
  };
  // Called only while checkout or retry owns the cashier operation gate.
  const submit = async (current: StationCashIntent) => {
    if (!canSubmitStationCashIntent(current, grant) || !stationCashIntentMatchesScope(current, {
      organizationId: identity.organizationId, deviceId: identity.credential.deviceId,
      storeId: station.storeId, registerId: station.registerId,
    })) {
      setError("This checkout cannot be retried in this session. Check the original sale outcome or ask an authorized manager to reconcile it.");
      return;
    }
    setBusy(true); setError(null); onActivity();
    try {
      await markStationCashIntent(identity, current.idempotencyKey, "SUBMITTING");
      const result = await stationCashCheckout(identity, grant, current.payload);
      if (!stationCashCompletionMatchesIntent(current, result)) {
        throw new Error("STATION_CHECKOUT_RESULT_MISMATCH");
      }
      await completeStationCashIntent(identity, current.idempotencyKey, result);
      setCart([]); setIntent({ ...current, state: "COMPLETED", completion: result });
      setMessage(`Sale completed. Receipt ${result.receiptNumber}. Change ${formatStationCashMinor(result.changeMinor, current.currencyCode)}.`);
      onSaleCompleted();
    } catch {
      await markStationCashIntent(identity, current.idempotencyKey, "UNKNOWN");
      const unknown = { ...current, state: "UNKNOWN" as const };
      setIntent(unknown);
      setError(POS_STATION_CHECKOUT_UNCONFIRMED_MESSAGE);
    }
  };
  const send = async (current: StationCashIntent) => {
    const release = operationGate.tryAcquire();
    if (!release) return;
    setBusy(true);
    try { await submit(current); }
    catch { setError(POS_STATION_CHECKOUT_UNCONFIRMED_MESSAGE); }
    finally { release(); setBusy(false); }
  };
  const persistCandidate=async(payload:StationCashIntent['payload'])=>{if(!catalog)throw Error('Catalogue unavailable.');
      await prepareStationCashIntent(identity, station, grant, payload, catalog.currencyCode);
      const next: StationCashIntent = { organizationId: identity.organizationId,
        deviceId: identity.credential.deviceId, idempotencyKey: payload.idempotencyKey,
        storeId: station.storeId, registerId: station.registerId,
        currencyCode: catalog.currencyCode,
        operatorKind: grant.operator.kind,
        originalSessionId: grant.sessionId,
        employeeId: grant.operator.kind === "INDIVIDUAL_OPERATOR" ? grant.operator.employeeId : null,
        payload, state: "PREPARED" };
      setIntent(next); setPaymentOpen(false);
      await submit(next);
  };
  const completeApproved=async(result:StationDiscountApproval)=>{
    const current=approvalRef.current;if(!current||intent||result.originalSessionId!==grant.sessionId||result.checkoutKey!==current.payload.idempotencyKey)return;
    const payload=current.payload;
    if(!stationCheckoutLinesMatch(cart,payload.items)||!stationPricingMatches(pricing,payload.pricing)||payload.expectedTotalMinor!==totalMinor||payload.cash.tenderedMinor!==tenderedMinor||payload.cash.paymentMethodId!==selectedPaymentMethodId){cancelApproval();setError('Sale changed. Request a new approval.');return;}
    const release=operationGate.tryAcquire();if(!release)return;setBusy(true);setError(null);
    try{cancelApproval();await persistCandidate({...payload,...(result.requestId?{approvalRequestId:result.requestId}:{})});}
    catch(cause){setError(cause instanceof Error?cause.message:'Could not prepare approved checkout.');}finally{release();setBusy(false);}
  };
  const checkout = async () => {
    if (approvalRef.current || cashBlocked || intent || !catalog || !shiftOpen || !cart.length || !selectedPaymentMethodId || pricingReview.error || totalMinor<=0 || tenderedMinor===null || tenderedMinor<totalMinor || !Number.isSafeInteger(totalMinor))return;
    const release=operationGate.tryAcquire();if(!release)return;
    try{setBusy(true);setError(null);
      const payload:StationCashIntent['payload'] = { idempotencyKey: Crypto.randomUUID(),...(catalog.pricing?{configurationVersion:4 as const,pricing}:{configurationVersion:2 as const}),expectedTotalMinor:totalMinor,
        items: cart.map((item) => ({ productId: item.productId, variantId: item.variantId, quantity: item.quantity,unitPriceMinor:item.unitPriceMinor??null,modifierOptionIds:item.modifierOptionIds??[] })),
        cash: { paymentMethodId: selectedPaymentMethodId, tenderedMinor } };

      if(payload.pricing?.discountId){
        const review={payload,initial:null,preparing:true};approvalRef.current=review;setApprovalReview(review);
        const result=stationDiscountApprovalSchema.parse(await stationOperation(identity,grant,{action:'approval-prepare',checkout:payload}));
        if(approvalRef.current?.payload.idempotencyKey!==payload.idempotencyKey)return;
        if(!stationApprovalMatchesCheckout(result,payload)||result.originalSessionId!==grant.sessionId||result.employeeId!==grant.operator.employeeId)throw Error('Approval response does not match this sale.');
        if(result.decision==='ALLOWED'){cancelApproval();await persistCandidate(payload);}
        else if(result.decision==='APPROVAL_REQUIRED'||result.decision==='APPROVED'){const next={payload,initial:result,preparing:false};approvalRef.current=next;setApprovalReview(next);}
        else{cancelApproval();setError('This discount is denied, expired or unavailable.');}
        return;
      }
      await persistCandidate(payload);
    }catch(cause){if(approvalRef.current?.preparing){const saved={...approvalRef.current,preparing:false};approvalRef.current=saved;setApprovalReview(saved);}setError(cause instanceof Error?cause.message:'Could not prepare checkout.');}finally{release();setBusy(false);}
  };
  const openShift = async () => {
    const amount = stationCashAmountMinor(openingCash);
    if (amount === null || grant.operator.kind !== "INDIVIDUAL_OPERATOR" || shiftOpen !== false) { setError("Enter a valid opening cash amount with an eligible named operator."); return; }
    if (openingNote.trim().length === 1) { setError("Use at least two characters for an optional note."); return; }
    const release = operationGate.tryAcquire();
    if (!release) return;
    setBusy(true); setError(null); onActivity();
    try {
      if(await stationPayInStore(identity.organizationId,identity.credential.deviceId).read())throw new Error("Recover and acknowledge the saved cash addition before opening a shift.");
      if (await loadUnresolvedStationCashIntent(identity)) throw new Error("Resolve and acknowledge the saved checkout before opening a shift.");
      setShiftOpen(null);
      await stationOpenShift(identity, grant, amount, openingNote.trim());
      const status = await stationShiftStatus(identity, grant);
      if (status.storeId !== station.storeId || status.registerId !== station.registerId
        || !status.shift || status.shift.custodianEmployeeId !== grant.operator.employeeId) throw new Error("Shift opening is unconfirmed. Refresh cashier before another drawer action.");
      setShift(status.shift); setShiftOpen(true); setShiftDialog(false); setOpeningNote(""); setMessage("Register shift opened.");
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open the shift."); }
    finally { release(); setBusy(false); }
  };
  const closeShift = async () => {
    const count = stationCashAmountMinor(countedCash);
    if (!closeRequested || !shift || shiftOpen !== true || count === null
      || grant.operator.kind !== "INDIVIDUAL_OPERATOR" || shift.custodianEmployeeId !== grant.operator.employeeId) return;
    if (closingNote.trim().length === 1) { setError("Use at least two characters for an optional note."); return; }
    const release = operationGate.tryAcquire();
    if (!release) return;
    setBusy(true); setError(null); onActivity();
    try {
      const pending = await loadUnresolvedStationCashIntent(identity);
      const savedCart = await loadStationCart(identity, grant, station);
      if (pending || savedCart.length || await stationPayInStore(identity.organizationId,identity.credential.deviceId).read()) throw new Error("Complete or discard the saved cart and acknowledge any checkout before closing this shift.");
      setShiftOpen(null);
      const result = await stationCloseShift(identity, grant, { shiftId: shift.id, countedCashMinor: count, closingNote: closingNote.trim() });
      setShift(null); setShiftOpen(false); setCloseRequested(false); setCountedCash(""); setClosingNote("");
      setMessage(`Shift closed. Expected ${formatStationCashMinor(result.expectedCashMinor, catalog?.currencyCode)}. Counted ${formatStationCashMinor(result.countedCashMinor, catalog?.currencyCode)}. Difference ${formatStationCashMinor(result.differenceMinor, catalog?.currencyCode)}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Shift close is unconfirmed. Refresh cashier before another drawer action."); }
    finally { release(); setBusy(false); }
  };
  const acknowledge = async (current: StationCashIntent) => {
    if (!["COMPLETED", "CANCELLED"].includes(current.state) || !sameOperator(current, grant)
      || !stationCashIntentMatchesScope(current, { organizationId: identity.organizationId,
        deviceId: identity.credential.deviceId, storeId: station.storeId, registerId: station.registerId })) return;
    const release = operationGate.tryAcquire();
    if (!release) return;
    setBusy(true); setError(null); onActivity();
    try {
      await acknowledgeStationCashIntent(identity, grant, current.idempotencyKey);
      if(current.state==='COMPLETED')setPricing(defaultStationPricing());
      setIntent(null); setTendered(""); setReceiptDetail(null);
      setMessage(current.state === "COMPLETED" ? "Sale acknowledged. Ready for another sale."
        : "Reconciled key acknowledged. The saved cart is ready to review.");
    } catch { setError("Could not acknowledge the checkout in station storage. Keep this result and try again."); }
    finally { release(); setBusy(false); }
  };

  const loadReceipt = async (current: StationCashIntent) => {
    if (current.state !== "COMPLETED" || !current.completion || !sameOperator(current, grant)
      || !stationCashIntentMatchesScope(current, { organizationId: identity.organizationId,
        deviceId: identity.credential.deviceId, storeId: station.storeId, registerId: station.registerId })) return;
    const release = operationGate.tryAcquire();
    if (!release) return;
    setBusy(true); setError(null); setReceiptDetail(null); onActivity();
    try {
      const detail = await stationReceiptDetail(identity, grant, current.completion.receiptId);
      if (!stationReceiptMatchesCheckout(detail, { ...current.completion,
        storeId: current.storeId, registerId: current.registerId, originalSessionId: current.originalSessionId,
        operatorKind: current.operatorKind, employeeId: current.employeeId, currencyCode: current.currencyCode })) {
        setError("Receipt detail could not be verified. Keep the completed sale for review.");
        return;
      }
      setReceiptDetail(detail); setMessage("Receipt detail loaded from the station service.");
    } catch { setError("Receipt detail is unavailable. Keep the completed sale and try again when connected."); }
    finally { release(); setBusy(false); }
  };

  const shiftControls=(<View style={{ gap: 12 }}>
    <Text accessibilityRole="header" style={styles.heading}>Shift and cash</Text>
    <Text>{POS_STATION_CASH_HANDOFF}</Text>
    {shift ? <Text>{shift.custodianEmployeeId === grant.operator.employeeId ? "You are responsible for this drawer." : "This drawer belongs to another operator."} Opened {new Date(shift.openedAt).toLocaleString()}.</Text> : null}
    {shiftOpen === true && shift && grant.operator.kind === "INDIVIDUAL_OPERATOR" && shift.custodianEmployeeId === grant.operator.employeeId ? <View style={styles.panel}>
      <Text accessibilityRole="header">Close register shift</Text>
      <Text>Counted cash</Text>
      <TextInput accessibilityLabel="Counted cash" value={countedCash} editable={!busy && !closeRequested} onChangeText={setCountedCash} keyboardType="decimal-pad" placeholder="Counted cash" style={styles.input} />
      <Text>Closing note (optional)</Text>
      <TextInput accessibilityLabel="Closing note (optional)" value={closingNote} editable={!busy && !closeRequested} onChangeText={setClosingNote} maxLength={500} placeholder="Closing note (optional)" style={styles.input} />
      {closeRequested ? <>
        <Text>Close this drawer with counted cash {formatStationCashMinor(stationCashAmountMinor(countedCash) ?? 0, catalog?.currencyCode)}? Complete or discard saved work first.</Text>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void closeShift()} style={touch}><Text>Confirm shift close</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setCloseRequested(false)} style={touch}><Text>Keep shift open</Text></Pressable>
      </> : <Pressable accessibilityRole="button" disabled={busy || stationCashAmountMinor(countedCash) === null} onPress={() => setCloseRequested(true)} style={touch}><Text>Close register shift</Text></Pressable>}
    </View> : null}
    {shiftOpen === null ? <Text>Refresh cashier to confirm this register shift before another drawer action.</Text> : null}
    {shiftOpen === false ? <View style={{ gap: 8 }}>
      <Text>{shiftOwnedByAnother
        ? "This register shift belongs to another employee. An authorized manager must close it before you can sell."
        : "No shift is open on this register."}</Text>
      {!shiftOwnedByAnother && grant.operator.kind === "INDIVIDUAL_OPERATOR" ? <>
        <Text>Opening cash</Text>
        <TextInput accessibilityLabel="Opening cash" value={openingCash} onChangeText={setOpeningCash}
          keyboardType="decimal-pad" style={{ minHeight: 48, borderWidth: 1, padding: 10 }} />
        <Text>Opening note (optional)</Text>
        <TextInput accessibilityLabel="Opening note (optional)" value={openingNote} onChangeText={setOpeningNote} maxLength={500} placeholder="Opening note (optional)" style={styles.input} />
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void openShift()} style={touch}><Text>Open shift</Text></Pressable>
      </> : !shiftOwnedByAnother ? <Text>An individual operator with shift permission must open the shift.</Text> : null}
    </View> : null}
    </View>);
  return <View style={{ gap: 14 }}>
    {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: "#A32D2D" }}>{error}</Text> : null}
    {busy ? <Text>Checking cashier state…</Text> : null}
    <StationOperations key={grant.sessionId} identity={identity} grant={grant} storeId={station.storeId} registerId={station.registerId} destination={destination ?? "sell"} shiftId={shiftOpen && shift?.custodianEmployeeId===grant.operator.employeeId ? shift.id : null} currency={catalog?.currencyCode??null} operationGate={operationGate} onBlocked={setCashBlocked} onAcknowledged={reload} onActivity={onActivity} />
    <StationRecentReceipts identity={identity} grant={grant} receipts={recentReceipts} visible={destination === "receipts"} onActivity={onActivity} />
    {destination==="shift"?shiftControls:null}
    {destination==="sell"&&shiftOpen===false&&!intent?<CashierShiftGate mode="online" conflict={shiftOwnedByAnother}
      canOpenShift={!busy&&!shiftOwnedByAnother&&grant.operator.kind==="INDIVIDUAL_OPERATOR"}
      storeName="Assigned store" registerName={station.deviceName} onOpenShift={()=>{setShiftDialog(true);onActivity();}}/>:null}
    <StationOverlay visible={shiftDialog} onRequestClose={()=>{if(!busy)setShiftDialog(false);}}>
      <SafeAreaView style={{flex:1,backgroundColor:tindioTheme.color.surface.app}}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:12}}>
          <Text accessibilityRole="header" style={styles.heading}>Open shift</Text>
          <Text>Register: {station.deviceName}</Text><Text>Cashier: {grant.operator.displayName}</Text>
          {error?<Text accessibilityRole="alert">{error}</Text>:null}{shiftControls}
          <TindioButton variant="secondary" disabled={busy} onPress={()=>setShiftDialog(false)}>Cancel</TindioButton>
        </ScrollView>
      </SafeAreaView>
    </StationOverlay>

    {intent ? <View style={{ gap: 8, display: destination === "sell" ? "flex" : "none" }}>
      {intent.state === "COMPLETED" || intent.state === "CANCELLED" ? <>
        {sameOperator(intent, grant) && stationCashIntentMatchesScope(intent, {
          organizationId: identity.organizationId, deviceId: identity.credential.deviceId,
          storeId: station.storeId, registerId: station.registerId,
        }) ? <>
        <Text accessibilityRole="header">{intent.state === "COMPLETED" ? "Sale completed" : "Manager reconciliation confirmed"}</Text>
        {intent.completion ? <Text>Receipt {intent.completion.receiptNumber}. Total {formatStationCashMinor(intent.completion.totalMinor, intent.currencyCode)}. Change {formatStationCashMinor(intent.completion.changeMinor, intent.currencyCode)}.</Text>
          : <Text>This checkout key is closed on the server. No sale was recorded for it.</Text>}
        {intent.state === "COMPLETED" && intent.completion ? <>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void loadReceipt(intent)} style={touch}>
            <Text>View receipt detail</Text>
          </Pressable>
          {receiptDetail && receiptDetail.receipt.id === intent.completion.receiptId ? <View style={{ gap: 8 }} accessibilityLabel="Receipt detail">
            <Text accessibilityRole="header">{receiptDetail.sale.operator.label} · Receipt {receiptDetail.receipt.number}</Text>
            {receiptDetail.items.map((item) => <Text key={item.id}>{item.name}{item.modifiers?.length?" · "+item.modifiers.join(", "):""} × {item.quantity} · {formatStationCashMinor(item.lineTotalMinor, receiptDetail.sale.currencyCode)}</Text>)}
            {receiptDetail.sale.subtotalMinor!==undefined?<Text>Subtotal {formatStationCashMinor(receiptDetail.sale.subtotalMinor,receiptDetail.sale.currencyCode)} · Discount −{formatStationCashMinor(receiptDetail.sale.discountMinor??0,receiptDetail.sale.currencyCode)} · Tax {formatStationCashMinor(receiptDetail.sale.taxMinor??0,receiptDetail.sale.currencyCode)}{receiptDetail.sale.taxIsInclusive?' (included)':''}</Text>:null}
      <Text>Total {formatStationCashMinor(receiptDetail.sale.totalMinor, receiptDetail.sale.currencyCode)}</Text>
            {receiptDetail.payments.map((payment) => <Text key={payment.id}>
              {payment.name}: {formatStationCashMinor(payment.amountMinor, receiptDetail.sale.currencyCode)}
              {payment.tenderedMinor !== null ? ` · Received ${formatStationCashMinor(payment.tenderedMinor, receiptDetail.sale.currencyCode)}` : ""}
              {payment.changeMinor !== null ? ` · Change ${formatStationCashMinor(payment.changeMinor, receiptDetail.sale.currencyCode)}` : ""}
            </Text>)}
          </View> : null}
        </> : null}
        <Pressable accessibilityRole="button" disabled={busy || !sameOperator(intent, grant)}
          onPress={() => void acknowledge(intent)} style={touch}>
          <Text>{intent.state === "COMPLETED" ? copy.nextSale : "Acknowledge reconciled key"}</Text>
        </Pressable>
        </> : <Text>A checkout from another operator or station binding needs review before this station can start a new sale.</Text>}
      </> : <>
      <Text accessibilityRole="header">Checkout recovery required</Text>
      <Text>Keep this cart and payment together until TINDIO confirms the outcome.</Text>
      <Pressable accessibilityRole="button" disabled={busy || !sameOperator(intent, grant)} onPress={() => void resolve(intent)} style={touch}><Text>Check sale outcome</Text></Pressable>
      {canSubmitStationCashIntent(intent, grant) ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void send(intent)} style={touch}><Text>Retry same sale</Text></Pressable>
        : <Text>The original session is unavailable for retry. Check the sale outcome or ask an authorized manager to reconcile it.</Text>}
      </>}
    </View> : null}
    <View style={{ display: destination === "sell" ? "flex" : "none", gap: 14 }}>
    {shiftOpen && !intent && catalog ? <>
      <View style={{ flexDirection: allowsColumns ? "row" : "column", gap: 16, alignItems: "flex-start" }}>
      <View style={{ flex: allowsColumns ? 1 : undefined, width: allowsColumns ? undefined : "100%", display: allowsColumns || pane === "products" ? "flex" : "none" }}>
        <StationProductBrowser identity={identity} grant={grant} initialCatalog={catalog} disabled={busy || cashBlocked}
          onAdd={add} onActivity={onActivity} />
      </View>
      {allowsColumns || pane === "cart" ? <View style={{ gap:12,flex: allowsColumns ? 1 : undefined, width: allowsColumns ? undefined : "100%" }}>
      {pricingReview.error?<Text accessibilityRole="alert">{pricingReview.error}</Text>:null}
      <CashierCartWorkspace cart={displayCart} currencyCode={currency} totals={totals} inventory={[]}
        compact={false} expanded canEditQuantity={!busy&&!cashBlocked} canRemove={!busy&&!cashBlocked}
        customerToolsEnabled={false} lineDetailsEnabled lineNotesEnabled={false} maxQuantity={10000} canApplyDiscounts={!!catalog.pricing?.canApplyDiscounts||!!pricing.discountId} discounts={catalog.pricing?.discounts??[]} discountId={pricing.discountId}
        taxes={catalog.pricing?.taxRates??[]} taxId={pricing.taxRateId} defaultTaxOption={catalog.pricing?{label:'Default tax · '+(catalog.pricing.taxRates.find(tax=>tax.isDefault)?.name??'none configured'),onPress:()=>void updateCart(cart,{...pricing,taxRateId:null})}:undefined} diningEnabled={false} diningOptions={[]} diningOptionId={null}
        selectedCustomer={null} customerQuery="" customerRows={[]} canCreateCustomers={false} online
        newCustomerName="" newCustomerEmail="" newCustomerPhone="" restrictionMessage={null}
        onToggle={()=>onPaneChange("products")}
        onQuantity={(target,value)=>{if(!stationQuantitySchema.safeParse(value).success){setError("Enter a supported quantity with up to three decimals.");return;}void updateCart(cart.map(item=>stationCartLineKey(item)===posItemKey(target)?{...item,quantity:value}:item));}}
        onRemove={target=>void updateCart(cart.filter(item=>stationCartLineKey(item)!==posItemKey(target)))}
        onNote={unavailable} onReconfigure={line=>{const item=cart.find(row=>stationCartLineKey(row)===posItemKey(line));if(item)add(item,line);}} onDiscount={id=>void updateCart(cart,{...pricing,discountId:id})} onTax={id=>void updateCart(cart,{...pricing,taxRateId:id})} onDining={unavailable}
        onCustomerQuery={unavailable} onSearchCustomers={unavailable} onSelectCustomer={unavailable}
        onNewCustomerName={unavailable} onNewCustomerEmail={unavailable} onNewCustomerPhone={unavailable} onCreateCustomer={unavailable}/>
      {allowsColumns?<TindioButton disabled={busy||cashBlocked||!cart.length||!selectedPaymentMethodId} onPress={()=>{setPaymentOpen(true);onActivity();}}>Charge</TindioButton>:null}
      {cart.length?<View style={{gap:8}}>{discardRequested?<>
        <Text accessibilityRole="alert">Discard this unsent cart?</Text>
        <TindioButton disabled={busy} onPress={()=>void updateCart([])}>Confirm discard cart</TindioButton>
        <TindioButton variant="secondary" disabled={busy} onPress={()=>setDiscardRequested(false)}>Keep cart</TindioButton>
      </>:<TindioButton variant="ghost" disabled={busy} onPress={()=>setDiscardRequested(true)}>Discard saved cart</TindioButton>}</View>:null}
      </View> : null}

      </View>
    </> : null}
    </View>
    <StationOverlay visible={!!approvalReview} onRequestClose={cancelApproval}>
      {approvalReview?.preparing?<Text>Checking sale approval…</Text>:approvalReview?<StationDiscountApprovalPanel candidate={approvalReview.payload} initial={approvalReview.initial} send={operation=>stationOperation(identity,grant,operation)} owner={input=>ownerAccess(identity.organizationId,input)} onReady={result=>void completeApproved(result)} onCancel={cancelApproval}/>:null}
    </StationOverlay>
    <StationOverlay visible={!!configuration} onRequestClose={()=>{setConfiguration(null);onActivity();}}>
      <SafeAreaView style={{flex:1}}>{configuration?.stage==="price"?<VariablePriceEditor item={stationCartItemToPosItem(configuration.item)} initialMinor={configuration.price}
        onCancel={()=>{setConfiguration(null);onActivity();}} onContinue={price=>{onActivity();if(configuration.item.modifierGroups?.length)setConfiguration({...configuration,price,stage:"modifiers"});else commitConfiguration(configuration.item,price,[],configuration.editingKey);}}/>:
        configuration?<ModifierPicker item={stationCartItemToPosItem(configuration.item)} groups={configuration.item.modifierGroups??[]} initialIds={configuration.ids}
          onCancel={()=>{setConfiguration(null);onActivity();}} onConfirm={options=>{onActivity();commitConfiguration(configuration.item,configuration.price,options.map(option=>option.id),configuration.editingKey);}}/>:null}
      </SafeAreaView>
    </StationOverlay>
    <StationOverlay visible={paymentOpen&&!intent} onRequestClose={()=>{if(!busy)setPaymentOpen(false);}}>
      <SafeAreaView style={{flex:1,backgroundColor:tindioTheme.color.surface.app}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:12}}>
        <TindioButton variant="secondary" disabled={busy} onPress={()=>{setPaymentOpen(false);onActivity();}}>Back to sale</TindioButton>
        {error?<Text accessibilityRole="alert">{error}</Text>:null}
        {catalog?.cashPaymentMethods.map(method=><Pressable key={method.id} accessibilityRole="radio" accessibilityState={{selected:selectedPaymentMethodId===method.id}} disabled={busy}
          onPress={()=>{setPaymentMethodId(method.id);onActivity();}} style={touch}><Text>{method.name}{selectedPaymentMethodId===method.id?" · Selected":""}</Text></Pressable>)}
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{stationCashTenderChoices(totalMinor,currency).map((amount,index)=><TindioButton key={amount} variant="secondary" disabled={busy||cashBlocked}
          onPress={()=>{setTendered(stationCashTenderInput(amount));onActivity();}}>{index===0?"Exact amount":money(amount,currency)}</TindioButton>)}</View>
        <CashierTenderPanel offlineControlsEnabled={false} currencyCode={currency} totalMinor={totalMinor} cashTender={tendered}
          tenderedMinor={tenderedMinor} changeMinor={tenderedMinor!==null&&tenderedMinor>=totalMinor?tenderedMinor-totalMinor:null}
          cashMethodAvailable={!!selectedPaymentMethodId} online offlineReadinessLabel="Preparation required" offlineSaleReady={false}
          hasCart={!!cart.length} onlineIntent={!!intent} onlineIntentMatchesCurrentContext={false} savingOffline={false}
          onlineCheckoutPending={busy} offlineDisabled onlineDisabled={busy||cashBlocked||!shiftOpen||!selectedPaymentMethodId||!cart.length||tenderedMinor===null||tenderedMinor<totalMinor||!Number.isSafeInteger(totalMinor)}
          saleMessage={null} saleResult={null} onCashTender={value=>{setTendered(value);onActivity();}}
          onSaveOffline={unavailable} onCompleteOnline={()=>void checkout()} onDismissResult={unavailable}/>
      </ScrollView></SafeAreaView>
    </StationOverlay>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void reload()} style={touch}><Text>Refresh cashier</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({
  panel: { gap: 12, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: tindioTheme.color.border.default, backgroundColor: tindioTheme.color.surface.card },
  heading: { fontSize: 18, fontWeight: "700", color: tindioTheme.color.content.primary },
  input: { minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: tindioTheme.color.border.strong, padding: 12, color: tindioTheme.color.content.primary, backgroundColor: tindioTheme.color.surface.input },
});
