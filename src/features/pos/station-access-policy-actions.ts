"use server";

import { revalidatePath } from "next/cache";

import { requireBackOfficePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import {
  saveStationAccessPolicyInputSchema,
  savedStationAccessPolicySchema,
  type StationAccessPolicy,
} from "./station-access-policy-schema";

export type SaveStationAccessPolicyResult =
  | { ok: true; message: string; policy: StationAccessPolicy }
  | { ok: false; message: string };

export async function saveStationAccessPolicyAction(
  input: unknown,
): Promise<SaveStationAccessPolicyResult> {
  if (process.env.TINDIO_TSO_4_UI_ENABLED !== "true") {
    return { ok: false, message: "Station access settings are not enabled here." };
  }
  const context = await requireBackOfficePermission("settings.manage");
  const parsed = saveStationAccessPolicyInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the PIN and lock settings." };
  const value = parsed.data;
  const supabase = await createClient();
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const { data, error } = await database.rpc("save_pos_individual_access_policy_v1", {
    target_organization_id: context.organization.id,
    target_store_id: value.storeId,
    target_pin_min_length: value.pinMinLength,
    target_auto_lock_seconds: value.autoLockSeconds,
    target_lock_on_background: value.lockOnBackground,
    target_lock_after_checkout: value.lockAfterCheckout,
    target_expected_version: value.expectedVersion,
  });
  if (error) return { ok: false, message: "Could not save station access settings." };
  const saved = savedStationAccessPolicySchema.safeParse(data);
  if (!saved.success || saved.data.policy.organizationId !== context.organization.id
    || saved.data.policy.storeId !== value.storeId) {
    if (data && typeof data === "object" && "reason" in data) {
      if (data.reason === "POLICY_VERSION_CONFLICT") {
        return { ok: false, message: "These settings changed elsewhere. Refresh the page and review them before saving." };
      }
      if (data.reason === "POLICY_CEILING") {
        return { ok: false, message: "These settings conflict with the organization or location safety limits." };
      }
    }
    return { ok: false, message: "Could not save station access settings." };
  }
  revalidatePath("/back-office/station-access");
  return { ok: true, message: "Station access settings saved.", policy: saved.data.policy };
}
