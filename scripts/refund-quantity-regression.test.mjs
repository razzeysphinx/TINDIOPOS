import assert from 'node:assert/strict';
import test from 'node:test';
import { refundSaleSchema, isRefundQuantity, remainingRefundQuantity } from '@tindio/contracts/refund';

const request = (quantity) => ({
  saleId: '11111111-1111-4111-8111-111111111111',
  paymentMethodId: '22222222-2222-4222-8222-222222222222',
  idempotencyKey: '33333333-3333-4333-8333-333333333333',
  reason: 'Returned item', referenceNumber: '',
  items: [{ saleItemId: '44444444-4444-4444-8444-444444444444', quantity }],
});

test('refund boundary accepts supported three-decimal sold quantities', () => {
  for (const quantity of [0.001, 0.5, 1.001, 1.5, 10_000]) {
    assert.equal(refundSaleSchema.safeParse(request(quantity)).success, true, `Rejected ${quantity}`);
  }
});

test('refund boundary rejects unsupported precision and quantities', () => {
  for (const quantity of [0, -1, 0.0001, 1.0001, 10_000.001, Infinity, NaN]) {
    assert.equal(refundSaleSchema.safeParse(request(quantity)).success, false);
  }
});

test('points-only refunds can omit a monetary payout method', () => {
  assert.equal(refundSaleSchema.safeParse({ ...request(1), paymentMethodId: null }).success, true);
});

test('fractional snapshots require a full remaining return; whole-unit partial returns remain valid', () => {
  assert.equal(isRefundQuantity(0.5, 0.5, 0), true);
  assert.equal(isRefundQuantity(0.25, 0.5, 0), false);
  assert.equal(isRefundQuantity(1, 1.5, 0), false);
  assert.equal(isRefundQuantity(0.5, 1.5, 1), true);
  assert.equal(isRefundQuantity(1, 3, 1), true);
  assert.equal(isRefundQuantity(0.5, 3, 1), false);
  assert.equal(isRefundQuantity(3, 3, 1), false);
  assert.equal(remainingRefundQuantity(1.001, 1), 0.001);
  assert.equal(isRefundQuantity(0.001, 1.001, 1), true);
});
