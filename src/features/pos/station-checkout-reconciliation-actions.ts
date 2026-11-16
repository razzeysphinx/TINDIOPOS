"use server";

import { z } from "zod";

import { requireBackOfficePermission } from "@/lib/auth/dal";
import { createBusinessContextClient } from "@/lib/supabase/context-client";

const inputSchema = z.strictObject({
  originalSessionId: z.uuid(), idempotencyKey: z.uuid(),
  reason: z.string().trim().min(10).max(500),
});
const resultSchema = z.discriminatedUnion("status", [
  z.object({ ok: z.literal(true), status: z.literal("CANCELLED"),
    idempotencyKey: z.uuid(), originalOperatorSessionId: z.uuid() }),
  z.object({ ok: z.literal(true), status: z.literal("COMPLETED"),
    idempotencyKey: z.uuid(), originalOperatorSessionId: z.uuid(),
    saleId: z.uuid() }),
  z.object({ ok: z.literal(true), status: z.literal("UNKNOWN"),
    idempotencyKey: z.uuid(), originalOperatorSessionId: z.uuid() }),
]);

export type StationReconciliationResult =
  | { ok: true; status: "CANCELLED" | "COMPLETED" | "UNKNOWN";
    saleId?: string }
  | { ok: false; message: string };

export async function reconcileStationCheckoutAction(
  input: unknown,
): Promise<StationReconciliationResult> {
  const context = await requireBackOfficePermission("approvals.authorize");
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Enter the full sale key, original session ID, and a reason of at least 10 characters." };
  }
  const database = await createBusinessContextClient(context) as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { code?: string } | null;
    }>;
  };
  const { data, error } = await database.rpc("reconcile_pos_station_cash_checkout_v1", {
    target_organization_id: context.organization.id,
    target_original_session_id: parsed.data.originalSessionId,
    target_idempotency_key: parsed.data.idempotencyKey,
    target_reason: parsed.data.reason,
  });
  if (error) return { ok: false, message: "Reconciliation is unavailable. Keep the station sale blocked and retry later." };
  const result = resultSchema.safeParse(data);
  if (!result.success || result.data.idempotencyKey !== parsed.data.idempotencyKey
    || result.data.originalOperatorSessionId !== parsed.data.originalSessionId) {
    return { ok: false, message: "This sale key or session could not be verified in your assigned location." };
  }
  return { ok: true, status: result.data.status,
    ...(result.data.status === "COMPLETED" ? { saleId: result.data.saleId } : {}) };
}
