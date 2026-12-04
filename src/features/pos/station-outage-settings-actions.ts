"use server";

import { revalidatePath } from "next/cache";
import { stationOutageSettingsResponseSchema, stationOutageSettingsSaveInputSchema } from "@tindio/contracts/station-outage-settings";

import { hasStoreAccess, requireBackOfficePermission } from "@/lib/auth/dal";
import { createBusinessContextClient } from "@/lib/database/context-client";

export async function saveStationOutageSettingsAction(input: unknown): Promise<{ ok: boolean; message: string }> {
  if (process.env.TINDIO_STATION_OUTAGE_SETTINGS_ENABLED !== "true") {
    return { ok: false, message: "Short-outage settings are not enabled here." };
  }
  const context = await requireBackOfficePermission("settings.manage");
  const parsed = stationOutageSettingsSaveInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter whole-number counts and lifetime, and valid cash limits." };
  const value = parsed.data;
  if (value.storeId ? !hasStoreAccess(context, value.storeId) : !context.permissions.includes("stores.manage")) {
    return { ok: false, message: "You cannot change settings for this location." };
  }
  const { storeId, policyId, policyVersion, expectedConfigVersion, ...change } = value;
  const client = await createBusinessContextClient(context);
  const database = client as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
  };
  let result;
  try {
    result = await database.rpc("save_pos_outage_settings_v1", {
      target_organization_id: context.organization.id, target_store_id: storeId,
      target_policy_id: policyId, target_policy_version: policyVersion,
      target_expected_config_version: expectedConfigVersion, target_change: change,
    });
  } catch {
    return { ok: false, message: "Could not save short-outage limits. Refresh before retrying." };
  }
  const saved = stationOutageSettingsResponseSchema.safeParse(result.data);
  if (result.error || !saved.success || saved.data.organizationId !== context.organization.id
    || saved.data.storeId !== storeId || saved.data.policy?.id !== policyId || saved.data.policy.version !== policyVersion
    || saved.data.configuration?.configVersion !== (expectedConfigVersion ?? 0) + 1
    || (value.operation === "disable" ? saved.data.configuration.enabled !== false
      : saved.data.configuration.policyVersion !== policyVersion
        || saved.data.configuration.enabled !== value.enabled
        || saved.data.configuration.currencyCode !== value.currencyCode
        || saved.data.configuration.ttlSeconds !== value.ttlSeconds
        || saved.data.configuration.maxSales !== value.maxSales
        || saved.data.configuration.maxSaleMinor !== value.maxSaleMinor
        || saved.data.configuration.maxTotalMinor !== value.maxTotalMinor)) {
    const reason = result.data && typeof result.data === "object" && "reason" in result.data ? result.data.reason : null;
    if (reason === "POLICY_VERSION_CONFLICT" || reason === "CONFIG_VERSION_CONFLICT" || reason === "CURRENCY_CHANGED") {
      return { ok: false, message: "These settings changed elsewhere. Refresh and review them before saving." };
    }
    if (reason === "ACCESS_FORBIDDEN" || reason === "STORE_SCOPE_INVALID") {
      return { ok: false, message: "Only an active owner authorized for this location can change short-outage limits." };
    }
    if (reason === "POLICY_UNSUPPORTED") {
      return { ok: false, message: "Choose individual employee access before enabling short-outage limits." };
    }
    return { ok: false, message: "Could not save short-outage limits. Refresh before retrying." };
  }
  revalidatePath("/back-office/station-access");
  return { ok: true, message: value.operation === "disable" ? "New short-outage permits disabled. Issued permits keep their original limits."
    : "Short-outage limits saved. Issued permits keep their original limits." };
}
