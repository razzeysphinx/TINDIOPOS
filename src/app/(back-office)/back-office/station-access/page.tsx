import { notFound } from "next/navigation";
import { stationOutageSettingsResponseSchema, type StationOutageSettings } from "@tindio/contracts/station-outage-settings";

import { PageHeader } from "@/components/back-office/page-header";
import { StationAccessPolicyManager } from "@/features/pos/station-access-policy-manager";
import { StationOutageSettingsControl } from "@/features/pos/station-outage-settings-control";
import { stationAccessConfigurationSchema } from "@/features/pos/station-access-policy-schema";
import { SharedModeControl } from "@/features/pos/shared-mode-control";
import { sharedModeControlResponseSchema } from "@/features/pos/shared-mode-control-schema";
import { SharedProfileControl } from "@/features/pos/shared-profile-control";
import { sharedProfileResponseSchema } from "@/features/pos/shared-profile-schema";
import { SharedPinControl } from "@/features/pos/shared-pin-control";
import { sharedPinStatusSchema } from "@/features/pos/shared-pin-schema";
import { requireBackOfficePermission } from "@/lib/auth/dal";
import { loadAuthorizedBackOfficeStores } from "@/lib/server/back-office-store-scope";
import { createClient } from "@/lib/database/server";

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
  const sharedControlResult = await database.rpc("get_pos_shared_mode_control_v1", {
    target_organization_id: context.organization.id,
  });
  if (sharedControlResult.error) throw new Error("Unable to load shared access control.");
  const sharedControl = sharedModeControlResponseSchema.safeParse(sharedControlResult.data);
  if (!sharedControl.success
    || sharedControl.data.organizationId !== context.organization.id) {
    throw new Error("Invalid shared access control response.");
  }
  const sharedProfileResult = await database.rpc("get_pos_shared_profile_configuration_v1", {
    target_organization_id: context.organization.id,
  });
  if (sharedProfileResult.error) throw new Error("Unable to load shared permissions.");
  const sharedProfile = sharedProfileResponseSchema.safeParse(sharedProfileResult.data);
  if (!sharedProfile.success
    || sharedProfile.data.organizationId !== context.organization.id) {
    throw new Error("Invalid shared permissions response.");
  }
  const canManageShared = context.permissions.includes("organization.manage")
    && context.permissions.includes("stores.manage");
  let sharedPinStatus = null;
  if (selectedStoreId) {
    const sharedPinResult = await database.rpc("get_pos_shared_pin_status_v1", {
      target_organization_id: context.organization.id,
      target_store_id: selectedStoreId,
    });
    if (sharedPinResult.error) throw new Error("Unable to load shared PIN status.");
    const parsedPin = sharedPinStatusSchema.safeParse(sharedPinResult.data);
    if (!parsedPin.success || parsedPin.data.organizationId !== context.organization.id
      || parsedPin.data.storeId !== selectedStoreId) {
      throw new Error("Invalid shared PIN status response.");
    }
    sharedPinStatus = parsedPin.data;
  }
  let outageSettings: StationOutageSettings | null = null;
  if (process.env.TINDIO_STATION_OUTAGE_SETTINGS_ENABLED === "true") {
    const result = await database.rpc("get_pos_outage_settings_v1", {
      target_organization_id: context.organization.id, target_store_id: selectedStoreId,
    });
    const denied = result.data && typeof result.data === "object" && "reason" in result.data
      && result.data.reason === "ACCESS_FORBIDDEN";
    if (!denied) {
      const settings = stationOutageSettingsResponseSchema.safeParse(result.data);
      if (result.error || !settings.success || settings.data.organizationId !== context.organization.id
        || settings.data.storeId !== selectedStoreId) throw new Error("Unable to load short-outage limits.");
      outageSettings = settings.data;
    }
  }
  return <div className="space-y-8">
    <PageHeader eyebrow="Settings" title="Station Access"
      description="Configure operator PIN rules and organization shared-access policy for trusted POS stations." />
    <SharedModeControl control={sharedControl.data} canManage={canManageShared} />
    <SharedProfileControl key={sharedProfile.data.profile?.version ?? 0}
      profile={sharedProfile.data.profile} canManage={canManageShared} />
    <StationAccessPolicyManager key={`${selectedStoreId ?? "organization"}:${parsed.data.storeOverride?.version ?? parsed.data.organizationPolicy?.version ?? 0}`}
      organizationPolicy={parsed.data.organizationPolicy}
      storeOverride={parsed.data.storeOverride}
      selectedStoreId={selectedStoreId} stores={stores}
      sharedModeAllowed={sharedControl.data.allowed}
      sharedProfileConfigured={sharedProfile.data.profile !== null}
      ownerModeEnabled={process.env.TINDIO_OWNER_ACCESS_ENABLED === "true" && process.env.NEXT_PUBLIC_TINDIO_OWNER_ACCESS_ENABLED === "true"}
      canManageOrganizationDefault={context.permissions.includes("stores.manage")} />
    {outageSettings ? <StationOutageSettingsControl
      key={`${selectedStoreId ?? "organization"}:${outageSettings.policy?.version ?? 0}:${outageSettings.configuration?.configVersion ?? 0}`}
      settings={outageSettings}
      locationName={selectedStoreId ? stores.find(store => store.id === selectedStoreId)?.name ?? "This location" : "Organization default"} /> : null}
    {sharedPinStatus && selectedStoreId ? <SharedPinControl
      key={`${selectedStoreId}:${sharedPinStatus.credentialVersion}:${sharedPinStatus.isSet}`}
      status={sharedPinStatus}
      locationName={stores.find((store) => store.id === selectedStoreId)?.name ?? "this location"}
      sharedPolicyActive={sharedControl.data.allowed
        && parsed.data.effectivePolicy?.mode === "SHARED_LOCATION_PIN"} /> : null}
  </div>;
}
