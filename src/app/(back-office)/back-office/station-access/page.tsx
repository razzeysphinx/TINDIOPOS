import { notFound } from "next/navigation";

import { PageHeader } from "@/components/back-office/page-header";
import { StationAccessPolicyManager } from "@/features/pos/station-access-policy-manager";
import { stationAccessConfigurationSchema } from "@/features/pos/station-access-policy-schema";
import { requireBackOfficePermission } from "@/lib/auth/dal";
import { loadAuthorizedBackOfficeStores } from "@/lib/server/back-office-store-scope";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Station Access Settings" };

export default async function StationAccessPage({
  searchParams,
}: { searchParams: Promise<{ store?: string }> }) {
  if (process.env.TINDIO_TSO_4_UI_ENABLED !== "true") notFound();
  const context = await requireBackOfficePermission("settings.manage");
  const selectedStoreId = (await searchParams).store ?? null;
  const stores = await loadAuthorizedBackOfficeStores(context);
  if (selectedStoreId && !stores.some((store) => store.id === selectedStoreId)) notFound();
  const supabase = await createClient();
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const { data, error } = await database.rpc("get_pos_access_policy_configuration_v1", {
    target_organization_id: context.organization.id,
    target_store_id: selectedStoreId,
  });
  if (error) throw new Error("Unable to load station access settings.");
  const parsed = stationAccessConfigurationSchema.safeParse(data);
  if (!parsed.success || (parsed.data.organizationPolicy !== null
    && parsed.data.organizationPolicy.organizationId !== context.organization.id)
    || (selectedStoreId && parsed.data.storeOverride?.storeId !== selectedStoreId
      && parsed.data.storeOverride !== null)) {
    throw new Error("Invalid station access settings response.");
  }
  return <div className="space-y-8">
    <PageHeader eyebrow="Settings" title="Station Access"
      description="Configure individual operator PIN rules for trusted POS stations." />
    <StationAccessPolicyManager key={selectedStoreId ?? "organization"}
      organizationPolicy={parsed.data.organizationPolicy}
      storeOverride={parsed.data.storeOverride}
      selectedStoreId={selectedStoreId} stores={stores} />
  </div>;
}
