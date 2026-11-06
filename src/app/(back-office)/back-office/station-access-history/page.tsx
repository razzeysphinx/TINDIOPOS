import { notFound } from "next/navigation";
import { z } from "zod";

import { PageHeader } from "@/components/back-office/page-header";
import { StationAccessHistory } from "@/features/devices/station-access-history";
import { stationAccessHistoryResponseSchema } from "@/features/devices/station-access-history-schema";
import { requireBackOfficePermission } from "@/lib/auth/dal";
import { loadAuthorizedBackOfficeStores } from "@/lib/server/back-office-store-scope";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Station Access History" };

export default async function StationAccessHistoryPage({ searchParams }: {
  searchParams: Promise<{ store?: string; beforeAt?: string; beforeId?: string }>;
}) {
  if (process.env.TINDIO_TSO_4_UI_ENABLED !== "true") notFound();
  const context = await requireBackOfficePermission("audit.view");
  const stores = await loadAuthorizedBackOfficeStores(context);
  const query = await searchParams;
  const selectedStoreId = query.store ?? null;
  if (selectedStoreId && !stores.some((store) => store.id === selectedStoreId)) notFound();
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
  const { data, error } = await database.rpc("list_pos_access_history_back_office_v1", {
    target_organization_id: context.organization.id,
    target_store_id: selectedStoreId,
    target_before_at: beforeAt,
    target_before_id: beforeId,
    target_limit: 50,
  });
  if (error) throw new Error("Unable to load station access history.");
  const parsed = stationAccessHistoryResponseSchema.safeParse(data);
  if (!parsed.success || parsed.data.organizationId !== context.organization.id
    || parsed.data.storeId !== selectedStoreId
    || parsed.data.events.some((event) => event.organizationId !== context.organization.id
      || (selectedStoreId !== null && event.storeId !== selectedStoreId))) {
    throw new Error("Invalid station access history response.");
  }
  return <div className="space-y-8">
    <PageHeader eyebrow="Device fleet" title="Station Access History"
      description="Review policy, credential, unlock, lock, and revocation events." />
    <StationAccessHistory key={`${selectedStoreId ?? "all"}:${beforeId ?? "first"}`}
      events={parsed.data.events} stores={stores} selectedStoreId={selectedStoreId} />
  </div>;
}
