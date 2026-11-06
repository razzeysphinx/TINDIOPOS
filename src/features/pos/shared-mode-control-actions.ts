"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireBackOfficePermission } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { sharedModeControlResponseSchema } from "./shared-mode-control-schema";

const inputSchema = z.object({
  allowed: z.boolean(),
  expectedVersion: z.number().int().nonnegative(),
});

export async function setSharedModeControlAction(input: unknown): Promise<{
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
  if (!parsed.success) return { ok: false, message: "Check the shared access setting." };
  const supabase = await createClient();
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const { data, error } = await database.rpc("set_pos_shared_mode_control_v1", {
    target_organization_id: context.organization.id,
    target_allowed: parsed.data.allowed,
    target_expected_version: parsed.data.expectedVersion,
  });
  if (error) return { ok: false, message: "Could not update shared access." };
  const result = sharedModeControlResponseSchema.safeParse(data);
  if (!result.success || result.data.organizationId !== context.organization.id
    || result.data.allowed !== parsed.data.allowed) {
    return { ok: false, message: "Shared access changed. Reload and try again." };
  }
  revalidatePath("/back-office/station-access");
  return { ok: true, message: parsed.data.allowed
    ? "Shared mode is permitted. It still requires a limited permission profile, a shared policy, and a PIN at each location."
    : "Shared mode disabled. Shared sessions and PINs were revoked, and shared policies reverted to individual access." };
}
