/** Converts caller-validated nonnegative decimal input to two-decimal minor units. */
export function moneyInputToMinor(value: string): number {
  const [whole, fraction = ""] = value.trim().split(".");
  return Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2));
}
