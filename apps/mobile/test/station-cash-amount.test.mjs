import assert from "node:assert/strict";
import test from "node:test";
import { stationCashAmountMinor } from "../src/features/station/station-cash-amount.ts";

test("cash entry preserves exact cents", () => {
  assert.equal(stationCashAmountMinor("123.45"), 12_345);
  assert.equal(stationCashAmountMinor("0.01"), 1);
  assert.equal(stationCashAmountMinor("5.5"), 550);
});
test("cash entry rejects fractional cents and invalid values", () => {
  for (const value of ["1.001", "-1", "1e3", "1,000", "", "10000000000.00"])
    assert.equal(stationCashAmountMinor(value), null);
});
