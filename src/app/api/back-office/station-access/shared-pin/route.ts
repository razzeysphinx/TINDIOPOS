import { NextResponse } from "next/server";
import { z } from "zod";

import { getBusinessContext } from "@/lib/auth/dal";
import { createClient } from "@/lib/database/server";
import { sharedPinRevokeResponseSchema, sharedPinRotateResponseSchema } from "@/features/pos/shared-pin-schema";

export const dynamic = "force-dynamic";

const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rotate"), storeId: z.uuid(),
    pin: z.string().regex(/^[0-9]{4,12}$/), expectedVersion: z.number().int().nonnegative() }),
  z.object({ action: z.literal("revoke"), storeId: z.uuid(),
    expectedVersion: z.number().int().positive() }),
]);

function json(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (process.env.TINDIO_TSO_4_UI_ENABLED !== "true") return json({ error: "Unavailable." }, 404);
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return json({ error: "Invalid request origin." }, 403);
  const context = await getBusinessContext();
  if (!context) return json({ error: "Sign in is required." }, 401);
  if (context.organization.status !== "active" || !context.permissions.includes("settings.manage")) {
    return json({ error: "Station settings access is required." }, 403);
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 512) return json({ error: "Invalid request." }, 413);
  const raw = await request.text();
  if (raw.length > 512) return json({ error: "Invalid request." }, 400);
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return json({ error: "Invalid request." }, 400); }
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return json({ error: "Check the location and PIN." }, 400);
  const supabase = await createClient();
  const database = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{
      data: unknown; error: { message: string } | null;
    }>;
  };
  const value = parsed.data;
  const result = value.action === "rotate"
    ? await database.rpc("rotate_pos_shared_pin_back_office_v1", {
      target_organization_id: context.organization.id,
      target_store_id: value.storeId,
      target_pin: value.pin,
      target_expected_version: value.expectedVersion,
    })
    : await database.rpc("revoke_pos_shared_pin_back_office_v1", {
      target_organization_id: context.organization.id,
      target_store_id: value.storeId,
      target_expected_version: value.expectedVersion,
    });
  if (result.error) return json({ error: "Could not update the location PIN." }, 500);
  const validated = value.action === "rotate"
    ? sharedPinRotateResponseSchema.safeParse(result.data)
    : sharedPinRevokeResponseSchema.safeParse(result.data);
  if (!validated.success || validated.data.organizationId !== context.organization.id
    || validated.data.storeId !== value.storeId) {
    const reason = result.data && typeof result.data === "object" && "reason" in result.data
      ? result.data.reason : null;
    if (reason === "POLICY_VERSION_CONFLICT") return json({ error: "The PIN changed elsewhere. Reload before trying again." }, 409);
    if (reason === "POLICY_CEILING") return json({ error: "Select shared access for this location and meet its PIN minimum first." }, 409);
    return json({ error: "Could not update the location PIN." }, 403);
  }
  return json({ ok: true, message: value.action === "rotate"
    ? "Location PIN saved securely. Existing shared sessions were revoked. The PIN cannot be displayed later."
    : "Location PIN revoked. Shared sessions at this location were revoked." });
}
