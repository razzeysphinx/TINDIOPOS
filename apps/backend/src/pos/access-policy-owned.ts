import { authErrorStatus, POS_V2_ORGANIZATION_HEADER } from "./bootstrap-owned.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_LIMIT = 16_384;
type DatabaseResult = { data: unknown; error: unknown };
export type AccessPolicyDependencies = {
  verifyClaims: (token: string) => Promise<{
    data?: { claims?: Record<string, unknown> } | null; error?: unknown;
  }>;
  rpc: (token: string, name: "get_pos_access_policy_configuration_v1"
    | "save_pos_individual_access_policy_v1" | "save_pos_individual_access_policy_v2" | "save_pos_owner_access_policy_v1", args: Record<string, unknown>) => Promise<DatabaseResult>;
};

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function bearer(request: Request): string | null {
  const value = request.headers.get("authorization");
  const token = value ? /^Bearer ([^\s]+)$/i.exec(value.trim())?.[1] : null;
  return token && token.length <= TOKEN_LIMIT && token.split(".").length === 3 ? token : null;
}
function validBody(value: unknown): value is Record<string, unknown> {
  if (!record(value) || (value.action !== "read" && value.action !== "save")
    || typeof value.organizationId !== "string" || !UUID.test(value.organizationId)
    || !(value.storeId === null || value.storeId === undefined
      || (typeof value.storeId === "string" && UUID.test(value.storeId)))) return false;
  if (value.action === "read") return true;
  if (value.ownerQuickAccessEnabled !== undefined && typeof value.ownerQuickAccessEnabled !== "boolean") return false;
  if(value.pinRequired!==undefined&&typeof value.pinRequired!=="boolean")return false;
  if(value.ownerQuickAccessEnabled!==undefined&&value.pinRequired===false)return false;
  const minimum=value.ownerQuickAccessEnabled===undefined&&value.pinRequired!==undefined?4:6;
  return Number.isInteger(value.pinMinLength) && (value.pinMinLength as number) >= minimum
    && (value.pinMinLength as number) <= 12
    && Number.isInteger(value.autoLockSeconds) && (value.autoLockSeconds as number) >= 60
    && (value.autoLockSeconds as number) <= 900
    && typeof value.lockOnBackground === "boolean"
    && typeof value.lockAfterCheckout === "boolean"
    && (value.expectedVersion === null || value.expectedVersion === undefined
      || (Number.isSafeInteger(value.expectedVersion) && (value.expectedVersion as number) >= 1));
}

export async function handleOwnedAccessPolicy(
  request: Request, dependencies: AccessPolicyDependencies,
): Promise<Response> {
  if (request.method !== "POST") return json({ ok: false, reason: "INVALID_REQUEST" }, 405);
  const token = bearer(request);
  if (!token) return json({ ok: false, reason: "AUTH_REQUIRED" }, 401);
  let claims;
  try { claims = await dependencies.verifyClaims(token); }
  catch (error) {
    const status = authErrorStatus(error);
    return json({ ok: false, reason: status === 401 ? "AUTH_INVALID" : "AUTH_PROVIDER_UNAVAILABLE" }, status);
  }
  if (claims.error || typeof claims.data?.claims?.sub !== "string"
    || !claims.data.claims.sub) {
    return json({ ok: false, reason: claims.error ? "AUTH_INVALID_OR_UNAVAILABLE" : "AUTH_INVALID" },
      claims.error ? authErrorStatus(claims.error) : 401);
  }
  let body: unknown;
  try { body = await request.json(); }
  catch { return json({ ok: false, reason: "INVALID_REQUEST" }, 400); }
  if (!validBody(body)) return json({ ok: false, reason: "INVALID_REQUEST" }, 400);
  const selectedOrg = request.headers.get(POS_V2_ORGANIZATION_HEADER);
  if (selectedOrg !== body.organizationId) {
    return json({ ok: false, reason: "ORGANIZATION_FORBIDDEN" }, 403);
  }
  const ownerRequest = body.action === "save" && body.ownerQuickAccessEnabled !== undefined;
  if (ownerRequest && process.env.TINDIO_OWNER_ACCESS_ENABLED !== "true") {
    return json({ ok: false, reason: "OWNER_ACCESS_UNAVAILABLE" }, 503);
  }
  const name = body.action === "read" ? "get_pos_access_policy_configuration_v1"
    : ownerRequest ? "save_pos_owner_access_policy_v1" : body.pinRequired!==undefined?"save_pos_individual_access_policy_v2":"save_pos_individual_access_policy_v1";
  const args: Record<string, unknown> = {
    target_organization_id: body.organizationId,
    target_store_id: body.storeId ?? null,
  };
  if (body.action === "save") Object.assign(args, {
    target_pin_min_length: body.pinMinLength,
    target_auto_lock_seconds: body.autoLockSeconds,
    target_lock_on_background: body.lockOnBackground,
    target_lock_after_checkout: body.lockAfterCheckout,
    target_expected_version: body.expectedVersion ?? null,
    ...(!ownerRequest&&body.pinRequired!==undefined?{target_pin_required:body.pinRequired}:{}),
    ...(ownerRequest ? { target_owner_quick_access_enabled: body.ownerQuickAccessEnabled } : {}),
  });
  let response: DatabaseResult;
  try { response = await dependencies.rpc(token, name, args); }
  catch { return json({ ok: false, reason: "DATABASE_UNAVAILABLE" }, 503); }
  if (response.error || !record(response.data) || typeof response.data.ok !== "boolean") {
    return json({ ok: false, reason: "DATABASE_UNAVAILABLE" }, 503);
  }
  if (response.data.ok !== true) {
    const reason = response.data.reason;
    if (typeof reason !== "string" || ![
      "ACCESS_FORBIDDEN", "STORE_SCOPE_INVALID", "INVALID_REQUEST",
      "POLICY_CEILING", "POLICY_VERSION_CONFLICT",
    ].includes(reason)) return json({ ok: false, reason: "DATABASE_UNAVAILABLE" }, 503);
    const status = reason === "ACCESS_FORBIDDEN" || reason === "STORE_SCOPE_INVALID" ? 403
      : reason === "INVALID_REQUEST" ? 400 : 409;
    return json({ ok: false, reason }, status);
  }
  const scope = body.action === "read" ? response.data : response.data.policy;
  if (!record(scope) || scope.organizationId !== body.organizationId
    || scope.storeId !== (body.storeId ?? null)
    || (body.action==="save"&&!ownerRequest&&body.pinRequired!==undefined&&scope.pinRequired!==body.pinRequired)
    || (body.action==="save"&&body.pinRequired===false&&scope.mode!=="INDIVIDUAL_OPERATOR_PIN")
    || (ownerRequest && scope.mode !== (body.ownerQuickAccessEnabled ? "OWNER_QUICK_ACCESS" : "INDIVIDUAL_OPERATOR_PIN"))) {
    return json({ ok: false, reason: "DATABASE_UNAVAILABLE" }, 503);
  }
  return json(response.data, 200);
}
