import { z } from "zod";

const version = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const minorAmount = z.number().int().min(1).max(9_999_999_999_999);
const allowance = {
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
  ttlSeconds: z.number().int().min(1).max(900),
  maxSales: z.number().int().min(1).max(10_000),
  maxSaleMinor: minorAmount,
  maxTotalMinor: minorAmount,
};
const binding = {
  storeId: z.uuid().nullable(),
  policyId: z.uuid(),
  policyVersion: version,
  expectedConfigVersion: version.nullable(),
};

export const stationOutageSettingsSaveInputSchema = z.discriminatedUnion("operation", [
  z.strictObject({ ...binding, operation: z.literal("configure"), enabled: z.boolean(), ...allowance })
    .refine(value => value.maxSaleMinor <= value.maxTotalMinor, "Per-sale limit must not exceed the total limit."),
  z.strictObject({ ...binding, operation: z.literal("disable"), expectedConfigVersion: version }),
]);

export const stationOutageSettingsConfigurationSchema = z.strictObject({
  policyId: z.uuid(), policyVersion: version, configVersion: version,
  enabled: z.boolean(), ...allowance,
}).refine(value => value.maxSaleMinor <= value.maxTotalMinor);

export const stationOutageSettingsResponseSchema = z.strictObject({
  ok: z.literal(true), organizationId: z.uuid(), storeId: z.uuid().nullable(),
  currencyCode: allowance.currencyCode,
  policy: z.strictObject({ id: z.uuid(), version, eligible: z.boolean() }).nullable(),
  configuration: stationOutageSettingsConfigurationSchema.nullable(),
}).refine(value => !value.configuration || value.configuration.policyId === value.policy?.id);

export type StationOutageSettings = z.infer<typeof stationOutageSettingsResponseSchema>;

// Money throughout the current POS is stored in hundredths; never round user input.
export function parseStationOutageAmount(value: string): number | null {
  if (!/^\d{1,11}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return minorAmount.safeParse(minor).success ? minor : null;
}

export function formatStationOutageAmount(minor: number): string {
  if (!minorAmount.safeParse(minor).success) throw new Error("Invalid outage amount.");
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}
