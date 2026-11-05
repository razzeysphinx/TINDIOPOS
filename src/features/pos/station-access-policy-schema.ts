import { z } from "zod";

export const stationAccessPolicySchema = z.object({
  organizationId: z.uuid(),
  storeId: z.uuid().nullable(),
  mode: z.string(),
  pinMinLength: z.number().int(),
  autoLockSeconds: z.number().int(),
  lockOnBackground: z.boolean(),
  lockAfterCheckout: z.boolean(),
  version: z.coerce.number().int().positive(),
});
export type StationAccessPolicy = z.infer<typeof stationAccessPolicySchema>;

export const stationAccessConfigurationSchema = z.object({
  ok: z.literal(true),
  organizationPolicy: stationAccessPolicySchema.nullable(),
  storeOverride: stationAccessPolicySchema.nullable(),
  effectivePolicy: stationAccessPolicySchema.nullable(),
});

export const saveStationAccessPolicyInputSchema = z.strictObject({
  storeId: z.uuid().nullable(),
  pinMinLength: z.number().int().min(6).max(12),
  autoLockSeconds: z.number().int().min(60).max(900),
  lockOnBackground: z.boolean(),
  lockAfterCheckout: z.boolean(),
  expectedVersion: z.number().int().positive().nullable(),
});
export type SaveStationAccessPolicyInput = z.infer<typeof saveStationAccessPolicyInputSchema>;

export const savedStationAccessPolicySchema = z.object({
  ok: z.literal(true), policy: stationAccessPolicySchema,
});
