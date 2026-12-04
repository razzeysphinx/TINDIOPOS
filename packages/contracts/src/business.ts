export const businessTypes = [
  "retail",
  "grocery",
  "convenience_store",
  "restaurant_cafe",
  "bar",
  "wholesale",
  "service",
  "other",
] as const;

export type BusinessType = (typeof businessTypes)[number];

export function isBusinessType(value: string): value is BusinessType {
  return businessTypes.includes(value as BusinessType);
}

export const businessTypeLabels: Record<BusinessType, string> = {
  retail: "Retail",
  grocery: "Grocery",
  convenience_store: "Convenience store",
  restaurant_cafe: "Restaurant / cafe",
  bar: "Bar",
  wholesale: "Wholesale",
  service: "Service",
  other: "Other",
};
