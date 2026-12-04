import "server-only";

import { z } from "zod";

import { approvalOperationSchema } from "@/features/approvals/approval-schema";
import type { SecurityOverview } from "@/features/approvals/approval-types";
import { operatorAttributionKindSchema, operatorAttributionSchema, type OperatorAttributionKind } from
  "@/features/audit/operator-attribution";
import type { BusinessContext } from "@/lib/auth/dal";
import { createClient } from "@/lib/database/server";

export async function loadSecurityOverview(
  context: BusinessContext,
  options: { includeAudit?: boolean; storeId?: string | null; operatorKind?: OperatorAttributionKind | null } = {},
): Promise<SecurityOverview> {
  const supabase = await createClient();
  const organizationId = context.organization.id;

  const database = supabase as unknown as { rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
  let requestsQuery = supabase
    .from("approval_requests")
    .select("id, store_id, operation_code, status, requested_amount_minor, reason, request_payload, requested_by_employee_id, approved_by_employee_id, requested_at, decided_at, expires_at")
    .eq("organization_id", organizationId)
    .order("requested_at", { ascending: false })
    .limit(20);
  if (options.storeId) requestsQuery = requestsQuery.eq("store_id", options.storeId);

  const [rulesResult, requestsResult, auditResult, employeesResult] = await Promise.all([
    supabase
      .from("approval_rules")
      .select("operation_code, decision, amount_threshold_minor, is_enabled")
      .eq("organization_id", organizationId)
      .in("operation_code", approvalOperationSchema.options)
      .order("operation_code"),
    requestsQuery,
    options.includeAudit ? database.rpc("list_security_audit_history_v1", {
      target_organization_id: organizationId,
      target_store_id: options.storeId ?? null,
      target_operator_kind: options.operatorKind ?? null,
      target_limit: 30,
    }) : Promise.resolve({ data: { ok: true, organizationId, storeId: options.storeId ?? null, operatorKind: options.operatorKind ?? null, events: [] }, error: null }),
    supabase.from("employees").select("id, employee_number").eq("organization_id", organizationId),
  ]);

  const error = [rulesResult, requestsResult, auditResult, employeesResult].find(
    (result) => result.error,
  )?.error;
  if (error) throw new Error(`Unable to load security controls: ${error.message}`);

  const auditResponse = z.object({
    ok: z.literal(true), organizationId: z.uuid(), storeId: z.uuid().nullable(),
    operatorKind: operatorAttributionKindSchema.nullable(),
    events: z.array(z.object({
      id: z.uuid(), store_id: z.uuid().nullable(), register_id: z.uuid().nullable(),
      event_type: z.string(), operation_code: z.string().nullable(),
      amount_minor: z.number().nullable(), reason: z.string().nullable(),
      actor_employee_id: z.uuid().nullable(), operator_session_id: z.uuid().nullable(),
      operator: operatorAttributionSchema, created_at: z.string(),
    })).max(100),
  }).safeParse(auditResult.data);
  if (!auditResponse.success || auditResponse.data.organizationId !== organizationId
    || auditResponse.data.storeId !== (options.storeId ?? null)
    || auditResponse.data.operatorKind !== (options.operatorKind ?? null)) {
    throw new Error("Unable to load security controls: invalid audit response");
  }

  return {
    rules: rulesResult.data ?? [],
    requests: requestsResult.data ?? [],
    auditEntries: auditResponse.data.events,
    employees: employeesResult.data ?? [],
  };
}
