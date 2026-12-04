import { notFound } from "next/navigation";

import { PageHeader } from "@/components/back-office/page-header";
import { StationSessionsManager } from "@/features/devices/station-sessions-manager";
import { stationSessionsResponseSchema } from "@/features/devices/station-sessions-schema";
import { requireBackOfficePermission } from "@/lib/auth/dal";
import { loadAuthorizedBackOfficeStores } from "@/lib/server/back-office-store-scope";
import { createBusinessContextClient } from "@/lib/database/context-client";

export const metadata = { title: "Station Sessions" };

export default async function StationSessionsPage({
  searchParams,
}: { searchParams: Promise<{ store?: string }> }) {
  if (process.env.TINDIO_TSO_4_UI_ENABLED !== "true") notFound();
  const context = await requireBackOfficePermission("devices.manage");
  const stores = await loadAuthorizedBackOfficeStores(context);
  const selectedStoreId = (await searchParams).store ?? null;
  if (selectedStoreId && !stores.some((store) => store.id === selectedStoreId)) notFound();
  const supabase = await createBusinessContextClient(context);
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const { data, error } = await database.rpc("list_pos_station_sessions_back_office_v1", {
    target_organization_id: context.organization.id,
    target_store_id: selectedStoreId,
    target_limit: 50,
  });
  if (error) throw new Error("Unable to load station sessions.");
  const parsed = stationSessionsResponseSchema.safeParse(data);
  if (!parsed.success || parsed.data.organizationId !== context.organization.id
    || parsed.data.storeId !== selectedStoreId
    || parsed.data.sessions.some((session) => session.organizationId !== context.organization.id
      || (selectedStoreId !== null && session.storeId !== selectedStoreId))) {
    throw new Error("Invalid station session response.");
  }
  return <div className="space-y-8">
    <PageHeader eyebrow="Device fleet" title="Station Sessions"
      description="Review recent operator sessions and revoke access to a station immediately." />
    <StationSessionsManager key={selectedStoreId ?? "all"}
      sessions={parsed.data.sessions} stores={stores} selectedStoreId={selectedStoreId} />
  </div>;
}
