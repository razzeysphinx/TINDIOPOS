import { z } from "zod";

export const sharedModeControlResponseSchema = z.object({
  ok: z.literal(true),
  organizationId: z.uuid(),
  allowed: z.boolean(),
  version: z.number().int().nonnegative(),
});
export type SharedModeControlValue = z.infer<typeof sharedModeControlResponseSchema>;
