import * as Crypto from "expo-crypto";
import type { PosCartLine } from "@tindio/contracts";

import {
  consumeOfflineTrustedTimeProof,
  type OfflineVerifierScope,
} from "../../../modules/tindio-offline-verifier";
import { enqueueSaleCompletedEvent } from "../../db/outbox";
import { getBusinessContextSnapshot } from "../../db/business-context-cache";
import { getActiveShiftSnapshot } from "../../db/shift-cache";
import {
  calculateLocalCartTotals,
  localCartLineTotalMinor,
  type LocalCartTotals,
} from "../local-first/local-cart";
import {
  getLocalDiscounts,
  getLocalPaymentMethods,
  getLocalTaxRates,
} from "../local-first/local-reference";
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
    && Number.isInteger(line.quantity)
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
  if (!Number.isInteger(input.totals.totalMinor) || input.totals.totalMinor <= 0
    || !Number.isInteger(input.tenderedMinor)
    || input.tenderedMinor < input.totals.totalMinor) {
    return { ok: false, reason: "VALID_CASH_TENDER_REQUIRED" };
  }

  const [context, shiftSnapshot, paymentMethods, discounts, taxRates] = await Promise.all([
    getBusinessContextSnapshot(session.organizationId),
    getActiveShiftSnapshot(session.organizationId, session.storeId, session.registerId),
    getLocalPaymentMethods(session.organizationId, session.storeId),
    getLocalDiscounts(session.organizationId),
    getLocalTaxRates(session.organizationId),
  ]);
  if (!context || context.core.organization.id !== session.organizationId) {
    return { ok: false, reason: "CACHED_BUSINESS_CONTEXT_REQUIRED" };
  }
  if (!shiftSnapshot || shiftSnapshot.shift.id !== input.shift.shiftId
    || shiftSnapshot.shift.storeId !== session.storeId
    || shiftSnapshot.shift.registerId !== session.registerId) {
    return { ok: false, reason: "ACTIVE_SHIFT_REQUIRED" };
  }
  const store = context.core.stores.find((candidate) => candidate.id === session.storeId);
  const register = context.core.registers.find((candidate) => candidate.id === session.registerId);
  if (!store || !register || register.storeId !== store.id) {
    return { ok: false, reason: "CACHED_TERMINAL_CONTEXT_REQUIRED" };
  }
  const cashMethod = paymentMethods.find((method) =>
    method.type === "CASH" && method.offlinePolicy === "cash" && !method.requiresReference,
  );
  if (!cashMethod) return { ok: false, reason: "ELIGIBLE_CASH_PAYMENT_METHOD_REQUIRED" };
  const discount = input.discountId === null
    ? null : discounts.find((candidate) => candidate.id === input.discountId) ?? null;
  const tax = input.taxRateId === null
    ? null : taxRates.find((candidate) => candidate.id === input.taxRateId) ?? null;
  if (input.discountId !== null && !discount) {
    return { ok: false, reason: "CACHED_DISCOUNT_REQUIRED" };
  }
  if (input.taxRateId !== null && !tax) {
    return { ok: false, reason: "CACHED_TAX_RATE_REQUIRED" };
  }
  const verifiedTotals = calculateLocalCartTotals(input.cart, discount, tax);
  if (verifiedTotals.subtotalMinor !== input.totals.subtotalMinor
    || verifiedTotals.discountMinor !== input.totals.discountMinor
    || verifiedTotals.taxMinor !== input.totals.taxMinor
    || verifiedTotals.totalMinor !== input.totals.totalMinor) {
    return { ok: false, reason: "CACHED_TOTALS_MISMATCH" };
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
  const eventId = Crypto.randomUUID();
  const idempotencyKey = Crypto.randomUUID();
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
    discount: discount ? { id: discount.id, name: discount.name } : null,
    tax: tax ? {
      id: tax.id, name: tax.name, rateBps: tax.rateBps, isInclusive: tax.isInclusive,
    } : null,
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
    });
    return event ? { ok: true, event } : { ok: false, reason: "DURABLE_ENQUEUE_FAILED" };
  } catch {
    return { ok: false, reason: "DURABLE_ENQUEUE_FAILED" };
  }
}
