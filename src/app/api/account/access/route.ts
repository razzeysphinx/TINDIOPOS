import { randomUUID } from "node:crypto";
import { accountAccessCommandSchema } from "@tindio/contracts/account-access";
import { createAccountAccessDependencies, handleAccountAccess } from "@tindio/backend/account";

const noStore = { "Cache-Control": "private, no-store" };

function failure(reason: string, status: number) {
  return Response.json({ ok: false, reason, requestId: randomUUID() },
    { status, headers: noStore });
}

export async function POST(request: Request) {
  if (process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED !== "true") {
    return failure("ACCOUNT_ACCESS_UNAVAILABLE", 503);
  }
  const authorization = request.headers.get("authorization");
  if (!authorization || !/^Bearer [^\s]+\.[^\s]+\.[^\s]+$/i.test(authorization)
    || authorization.length > 16_391) return failure("AUTH_REQUIRED", 401);
  if (new URL(request.url).search || request.headers.has("x-tindio-organization-id")) {
    return failure("INVALID_REQUEST", 400);
  }

  let target: URL | undefined;
  if (!process.env.NEON_ACCOUNT_DATABASE_URL) try {
    const base = new URL(process.env.TINDIO_STATION_BACKEND_URL ?? "");
    if (base.username || base.password || base.search || base.hash
      || (base.protocol !== "https:" && !(base.protocol === "http:"
        && ["localhost", "127.0.0.1"].includes(base.hostname)))
      || base.origin === new URL(request.url).origin) {
      return failure("ACCOUNT_ACCESS_UNAVAILABLE", 503);
    }
    target = new URL("/api/account/access", base);
  } catch {
    return failure("ACCOUNT_ACCESS_UNAVAILABLE", 503);
  }

  let command;
  const reader = request.body?.getReader();
  if (!reader) return failure("INVALID_REQUEST", 400);
  try {
    let length = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 16_384) {
        await reader.cancel();
        return failure("INVALID_REQUEST", 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    command = accountAccessCommandSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return failure("INVALID_REQUEST", 400);
  } finally {
    reader.releaseLock();
  }

  if (process.env.NEON_ACCOUNT_DATABASE_URL) {
    try {
      return await handleAccountAccess(new Request(request.url, {
        method: "POST", headers: { Authorization: authorization, "Content-Type": "application/json" },
        body: JSON.stringify(command),
      }), createAccountAccessDependencies({ environment: process.env, enabled: true, createRequestId: randomUUID }));
    } catch {
      return failure("ACCOUNT_ACCESS_UNAVAILABLE", 503);
    }
  }
  if (!target) return failure("ACCOUNT_ACCESS_UNAVAILABLE", 503);

  try {
    const response = await fetch(target, {
      method: "POST",
      headers: { Authorization: authorization, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(command), cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.headers.get("content-type")?.includes("application/json")) {
      return failure("ACCOUNT_ACCESS_UNAVAILABLE", 503);
    }
    return new Response(response.body, { status: response.status,
      headers: { ...noStore, "Content-Type": "application/json" } });
  } catch {
    return failure("ACCOUNT_ACCESS_UNAVAILABLE", 503);
  }
}
