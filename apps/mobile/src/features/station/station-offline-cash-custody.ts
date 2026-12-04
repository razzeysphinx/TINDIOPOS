import type {SQLiteDatabase} from "expo-sqlite";
import {stationOfflineWorkspaceSchema,type StationOfflineWorkspace} from "@tindio/contracts/station-offline-workspace";
import type { PosCartLine } from "@tindio/contracts";

import {
  consumeOfflineTrustedTimeProof,
  type OfflineVerifierScope,
} from "../../../modules/tindio-offline-verifier";
import { enqueueSaleCompletedEvent,readOutboxEventForKey } from "../../db/outbox";
import {calculateLocalCartTotals,localCartLineTotalMinor,type LocalCartTotals} from "../local-first/local-cart";
import type {
  DurableOutboxEvent,
  DurableSaleSnapshot,
  SaleCompletedOutboxPayloadBeforeSequence,
} from "../outbox/outbox-types";
import {
  authorizeOfflineCashSale,
  type OfflineCashSaleBoundary,
  type OfflineStationSession,
} from "./station-offline-authority";

type PreparedShiftBoundary = OfflineCashSaleBoundary["shift"];
type PreparedInventoryBoundary = OfflineCashSaleBoundary["inventory"];

export type StationOfflineCashAcceptanceInput = {
  session: OfflineStationSession;
  workspace:StationOfflineWorkspace;
  acceptance:{eventId:string;idempotencyKey:string};
  onEnqueue:(transaction:SQLiteDatabase)=>Promise<void>;
  verifierScope: OfflineVerifierScope;
  shift: PreparedShiftBoundary;
  inventory: PreparedInventoryBoundary;
  cart: PosCartLine[];
  totals: LocalCartTotals;
  discountId: string | null;
  taxRateId: string | null;
  tenderedMinor: number;
};

export type StationOfflineCashAcceptanceResult =
  | { ok: true; event: DurableOutboxEvent }
  | { ok: false; reason: string };

const money = (minor: number) => (minor / 100).toFixed(2);

function validCartLine(line: PosCartLine) {
  return Number.isFinite(line.quantity) && line.quantity > 0
    && Number.isInteger(line.quantity) && line.quantity<=9999 && !line.allowFractionalQuantity
    && !line.isVariablePrice && line.manualPriceMinor === null
    && (line.modifierOptionIds?.length ?? 0) === 0
    && (line.modifiers?.length ?? 0) === 0
    && !(line.itemNote ?? "").trim();
}

function scopeMatchesSession(scope: OfflineVerifierScope, session: OfflineStationSession) {
  return scope.manifestId === session.manifestId
    && scope.organizationId === session.organizationId
    && scope.storeId === session.storeId
    && scope.registerId === session.registerId
    && scope.deviceId === session.deviceId
    && scope.employeeId === session.employeeId
    && scope.policyVersion === session.policyVersion
    && scope.permissionVersion === session.permissionVersion
    && scope.revocationCheckpoint === session.revocationCheckpoint
    && scope.expiresAtSec === session.expiresAtSec;
}

