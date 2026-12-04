import assert from "node:assert/strict";
import test from "node:test";
import { checkoutItemSchema } from "@tindio/contracts/checkout";
import { openTicketCartLineSchema } from "@tindio/contracts/open-ticket-save";
import { splitTicketReallocationLinesSchema } from "@tindio/contracts/open-ticket-split";
import { ticketReallocationLinesSchema } from "@tindio/contracts/open-ticket-move-lines";
import { stationQuantitySchema } from "@tindio/contracts/station-cash-catalog";
import { normalizeQuantity } from "../apps/mobile/src/features/cashier/cashier-validation.ts";

const quantities = [
  ["checkout", checkoutItemSchema.shape.quantity],
  ["saved tickets", openTicketCartLineSchema.shape.quantity],
  ["split tickets", splitTicketReallocationLinesSchema.element.shape.quantity],
  ["moved tickets", ticketReallocationLinesSchema.element.shape.quantity],
  ["station checkout", stationQuantitySchema],
];

test("checkout and ticket boundaries accept valid three-decimal quantities consistently", () => {
  for (const value of [0.001, 1.001, 1.003, 1.005, 8.007, 9.999, 10_000]) {
    for (const [name, schema] of quantities) assert.equal(schema.safeParse(value).success, true, `${name} rejected ${value}`);
  }
});

test("quantity boundaries still reject invalid precision and unsupported amounts", () => {
  for (const value of [0, -1, 0.0001, 1.0001, 10_000.001, NaN, Infinity]) {
    for (const [name, schema] of quantities) assert.equal(schema.safeParse(value).success, false, `${name} accepted ${value}`);
  }
});

test("Mobile quantity entry preserves rounding and never returns zero for a positive fractional entry", () => {
  assert.equal(normalizeQuantity("1.001", true), 1.001);
  assert.equal(normalizeQuantity(1.003, true), 1.003);
  assert.equal(normalizeQuantity("1.2346", true), 1.235);
  assert.equal(normalizeQuantity("0.0004", true), null);
  assert.equal(normalizeQuantity("1.001", false), null);
  assert.equal(normalizeQuantity("2", false), 2);
});
