import assert from "node:assert/strict";
import { localCartLineTotalMinor } from "../apps/mobile/src/features/local-first/local-cart.ts";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(path, "utf8");

test("Phase 13 native cashier parity implementation contract", () => {
  const pos = read("apps/mobile/app/(app)/pos.tsx");
  const receipt = read("apps/mobile/app/(app)/receipt/[receiptId].tsx");
  const tickets = read("apps/mobile/app/(app)/tickets.tsx");
  const shift = read("apps/mobile/app/(app)/shift.tsx");
  const transfers = read("apps/mobile/app/(app)/transfers.tsx");
  const timeClock = read("apps/mobile/app/(app)/time-clock.tsx");
  const api = read("apps/mobile/src/lib/tindio-api.ts");
  const cart = read("apps/mobile/src/features/local-first/local-cart.ts");
  const outbox = read("apps/mobile/src/features/outbox/outbox-types.ts");

  for (const file of [
    "apps/mobile/src/features/cashier/cashier-validation.ts",
    "apps/mobile/src/features/cashier/cashier-editors.tsx",
    "apps/mobile/src/features/cashier/cashier-cart-line.tsx",
    "apps/mobile/app/(app)/customers.tsx",
    "apps/mobile/app/(app)/receipts.tsx",
    "apps/mobile/app/(app)/receipt/[receiptId].tsx",
    "apps/mobile/app/(app)/tickets.tsx",
    "apps/mobile/app/(app)/transfers.tsx",
    "apps/mobile/app/(app)/time-clock.tsx",
  ]) {
    assert.ok(fs.existsSync(file), `${file} must exist`);
  }

  for (const marker of [
    "checkoutPosV2",
    "savePosV2Ticket",
    "searchPosV2Customers",
    "createPosV2Customer",
    "getLocalFirstModifiers",
    "VariablePriceEditor",
    "ModifierPicker",
    "manualPriceMinor",
    "modifierOptionIds",
    "itemNote",
    "customerId: selectedCustomer?.id",
    "openTicketId: activeTicketId",
    "idempotencyKey: discountId?Crypto.randomUUID():checkoutKey",
  ]) {
    assert.ok(pos.includes(marker), `POS must include ${marker}`);
  }

  const prepare = pos.indexOf("intent = await prepareOnlineCheckoutIntent({");
  const submit = pos.indexOf("await checkoutPosV2(");
  assert.ok(prepare >= 0 && submit > prepare, "persist each selected checkout key before dispatch");
  assert.match(pos.slice(submit, submit + 150), /intent\.payload/);
  const recovery = read("apps/mobile/src/features/session/financial-action-recovery.tsx");
  assert.match(recovery, /const key=original\.draft\.values\.idempotencyKey/);
  assert.match(recovery, /refundPosV2Receipt\(org,d\.receiptId,\{\.\.\.d\.values/);

  assert.doesNotMatch(
    pos,
    /idempotencyKey:\s*Crypto\.randomUUID\(\)/,
    "checkout request must not generate a fresh key inside the request",
  );

  assert.ok(
    receipt.includes("saleItemId")
    && receipt.includes("paymentMethodId")
    && receipt.includes("returnToStock")
    && receipt.includes("await startFinancialAction(")
    && receipt.includes("items:selectedRefundItems.map"),
    "receipt refund must submit explicit line selections with stable identity",
  );

  assert.doesNotMatch(
    receipt,
    /JSON\.stringify\(detail\)/,
    "receipt detail must be rendered as cashier UI, not raw JSON",
  );

  assert.doesNotMatch(
    receipt,
    /items:\s*\[\s*\]/,
    "refund must not submit an empty item list",
  );

  for (const marker of [
    "sourceTicketId",
    "destinationTicketId",
    "ticketLineId",
    "splitPosV2Ticket",
    "mergePosV2Ticket",
    "movePosV2TicketLines",
  ]) {
    assert.ok(tickets.includes(marker), `ticket workflow must include ${marker}`);
  }

  for (const permission of [
    "shifts.open",
    "shifts.close",
    "cash.pay_in",
    "cash.pay_out",
  ]) {
    assert.ok(shift.includes(permission), `shift UI must gate ${permission}`);
  }

  assert.ok(
    shift.includes("movementType")
    && shift.includes("idempotencyKey"),
    "cash movement must match the canonical schema",
  );

  assert.ok(
    transfers.includes("receivedQuantity")
    && transfers.includes("shortQuantity")
    && transfers.includes("discrepancyNote")
    && transfers.includes("operationId"),
    "transfer receiving must submit canonical line receipt data",
  );

  assert.ok(
    timeClock.includes("fetchPosV2AttendanceEmployees")
    && timeClock.includes("requestId")
    && timeClock.includes("6-12 digit PIN"),
    "time clock must use employee discovery and canonical request identity",
  );

  assert.match(cart, /posLineTotalMinor\(baseMinor\+modifierMinor,line\.quantity\)/);
  const line = {priceMinor:200,manualPriceMinor:null,modifiers:[{priceMinor:75}],quantity:2};
  assert.equal(localCartLineTotalMinor(line),550, "multiply the full configured unit price");
  assert.equal(localCartLineTotalMinor({...line,manualPriceMinor:250,modifiers:[{priceMinor:25}],quantity:1.5}),413, "manual prices and fractional quantities retain canonical half-up rounding");

  for (const marker of [
    "createPosV2Customer",
    "fetchPosV2ReceiptDetail",
    "refundPosV2Receipt",
    "recordPosV2CashMovement",
    "splitPosV2Ticket",
    "receivePosV2Transfer",
    "clockInPosV2Employee",
  ]) {
    assert.ok(api.includes(marker), `mobile POS V2 helper must expose ${marker}`);
  }

  assert.equal(
    /export type OutboxOperationType\s*=\s*"SALE_COMPLETED"/.test(outbox),
    true,
    "Phase 13 must not expand the durable outbox operation set",
  );
});