export async function acceptStationOfflineCashSale(
  input: StationOfflineCashAcceptanceInput,
): Promise<StationOfflineCashAcceptanceResult> {
  const { session } = input;
  if (!scopeMatchesSession(input.verifierScope, session)) {
    return { ok: false, reason: "OFFLINE_VERIFIER_SCOPE_MISMATCH" };
  }
  if (input.cart.length === 0 || input.cart.length > 100 || !input.cart.every(validCartLine)) {
    return { ok: false, reason: "UNSUPPORTED_OFFLINE_CART" };
  }
  if (!Number.isSafeInteger(input.totals.totalMinor) || input.totals.totalMinor>9_999_999_999_999 || input.totals.totalMinor <= 0
    || !Number.isSafeInteger(input.tenderedMinor) || input.tenderedMinor>9_999_999_999_999
    || input.tenderedMinor < input.totals.totalMinor) {
    return { ok: false, reason: "VALID_CASH_TENDER_REQUIRED" };
  }

  const parsedWorkspace=stationOfflineWorkspaceSchema.safeParse(input.workspace);
  if(!parsedWorkspace.success||!input.acceptance||typeof input.onEnqueue!=="function"
   ||!/^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(input.acceptance.eventId)
   ||!/^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(input.acceptance.idempotencyKey))return {ok:false,reason:"CUSTODY_NOT_PREPARED"};
  const w=parsedWorkspace.data;
  if(w.organizationId!==session.organizationId||w.deviceId!==session.deviceId||w.storeId!==session.storeId||w.registerId!==session.registerId||w.employeeId!==session.employeeId||w.policyId!==session.policyId||w.policyVersion!==session.policyVersion||w.permissionVersion!==session.permissionVersion||w.shiftId!==input.shift.shiftId)return {ok:false,reason:"OFFLINE_VERIFIER_SCOPE_MISMATCH"};
  if(input.discountId!==null||input.taxRateId!==null)return {ok:false,reason:"UNSUPPORTED_OFFLINE_CART"};
  const unique=new Set<string>();
  for(const line of input.cart){
   const key=line.productId+":"+(line.variantId??"simple"),item=w.items.find(i=>i.productId===line.productId&&i.variantId===line.variantId);
   if(!item||unique.has(key)||line.priceMinor!==item.priceMinor||line.productName!==item.name||line.unit!==item.unit)return {ok:false,reason:"CACHED_TOTALS_MISMATCH"};
   unique.add(key);
  }
  const cashMethod=w.cashPaymentMethods[0];
  const store={id:w.storeId,name:w.storeName},register={id:w.registerId,storeId:w.storeId,name:w.registerName};
  const context={core:{organization:{id:w.organizationId,name:w.organizationName,currencyCode:w.currencyCode}}};
  const verifiedTotals=calculateLocalCartTotals(input.cart,null,null);
  if(verifiedTotals.subtotalMinor!==input.totals.subtotalMinor||verifiedTotals.discountMinor!==input.totals.discountMinor||verifiedTotals.taxMinor!==input.totals.taxMinor||verifiedTotals.totalMinor!==input.totals.totalMinor)return {ok:false,reason:"CACHED_TOTALS_MISMATCH"};
  const existing=await readOutboxEventForKey(session.organizationId,input.acceptance.idempotencyKey);
  if(existing){
   const payloadItems=existing.payload.checkout.items;
   if(existing.eventId!==input.acceptance.eventId||existing.deviceId!==session.deviceId||existing.storeId!==session.storeId||existing.registerId!==session.registerId||existing.snapshot.employeeId!==session.employeeId||existing.snapshot.tenderedMinor!==input.tenderedMinor||existing.payload.offline.operatorManifest?.manifestId!==session.manifestId||existing.payload.offline.operatorManifest?.verifierId!==input.verifierScope.verifierId||existing.snapshot.totalMinor!==input.totals.totalMinor||existing.snapshot.currencyCode!==w.currencyCode
     ||JSON.stringify(payloadItems.map(i=>[i.productId,i.variantId,i.quantity]))!==JSON.stringify(input.cart.map(i=>[i.productId,i.variantId,i.quantity])))return {ok:false,reason:"CUSTODY_NOT_PREPARED"};
   return {ok:true,event:existing};
  }
  let proof;
  try {
    proof = await consumeOfflineTrustedTimeProof(input.verifierScope);
  } catch {
    return { ok: false, reason: "OFFLINE_TRUSTED_TIME_UNAVAILABLE" };
  }
  if (proof.attestationId !== input.verifierScope.trustedTimeAttestationId) {
    return { ok: false, reason: "OFFLINE_TRUSTED_TIME_INVALID" };
  }
  const {eventId,idempotencyKey}=input.acceptance;
  const authorization = authorizeOfflineCashSale(session, {
    organizationId: session.organizationId,
    storeId: session.storeId,
    registerId: session.registerId,
    deviceId: session.deviceId,
    employeeId: session.employeeId,
    policyVersion: session.policyVersion,
    permissionVersion: session.permissionVersion,
    trustedTimeSec: proof.trustedTimeSec,
    trustedSequence: proof.trustedSequence,
    paymentKind: "CASH",
    idempotencyKey,
    custodyState: "PREPARED",
    shift: input.shift,
    inventory: input.inventory,
  });
  if (!authorization.ok) return { ok: false, reason: authorization.reason };

  const createdAt = new Date(proof.trustedTimeSec * 1000).toISOString();
  const localReference = `OFF-${idempotencyKey.replaceAll("-", "").slice(0, 10).toUpperCase()}`;
  const changeMinor = input.tenderedMinor - input.totals.totalMinor;
  const checkout = {
    storeId: session.storeId,
    registerId: session.registerId,
    idempotencyKey,
    customerId: null,
    loyaltyRedemptionPoints: 0,
    discountId: input.discountId,
    taxRateId: input.taxRateId,
    diningOptionId: null,
    openTicketId: null,
    offlineExpectedTotalMinor: input.totals.totalMinor,
    items: input.cart.map((line) => ({
      productId: line.productId, variantId: line.variantId, quantity: line.quantity,
      unitPriceMinor: null, modifierOptionIds: [], itemNote: null,
    })),
    payments: [{
      paymentMethodId: cashMethod.id,
      tenderedAmount: money(input.tenderedMinor),
      referenceNumber: "",
      note: "",
    }],
  };
  const payload: SaleCompletedOutboxPayloadBeforeSequence = {
    checkout,
    offline: {
      localReceiptReference: localReference,
      createdAt,
      shiftId: authorization.shiftId,
      deviceId: session.deviceId,
      operatorManifest: {
        manifestId: session.manifestId,
        verifierId: input.verifierScope.verifierId,
        employeeId: session.employeeId,
        policyVersion: session.policyVersion,
        permissionVersion: session.permissionVersion,
        revocationCheckpoint: session.revocationCheckpoint,
        trustedTimeSec: proof.trustedTimeSec,
        trustedSequence: proof.trustedSequence,
      },
    },
  };
  const snapshot: DurableSaleSnapshot = {
    version: 2,
    capturedAt: createdAt,
    organizationId: session.organizationId,
    storeId: session.storeId,
    registerId: session.registerId,
    shiftId: authorization.shiftId,
    deviceId: session.deviceId,
    employeeId: session.employeeId,
    employeeName: session.displayName,
    organizationName: context.core.organization.name,
    storeName: store.name,
    registerName: register.name,
    currencyCode: context.core.organization.currencyCode,
    localReceiptReference: localReference,
    subtotalMinor: input.totals.subtotalMinor,
    discountMinor: input.totals.discountMinor,
    taxMinor: input.totals.taxMinor,
    totalMinor: input.totals.totalMinor,
    tenderedMinor: input.tenderedMinor,
    changeMinor,
    itemCount: input.cart.reduce((count, line) => count + line.quantity, 0),
    discount: null,
    tax: null,
    payment: { methodId: cashMethod.id, methodName: cashMethod.name, methodType: "CASH" },
    lines: input.cart.map((line, index) => ({
      lineNumber: index + 1,
      productId: line.productId,
      variantId: line.variantId,
      productName: line.productName,
      variantName: line.variantName,
      sku: line.sku,
      barcode: line.barcode,
      unit: line.unit,
      quantity: line.quantity,
      unitPriceMinor: line.priceMinor,
      modifierTotalMinor: 0,
      lineTotalMinor: localCartLineTotalMinor(line),
    })),
  };
  try {
    const event = await enqueueSaleCompletedEvent({
      eventId,
      organizationId: session.organizationId,
      storeId: session.storeId,
      registerId: session.registerId,
      deviceId: session.deviceId,
      shiftId: authorization.shiftId,
      idempotencyKey,
      localReference,
      payload,
      snapshot,
      createdAt,
    },input.onEnqueue);
    return event ? { ok: true, event } : { ok: false, reason: "DURABLE_ENQUEUE_FAILED" };
  } catch {
    return { ok: false, reason: "DURABLE_ENQUEUE_FAILED" };
  }
}
