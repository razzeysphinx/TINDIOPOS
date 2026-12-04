"use server";

import { revalidatePath } from "next/cache";

import { requireBackOfficePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/database/server";
import {
  saveStationAccessPolicyInputSchema,
  saveOwnerStationAccessPolicyInputSchema,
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
  const ownerRequest = typeof input === "object" && input !== null && "ownerQuickAccessEnabled" in input;
  if (ownerRequest && process.env.TINDIO_OWNER_ACCESS_ENABLED !== "true") {
    return { ok: false, message: "Owner access settings are not enabled here." };
  }
  const parsed = ownerRequest ? saveOwnerStationAccessPolicyInputSchema.safeParse(input)
    : saveStationAccessPolicyInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the PIN and lock settings." };
  const value = parsed.data;
  const supabase = await createClient();
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const ownerEnabled = "ownerQuickAccessEnabled" in value ? value.ownerQuickAccessEnabled : undefined;
  const { data, error } = await database.rpc(ownerRequest ? "save_pos_owner_access_policy_v1" : value.pinRequired!==undefined?"save_pos_individual_access_policy_v2":"save_pos_individual_access_policy_v1", {
    target_organization_id: context.organization.id,
    target_store_id: value.storeId,
    target_pin_min_length: value.pinMinLength,
    target_auto_lock_seconds: value.autoLockSeconds,
    target_lock_on_background: value.lockOnBackground,
    target_lock_after_checkout: value.lockAfterCheckout,
    target_expected_version: value.expectedVersion,
    ...(!ownerRequest&&value.pinRequired!==undefined?{target_pin_required:value.pinRequired}:{}),
    ...(ownerRequest ? { target_owner_quick_access_enabled: ownerEnabled } : {}),
  });
  if (error) return { ok: false, message: "Could not save station access settings." };
  const saved = savedStationAccessPolicySchema.safeParse(data);
  if (!saved.success || saved.data.policy.organizationId !== context.organization.id
    || saved.data.policy.storeId !== value.storeId
    || (!ownerRequest&&value.pinRequired!==undefined&&saved.data.policy.pinRequired!==value.pinRequired)
    || (value.pinRequired===false&&saved.data.policy.mode!=="INDIVIDUAL_OPERATOR_PIN")
    || (ownerRequest && saved.data.policy.mode !== (ownerEnabled ? "OWNER_QUICK_ACCESS" : "INDIVIDUAL_OPERATOR_PIN"))) {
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
