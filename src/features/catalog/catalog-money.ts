export { moneyInputToMinor } from "@tindio/contracts/money";

const MINOR_UNIT_SCALE = 100;

export function formatMinorMoney(value: number, currencyCode: string) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value / MINOR_UNIT_SCALE);
}

