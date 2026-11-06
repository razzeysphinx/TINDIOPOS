import { z } from "zod";

export const sharedPermissionCodeSchema = z.enum([
  "pos.access", "pos.edit_quantity", "pos.remove_item", "sales.create",
  "payments.accept", "receipts.view", "receipts.reprint",
]);

export const sharedProfileResponseSchema = z.object({
  ok: z.literal(true),
  organizationId: z.uuid(),
  profile: z.object({
    id: z.uuid(),
    permissionCodes: z.array(sharedPermissionCodeSchema),
    version: z.number().int().positive(),
  }).nullable(),
});
export type SharedProfileValue = z.infer<typeof sharedProfileResponseSchema>["profile"];
