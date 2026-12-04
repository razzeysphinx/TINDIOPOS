import { stationOutageEventSchema } from "@tindio/contracts/station-outage";
import type { DurableOutboxEvent } from "../outbox/outbox-types";

export function stationOutageReplayEvent(event: DurableOutboxEvent) {
  const s = event.snapshot, checkout = event.payload.checkout, offline = event.payload.offline;
  if (!offline.outage || offline.operatorManifest || s.version !== 2
    || event.organizationId !== s.organizationId || event.deviceId !== s.deviceId
    || event.storeId !== s.storeId || event.registerId !== s.registerId || event.shiftId !== s.shiftId
    || event.idempotencyKey !== checkout.idempotencyKey || checkout.storeId !== s.storeId || checkout.registerId !== s.registerId
    || offline.deviceId !== s.deviceId || offline.shiftId !== s.shiftId || offline.createdAt !== s.capturedAt
    || offline.localReceiptReference !== event.localReference || s.localReceiptReference !== event.localReference
    || checkout.customerId !== null || checkout.discountId !== null || checkout.taxRateId !== null
    || checkout.openTicketId !== null || checkout.diningOptionId !== null || checkout.loyaltyRedemptionPoints !== 0
    || checkout.offlineExpectedTotalMinor !== s.totalMinor || s.taxMinor !== 0 || s.discountMinor !== 0
    || s.subtotalMinor !== s.totalMinor || s.changeMinor !== s.tenderedMinor - s.totalMinor
    || s.payment.methodType !== "CASH" || checkout.payments.length !== 1
    || checkout.payments[0].paymentMethodId !== s.payment.methodId
    || checkout.payments[0].tenderedAmount !== (s.tenderedMinor / 100).toFixed(2)
    || checkout.payments[0].referenceNumber || checkout.payments[0].note
    || checkout.items.some(item => item.unitPriceMinor !== null || (item.modifierOptionIds?.length ?? 0) > 0 || !!item.itemNote)) return null;
  const parsed = stationOutageEventSchema.safeParse({ ...offline.outage, eventId: event.eventId,
    deviceSequence: event.deviceSequence, localReceiptReference: event.localReference,
    createdAt: offline.createdAt, employeeId: s.employeeId, shiftId: s.shiftId,
    expectedTotalMinor: s.totalMinor, currencyCode: s.currencyCode,
    checkout: { idempotencyKey: event.idempotencyKey,
      items: checkout.items.map(item => ({ productId: item.productId, variantId: item.variantId, quantity: item.quantity })),
      cash: { paymentMethodId: s.payment.methodId, tenderedMinor: s.tenderedMinor } },
  });
  return parsed.success ? parsed.data : null;
}
