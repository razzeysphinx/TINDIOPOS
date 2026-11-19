export function stationCashAmountMinor(value: string): number | null {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fractional = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fractional.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor <= 1_000_000_000_000 ? minor : null;
}
