import { notFound } from "next/navigation";
import { z } from "zod";

import { PageHeader } from "@/components/back-office/page-header";
import { StationAccessHistory } from "@/features/devices/station-access-history";
import { stationAccessHistoryResponseSchema } from "@/features/devices/station-access-history-schema";
import { operatorAttributionKindSchema } from "@/features/audit/operator-attribution";
import { requireBackOfficePermission } from "@/lib/auth/dal";
import { loadAuthorizedBackOfficeStores } from "@/lib/server/back-office-store-scope";
import { createClient } from "@/lib/database/server";

export const metadata = { title: "Station Access History" };

export default async function StationAccessHistoryPage({ searchParams }: {
  searchParams: Promise<{ store?: string; operator?: string; beforeAt?: string; beforeId?: string }>;
}) {
  if (process.env.TINDIO_TSO_4_UI_ENABLED !== "true") notFound();
  const context = await requireBackOfficePermission("audit.view");
  const stores = await loadAuthorizedBackOfficeStores(context);
  const query = await searchParams;
  const selectedStoreId = query.store ?? null;
  if (selectedStoreId && !stores.some((store) => store.id === selectedStoreId)) notFound();
  const selectedOperatorKind = query.operator
    ? operatorAttributionKindSchema.safeParse(query.operator)
    : null;
  if (selectedOperatorKind && !selectedOperatorKind.success) notFound();
  const beforeAt = query.beforeAt ?? null;
  const beforeId = query.beforeId ?? null;
  if ((beforeAt === null) !== (beforeId === null)
    || (beforeAt !== null && (Number.isNaN(Date.parse(beforeAt))
      || !z.uuid().safeParse(beforeId).success))) notFound();
  const supabase = await createClient();
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const { data, error } = await database.rpc("list_pos_access_history_back_office_v2", {
    target_organization_id: context.organization.id,
    target_store_id: selectedStoreId,
    target_operator_kind: selectedOperatorKind?.data ?? null,
    target_before_at: beforeAt,
    target_before_id: beforeId,
    target_limit: 50,
  });
  if (error) throw new Error("Unable to load station access history.");
  const parsed = stationAccessHistoryResponseSchema.safeParse(data);
  if (!parsed.success || parsed.data.organizationId !== context.organization.id
    || parsed.data.storeId !== selectedStoreId
    || parsed.data.operatorKind !== (selectedOperatorKind?.data ?? null)
    || parsed.data.events.some((event) => event.organizationId !== context.organization.id
      || (selectedStoreId !== null && event.storeId !== selectedStoreId))) {
    throw new Error("Invalid station access history response.");
  }
  return <div className="space-y-8">
    <PageHeader eyebrow="Device fleet" title="Station Access History"
      description="Review policy, credential, unlock, lock, and revocation events." />
    <StationAccessHistory key={`${selectedStoreId ?? "all"}:${selectedOperatorKind?.data ?? "all"}:${beforeId ?? "first"}`}
      events={parsed.data.events} stores={stores} selectedStoreId={selectedStoreId}
      selectedOperatorKind={selectedOperatorKind?.data ?? null} />
  </div>;
}
