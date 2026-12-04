"use server";

import { z } from "zod";

import { requireBackOfficePermission } from "@/lib/auth/dal";
import { createBusinessContextClient } from "@/lib/database/context-client";

const inputSchema = z.strictObject({
  originalSessionId: z.uuid(), idempotencyKey: z.uuid(),
  reason: z.string().trim().min(10).max(500),
  managerEmployeeNumber: z.string().trim().min(2).max(32)
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),
  managerPin: z.string().regex(/^[0-9]{6,12}$/),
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
  if (process.env.TINDIO_TSO_5_WEB_ENABLED !== "true") {
    return { ok: false, message: "Station reconciliation is not enabled." };
  }
  const context = await requireBackOfficePermission("approvals.authorize");
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Enter the full sale key, original session ID, review reason, manager employee number, and 6–12 digit PIN." };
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
    target_manager_employee_number: parsed.data.managerEmployeeNumber,
    target_manager_pin: parsed.data.managerPin,
  });
  if (error) return { ok: false, message: "Reconciliation is unavailable. Keep the station sale blocked and retry later." };
  const result = resultSchema.safeParse(data);
  if (data && typeof data === "object" && "reason" in data
    && (data.reason === "PIN_INVALID" || data.reason === "PIN_LOCKED")) {
    return { ok: false, message: "Manager verification failed or is temporarily locked." };
  }
  if (!result.success || result.data.idempotencyKey !== parsed.data.idempotencyKey
    || result.data.originalOperatorSessionId !== parsed.data.originalSessionId) {
    return { ok: false, message: "This sale key or session could not be verified in your assigned location." };
  }
  return { ok: true, status: result.data.status,
    ...(result.data.status === "COMPLETED" ? { saleId: result.data.saleId } : {}) };
}
