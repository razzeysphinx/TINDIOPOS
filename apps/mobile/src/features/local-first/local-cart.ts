import {posLineTotalMinor,calculatePosTotals} from "@tindio/contracts/cart";
import type {
  PosCartLine,
  PosDiscount,
  PosTaxRate,
} from "@tindio/contracts";

export type LocalCartTotals = {
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  taxInclusive?:boolean;
};

export function localCartLineTotalMinor(line: PosCartLine) {
  const baseMinor = line.manualPriceMinor ?? line.priceMinor;
  const modifierMinor = (line.modifiers ?? []).reduce(
    (total, modifier) => total + modifier.priceMinor,
    0,
  );

  return posLineTotalMinor(baseMinor+modifierMinor,line.quantity);
}

export function calculateLocalCartTotals(
  lines: PosCartLine[],
  discount: PosDiscount | null,
  tax: PosTaxRate | null,
): LocalCartTotals {
  const subtotalMinor = lines.reduce(
    (total, line) => total + localCartLineTotalMinor(line),
    0,
  );

  return calculatePosTotals(subtotalMinor,discount,tax);
}
