import { NextResponse } from "next/server";

import {
  createNeonWebProofAuth,
  isNeonWebCutoverEnabled,
} from "@/lib/auth/neon-web-proof";

export async function GET() {
  if (!isNeonWebCutoverEnabled()) {
    return NextResponse.json(
      { ok: false, reason: "NEON_AUTH_NOT_ACTIVE" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const auth = createNeonWebProofAuth();
  const result = await auth.token();
  const token = result?.data?.token;
  if (typeof token !== "string") {
    return NextResponse.json(
      { ok: false, reason: "AUTH_REQUIRED" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { ok: true, accessToken: token },
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        Vary: "Cookie",
      },
    },
  );
}
