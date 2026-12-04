import { z } from "zod";
import { posAccessModeSchema } from "@tindio/contracts/station-operator";

export const stationAccessPolicySchema = z.object({
  organizationId: z.uuid(),
  storeId: z.uuid().nullable(),
  mode: posAccessModeSchema,
  pinRequired: z.boolean().default(true),
  pinMinLength: z.number().int(),
  autoLockSeconds: z.number().int(),
  lockOnBackground: z.boolean(),
  lockAfterCheckout: z.boolean(),
  allowSharedDrawerSales: z.boolean(),
  sharedPermissionProfileId: z.uuid().nullable(),
  version: z.coerce.number().int().positive(),
}).refine(policy=>policy.pinRequired||policy.mode==="INDIVIDUAL_OPERATOR_PIN","Owner and shared access require PIN.");
export type StationAccessPolicy = z.infer<typeof stationAccessPolicySchema>;

export const stationAccessConfigurationSchema = z.object({
  ok: z.literal(true),
  organizationPolicy: stationAccessPolicySchema.nullable(),
  storeOverride: stationAccessPolicySchema.nullable(),
  effectivePolicy: stationAccessPolicySchema.nullable(),
});

export const saveStationAccessPolicyInputSchema = z.strictObject({
  storeId: z.uuid().nullable(),
  pinRequired: z.boolean().optional(),
  pinMinLength: z.number().int().min(4).max(12),
  autoLockSeconds: z.number().int().min(60).max(900),
  lockOnBackground: z.boolean(),
  lockAfterCheckout: z.boolean(),
  expectedVersion: z.number().int().positive().nullable(),
});
export type SaveStationAccessPolicyInput = z.infer<typeof saveStationAccessPolicyInputSchema>;
export const saveOwnerStationAccessPolicyInputSchema = saveStationAccessPolicyInputSchema.extend({
  ownerQuickAccessEnabled: z.boolean(),
}).refine(input=>input.pinRequired!==false,{message:"Save individual access before disabling PIN.",path:["pinRequired"]}).refine(input => !input.ownerQuickAccessEnabled || input.pinMinLength >= 6, { message: "Owner quick access requires at least six digits.", path: ["pinMinLength"] });

export const saveSharedStationAccessPolicyInputSchema = saveStationAccessPolicyInputSchema.extend({
  allowSharedDrawerSales: z.boolean(),
});

export const savedStationAccessPolicySchema = z.object({
  ok: z.literal(true), policy: stationAccessPolicySchema,
});
