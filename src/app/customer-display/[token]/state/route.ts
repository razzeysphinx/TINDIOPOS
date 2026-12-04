import { z } from "zod";

import { customerDisplayStateSchema } from "@/features/customer-display/customer-display-types";
import { hashCustomerDisplayToken } from "@/features/customer-display/customer-display-token";
import { createPosV2DatabaseClient } from "@/lib/database/client";

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const bootstrapSchema = z.object({ current_state: customerDisplayStateSchema });
const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!tokenSchema.safeParse(token).success) {
    return Response.json({ error: "Display unavailable." }, { status: 404, headers });
  }

  try {
    const database = createPosV2DatabaseClient(null);
    const { data, error } = await database.rpc("get_customer_display_bootstrap", {
      target_access_token_hash: hashCustomerDisplayToken(token),
    });
    if (error?.code === "P0002" || (!error && data === null)) {
      return Response.json({ error: "Display unavailable." }, { status: 404, headers });
    }
    const bootstrap = bootstrapSchema.safeParse(data);
    if (error || !bootstrap.success) {
      return Response.json({ error: "Display unavailable." }, { status: 503, headers });
    }
    return Response.json(bootstrap.data.current_state, { headers });
  } catch {
    return Response.json({ error: "Display unavailable." }, { status: 503, headers });
  }
}
