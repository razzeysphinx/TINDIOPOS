"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireBackOfficePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { sharedPermissionCodeSchema, sharedProfileResponseSchema } from "./shared-profile-schema";

const inputSchema = z.object({
  permissionCodes: z.array(sharedPermissionCodeSchema).min(1).max(7),
  expectedVersion: z.number().int().positive().nullable(),
});

export async function saveSharedProfileAction(input: unknown): Promise<{
  ok: boolean; message: string;
}> {
  if (process.env.TINDIO_TSO_4_UI_ENABLED !== "true") {
    return { ok: false, message: "Station access settings are not enabled here." };
  }
  const context = await requireBackOfficePermission(["organization.manage", "stores.manage"]);
  if (!context.permissions.includes("organization.manage")
    || !context.permissions.includes("stores.manage")) {
    return { ok: false, message: "Organization-wide management access is required." };
  }
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success || !parsed.data.permissionCodes.includes("pos.access")
    || new Set(parsed.data.permissionCodes).size !== parsed.data.permissionCodes.length) {
    return { ok: false, message: "Choose a valid limited shared permission set." };
  }
  const supabase = await createClient();
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const { data, error } = await database.rpc("save_pos_shared_profile_v1", {
    target_organization_id: context.organization.id,
    target_permission_codes: parsed.data.permissionCodes,
    target_expected_version: parsed.data.expectedVersion,
  });
  if (error) return { ok: false, message: "Could not save shared permissions." };
  const result = sharedProfileResponseSchema.safeParse(data);
  if (!result.success || result.data.organizationId !== context.organization.id
    || result.data.profile === null) {
    return { ok: false, message: "Shared permissions changed. Reload and try again." };
  }
  revalidatePath("/back-office/station-access");
  return { ok: true, message: "Shared permissions saved. Existing shared grants must be unlocked again." };
}
