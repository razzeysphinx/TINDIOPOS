import {
  NextResponse,
  type NextRequest,
} from "next/server";

import { updateSession } from "@/lib/supabase/proxy";
import { resolveWebAuthProvider } from "@/lib/auth/provider";

const maintenancePath = "/maintenance";

function isCutoverFrozen() {
  const mode =
    process.env
      .TINDIO_CUTOVER_MODE
    ?? "normal";

  if (
    mode !== "normal"
    && mode !== "freeze"
  ) {
    throw new Error(
      "TINDIO_CUTOVER_MODE must be either normal or freeze.",
    );
  }

  return mode === "freeze";
}

function hasCutoverBypass(
  request: NextRequest,
) {
  const expected =
    process.env
      .TINDIO_CUTOVER_BYPASS_SECRET;

  return Boolean(
    expected
    && request.headers.get(
      "x-tindio-cutover-bypass",
    ) === expected,
  );
}

function maintenanceApiResponse() {
  return NextResponse.json(
    {
      ok: false,
      code: "CUTOVER_MAINTENANCE",
      message:
        "TINDIO is temporarily unavailable during database maintenance.",
      retryable: true,
    },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": "60",
      },
    },
  );
}

export async function proxy(request: NextRequest) {
  const pathname =
    request.nextUrl.pathname;
  const localNeonProof = resolveWebAuthProvider(
    process.env.TINDIO_AUTH_PROVIDER,
    {
      mode: process.env.TINDIO_AUTH_PROOF_MODE,
      cutoverMode: process.env.TINDIO_AUTH_CUTOVER_MODE,
      nodeEnvironment: process.env.NODE_ENV,
      deploymentEnvironment: process.env.VERCEL_ENV ?? process.env.VERCEL,
      neonAuthBaseUrl: process.env.NEON_AUTH_BASE_URL,
    },
  ) === "neon";

  if (
    isCutoverFrozen()
    && pathname !== maintenancePath
    && !hasCutoverBypass(request)
  ) {
    if (pathname.startsWith("/api/")) {
      return maintenanceApiResponse();
    }

    const url =
      request.nextUrl.clone();

    url.pathname = maintenancePath;
    url.search = "";

    return NextResponse.redirect(url);
  }

  if (pathname === "/pos/station" && process.env.TINDIO_TSO_5_WEB_ENABLED === "true") {
    const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
    const scripts = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`;
    const policy = ["default-src 'self'", scripts,
      "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:",
      "font-src 'self'", "connect-src 'self'", "object-src 'none'",
      "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
    request.headers.set("x-nonce", nonce);
    request.headers.set("Content-Security-Policy", policy);
    const response = localNeonProof
      ? NextResponse.next({ request })
      : await updateSession(request);
    response.headers.set("Content-Security-Policy", policy);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  return localNeonProof ? NextResponse.next({ request }) : updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|service-worker.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
