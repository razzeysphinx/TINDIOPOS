"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireBackOfficePermission } from "@/lib/auth/dal";
import { createBusinessContextClient } from "@/lib/supabase/context-client";
import { revokeStationSessionResponseSchema } from "./station-sessions-schema";

export async function revokeStationSessionAction(
  sessionId: unknown,
): Promise<{ ok: boolean; message: string }> {
  if (process.env.TINDIO_TSO_4_UI_ENABLED !== "true") {
    return { ok: false, message: "Station sessions are not enabled here." };
  }
  const context = await requireBackOfficePermission("devices.manage");
  const parsed = z.uuid().safeParse(sessionId);
  if (!parsed.success) return { ok: false, message: "Choose a valid session." };
  const supabase = await createBusinessContextClient(context);
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const { data, error } = await database.rpc("revoke_pos_station_session_back_office_v1", {
    target_organization_id: context.organization.id,
    target_session_id: parsed.data,
  });
  if (error) return { ok: false, message: "Could not revoke this session." };
  const result = revokeStationSessionResponseSchema.safeParse(data);
  if (!result.success || result.data.sessionId !== parsed.data) {
    return { ok: false, message: "The session was unavailable or outside your store access." };
  }
  revalidatePath("/back-office/station-sessions");
  return { ok: true, message: result.data.alreadyRevoked
    ? "This session was already revoked." : "Station session revoked." };
}
