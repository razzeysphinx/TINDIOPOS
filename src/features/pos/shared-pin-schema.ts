import { z } from "zod";

export const sharedPinStatusSchema = z.object({
  ok: z.literal(true),
  organizationId: z.uuid(),
  storeId: z.uuid(),
  isSet: z.boolean(),
  credentialVersion: z.number().int().nonnegative(),
  rotatedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
});
export type SharedPinStatus = z.infer<typeof sharedPinStatusSchema>;

export const sharedPinRotateResponseSchema = sharedPinStatusSchema.pick({
  ok: true, organizationId: true, storeId: true,
  isSet: true, credentialVersion: true, rotatedAt: true,
});
export const sharedPinRevokeResponseSchema = sharedPinStatusSchema.pick({
  ok: true, organizationId: true, storeId: true,
  isSet: true, credentialVersion: true,
}).extend({ alreadyRevoked: z.boolean() });
