import { z } from "zod";
export const OWNER_ACCESS_RPC = "owner_access_v1";
export const ownerAccessInputSchema = z.discriminatedUnion("ownerAction", [
  z.strictObject({ ownerAction: z.literal("read") }),
  z.strictObject({ ownerAction: z.literal("pending") }),
  z.strictObject({ ownerAction: z.literal("save"), enabled: z.boolean(), expectedVersion: z.number().int().min(0) }),
  z.strictObject({ ownerAction: z.literal("challenge"), approvalRequestId: z.uuid() }),
  z.strictObject({ ownerAction: z.literal("approve"), approvalRequestId: z.uuid(), challengeId: z.uuid(),
    digest: z.string().regex(/^[a-f0-9]{64}$/), pin: z.string().regex(/^\d{6,12}$/) }),
]);
export type OwnerAccessInput = z.infer<typeof ownerAccessInputSchema>;
export const ownerAccessResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(false), reason: z.string() }),
  z.object({ ok: z.literal(true), enabled: z.boolean(), version: z.number().int().min(0),
    requests: z.array(z.object({ id: z.uuid(), operation: z.enum(["sales.refund","cash.pay_out","inventory.adjust","discounts.apply"]), reason: z.string() })).optional(),
    challenge: z.object({ id: z.uuid(), requestId: z.uuid(), digest: z.string().regex(/^[a-f0-9]{64}$/),
      operation: z.enum(["sales.refund", "cash.pay_out", "inventory.adjust", "discounts.apply"]), reason: z.string(),
      amountMinor: z.number().int().safe().nullable(), currencyCode: z.string().regex(/^[A-Z]{3}$/),
      expiresAt: z.string().datetime({ offset: true }) }).optional() }),
]);
export type OwnerAccessResult = z.infer<typeof ownerAccessResultSchema>;
export const OWNER_ACCESS_FAILURE = "Owner verification is unavailable, denied or temporarily locked. Keep this operation pending.";
export const ownerOperationLabels = { "discounts.apply":"sale discount", "sales.refund": "refund", "cash.pay_out": "cash pay-out", "inventory.adjust": "inventory adjustment" } as const;
