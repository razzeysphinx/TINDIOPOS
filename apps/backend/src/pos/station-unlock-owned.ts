import {
  posEmployeeUnlockRequestSchema,
  posPinUnlockRequestSchema,
  posOperatorErrorCodeSchema,
  posOperatorUnlockDatabaseSuccessSchema,
  posSharedUnlockRequestSchema,
  type PosOperatorErrorCode,
} from "@tindio/contracts/station-operator";

import { issueOperatorGrant, operatorGrantKeyIsValid } from "./station-grant.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

export type StationUnlockAction = "employee" | "shared" | "pin";
export type StationUnlockDependencies = StationDiscoveryDependencies & {
  signingKeyHex: string | undefined;
  nowMs?: () => number;
};

function json(body: unknown, status: number, requestId: string): Response {
  const response = Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
  response.headers.set("x-tindio-request-id", requestId);
  return response;
}
function failure(reason: PosOperatorErrorCode, status: number, requestId: string): Response {
  return json({ ok: false, reason, requestId }, status, requestId);
}
function databaseReason(value: unknown): PosOperatorErrorCode | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || !("reason" in value)) return null;
  const parsed = posOperatorErrorCodeSchema.safeParse(value.reason);
  return parsed.success ? parsed.data : null;
}

export async function handleOwnedStationUnlock(
  request: Request, action: StationUnlockAction, dependencies: StationUnlockDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return failure("INVALID_REQUEST", 405, requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return failure("INVALID_REQUEST", 400, requestId); }
  const parsed = action === "employee"
    ? posEmployeeUnlockRequestSchema.safeParse(body)
    : action === "pin" ? posPinUnlockRequestSchema.safeParse(body) : posSharedUnlockRequestSchema.safeParse(body);
  if (!parsed.success) return failure("INVALID_REQUEST", 400, requestId);
  if (!operatorGrantKeyIsValid(dependencies.signingKeyHex)) {
    return failure("SERVICE_UNAVAILABLE", 503, requestId);
  }
  const input = parsed.data;
  const args = {
    target_organization_id: input.organizationId,
    target_device_id: input.device.deviceId,
    target_secret: input.device.secret,
    target_app_version: input.device.appVersion,
    target_pin: input.pin,
    ...(action === "employee" && "employeeId" in input
      ? { target_employee_id: input.employeeId } : {}),
  };
  try {
    const result = await dependencies.rpc(
      action === "pin" ? "unlock_pos_station_pin_v1" : action === "employee" ? "unlock_pos_station_employee_v1" : "unlock_pos_station_shared_v1",
      args,
    );
    const success = posOperatorUnlockDatabaseSuccessSchema.safeParse(result);
    if (!success.success) {
      const reason = databaseReason(result);
      if (!reason) return failure("SERVICE_UNAVAILABLE", 503, requestId);
      const status = reason === "INVALID_REQUEST" ? 400
        : reason === "PIN_LOCKED" ? 423
        : reason === "OPERATOR_LOCKED" || reason === "ACCESS_MODE_MISMATCH"
          || reason === "POLICY_CHANGED" ? 409 : 403;
      return failure(reason, status, requestId);
    }
    const session = success.data;
    if (session.organizationId !== input.organizationId
      || session.deviceId !== input.device.deviceId
      || (action !== "pin" && session.kind !== (action === "employee" ? "INDIVIDUAL_OPERATOR" : "SHARED_LOCATION_OPERATOR"))
      || (action === "employee" && "employeeId" in input
        && session.employeeId !== input.employeeId)) {
      return failure("SERVICE_UNAVAILABLE", 503, requestId);
    }
    const nowMs = dependencies.nowMs?.() ?? Date.now();
    const expiresAtMs = Date.parse(session.expiresAt);
    const sessionExpiresAtMs = Date.parse(session.sessionExpiresAt);
    // Neon and the API host can differ by a few seconds. SQL owns the actual
    // eight-hour limit; this response check allows one minute of clock skew.
    if (!Number.isSafeInteger(expiresAtMs) || !Number.isSafeInteger(sessionExpiresAtMs)
      || sessionExpiresAtMs <= expiresAtMs
      || sessionExpiresAtMs - nowMs > 8 * 60 * 60_000 + 60_000) {
      return failure("SERVICE_UNAVAILABLE", 503, requestId);
    }
    const grant = await issueOperatorGrant({
      sessionId: session.sessionId, organizationId: session.organizationId,
      storeId: session.storeId, registerId: session.registerId,
      deviceId: session.deviceId, kind: session.kind,
      employeeId: session.employeeId, policyId: session.policyId,
      policyVersion: session.policyVersion,
      permissionVersion: session.permissionVersion, expiresAtMs,
      onlineOnly: true,
    }, dependencies.signingKeyHex, nowMs);
    return json({
      ok: true, grant, sessionId: session.sessionId,
      expiresAt: session.expiresAt, policyVersion: session.policyVersion,
      operator: {
        kind: session.kind, employeeId: session.employeeId,
        displayName: session.displayName,
      },
    }, 200, requestId);
  } catch { return failure("SERVICE_UNAVAILABLE", 503, requestId); }
}
