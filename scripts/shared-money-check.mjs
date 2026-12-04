import assert from "node:assert/strict";
import test from "node:test";
import { moneyInputToMinor } from "../src/features/catalog/catalog-money.ts";
import { toAccountCheckoutRpcArguments } from "@tindio/contracts/checkout";

test("Web money inputs and shared checkout RPC amounts retain the same minor units", () => {
  for (const [input, expected] of [["0", 0], ["1", 100], ["0.01", 1], ["1.1", 110], ["1234.56", 123456], ["9999999999.99", 999999999999], [" 1.20 ", 120]]) {
    assert.equal(moneyInputToMinor(input), expected, input);
    const args = toAccountCheckoutRpcArguments("organization", {
      storeId: "store", registerId: "register", idempotencyKey: "key",
      items: [], payments: [{ paymentMethodId: "method", amount: input, tenderedAmount: input }],
      loyaltyRedemptionPoints: 0,
    });
    assert.equal(args.target_payments[0].amount_minor, expected, input);
    assert.equal(args.target_payments[0].amount_tendered_minor, expected, input);
  }
});
