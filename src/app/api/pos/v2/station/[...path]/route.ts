import { randomUUID } from "node:crypto";

const stationPaths = new Set([
  "bootstrap",
  "operators",
  "unlock/employee",
  "unlock/pin",
  "unlock/shared",
  "operator/refresh",
  "operator/lock",
  "operator/revoke",
  "offline-manifest",
  "offline-workspace",
  "offline-manifest/revalidate",
  "offline-sales/replay",
  "catalog/cash",
  "receipts/detail",
  "operations",
  "workspace",
  "shifts/pay-in",
  "shifts/status",
  "shifts/open",
  "shifts/close",
  "checkout/cash/outcome",
  "checkout/cash",
]);

const noStore = { "Cache-Control": "private, no-store" };

async function readCapped(stream: ReadableStream<Uint8Array> | null, limit: number) {
  if (!stream) return "";
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return new TextDecoder().decode(bytes);
  } finally { reader.releaseLock(); }
}

function error(reason: string, status: number) {
  return Response.json({ ok: false, reason, requestId: randomUUID() },
    { status, headers: noStore });
}

export async function POST(request: Request, context: {
  params: Promise<{ path: string[] }>;
}) {
  if (process.env.TINDIO_TSO_5_WEB_ENABLED !== "true") return error("STATION_NOT_ENROLLED", 404);
  const path = (await context.params).path.join("/");
  if (!stationPaths.has(path)) return error("INVALID_REQUEST", 404);
  const origin = request.headers.get("origin");
  const requestUrl = new URL(request.url);
  const host = request.headers.get("host");
  let hostOrigin: string | null = null;
  try { if (host) hostOrigin = new URL(`${requestUrl.protocol}//${host}`).origin; }
  catch { return error("INVALID_REQUEST", 403); }
  if (!origin || (origin !== requestUrl.origin && origin !== hostOrigin)) {
    return error("INVALID_REQUEST", 403);
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return error("INVALID_REQUEST", 415);
  }
  const requestLimit = path === "workspace" ? 262_144 : 16_384;
  const responseLimit = path === "workspace" ? 2_097_152 : 65_536;
  if (Number(request.headers.get("content-length") ?? 0) > requestLimit) {
    return error("INVALID_REQUEST", 413);
  }
  const body = await readCapped(request.body, requestLimit);
  if (body === null) return error("INVALID_REQUEST", 413);
  try { JSON.parse(body); } catch { return error("INVALID_REQUEST", 400); }

  const configured = process.env.TINDIO_STATION_BACKEND_URL;
  if (!configured) return error("SERVICE_UNAVAILABLE", 503);
  let target: URL;
  try {
    const base = new URL(configured);
    if (base.protocol !== "https:" && !(base.protocol === "http:"
      && ["localhost", "127.0.0.1"].includes(base.hostname))) {
      return error("SERVICE_UNAVAILABLE", 503);
    }
    target = new URL(`/api/pos/v2/station/${path}`, base);
    if (target.origin === new URL(request.url).origin) return error("SERVICE_UNAVAILABLE", 503);
  } catch { return error("SERVICE_UNAVAILABLE", 503); }

  try {
    const upstream = await fetch(target, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    const payload = await readCapped(upstream.body, responseLimit);
    if (payload === null || !upstream.headers.get("content-type")?.includes("application/json")) {
      return error("SERVICE_UNAVAILABLE", 503);
    }
    return new Response(payload, { status: upstream.status,
      headers: { ...noStore, "Content-Type": "application/json",
        ...(upstream.headers.get("x-tindio-request-id")
          ? { "x-tindio-request-id": upstream.headers.get("x-tindio-request-id")! } : {}) } });
  } catch {
    return error("SERVICE_UNAVAILABLE", 503);
  }
}
