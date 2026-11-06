"use server";

import { revalidatePath } from "next/cache";

import { requireBackOfficePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import {
  saveSharedStationAccessPolicyInputSchema, savedStationAccessPolicySchema,
  type StationAccessPolicy,
} from "./station-access-policy-schema";

export async function saveSharedStationAccessPolicyAction(input: unknown): Promise<
  | { ok: true; message: string; policy: StationAccessPolicy }
  | { ok: false; message: string }
> {
  if (process.env.TINDIO_TSO_4_UI_ENABLED !== "true") {
    return { ok: false, message: "Station access settings are not enabled here." };
  }
  const context = await requireBackOfficePermission("settings.manage");
  const parsed = saveSharedStationAccessPolicyInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the shared PIN and lock settings." };
  const value = parsed.data;
  const supabase = await createClient();
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const { data, error } = await database.rpc("save_pos_shared_access_policy_v1", {
    target_organization_id: context.organization.id,
    target_store_id: value.storeId,
    target_pin_min_length: value.pinMinLength,
    target_auto_lock_seconds: value.autoLockSeconds,
    target_lock_on_background: value.lockOnBackground,
    target_lock_after_checkout: value.lockAfterCheckout,
    target_allow_shared_drawer_sales: value.allowSharedDrawerSales,
    target_expected_version: value.expectedVersion,
  });
  if (error) return { ok: false, message: "Could not save shared station access." };
  const saved = savedStationAccessPolicySchema.safeParse(data);
  if (!saved.success || saved.data.policy.organizationId !== context.organization.id
    || saved.data.policy.storeId !== value.storeId
    || saved.data.policy.mode !== "SHARED_LOCATION_PIN") {
    const reason = data && typeof data === "object" && "reason" in data ? data.reason : null;
    if (reason === "POLICY_VERSION_CONFLICT") return { ok: false, message: "Settings changed elsewhere. Reload and review them." };
    if (reason === "POLICY_CEILING") return { ok: false, message: "This location cannot weaken the organization policy." };
    if (reason === "SHARED_MODE_DISABLED") return { ok: false, message: "An organization-wide manager must permit shared access first." };
    if (reason === "SHARED_PROFILE_REQUIRED") return { ok: false, message: "Save the limited shared permission profile first." };
    return { ok: false, message: "Could not save shared station access." };
  }
  revalidatePath("/back-office/station-access");
  return { ok: true, message: "Shared access policy saved. Configure a separate PIN at each location before use.", policy: saved.data.policy };
}
