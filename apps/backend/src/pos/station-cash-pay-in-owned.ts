import { posOperatorErrorCodeSchema, type PosOperatorErrorCode } from "@tindio/contracts/station-operator";
import { posStationCashPayInDatabaseSuccessSchema,
  posStationCashPayInRequestSchema } from "@tindio/contracts/station-cash-movement";

import { authorizeStationOperator } from "./station-authorize.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

export type StationCashPayInDependencies = StationDiscoveryDependencies & {
  signingKeyHex: string | undefined;
  nowMs?: () => number;
  payIn: (args: Record<string, unknown>) => Promise<unknown>;
};

function json(body: unknown, status: number, requestId: string): Response {
  const response = Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
  response.headers.set("x-tindio-request-id", requestId);
  return response;
}
function statusFor(reason: PosOperatorErrorCode): number {
  if (reason === "INVALID_REQUEST") return 400;
  if (reason === "SERVICE_UNAVAILABLE") return 503;
  if (reason === "OPERATOR_LOCKED") return 423;
  if (["SHIFT_CLOSED", "SHIFT_CONFLICT", "POLICY_CHANGED", "PERMISSION_CHANGED"]
    .includes(reason)) return 409;
  return 403;
}
function databaseReason(raw: unknown): PosOperatorErrorCode | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !("reason" in raw)) return null;
  const parsed = posOperatorErrorCodeSchema.safeParse(raw.reason);
  return parsed.success ? parsed.data : null;
}

export async function handleOwnedStationCashPayIn(
  request: Request, dependencies: StationCashPayInDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 405, requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId); }
  const parsed = posStationCashPayInRequestSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId);
  const input = parsed.data;
  const authorization = await authorizeStationOperator(input, ["cash.pay_in"], dependencies);
  if (!authorization.ok) {
    return json({ ok: false, reason: authorization.reason, requestId },
      statusFor(authorization.reason), requestId);
  }
  const { principal } = authorization;
  if (principal.kind !== "INDIVIDUAL_OPERATOR") {
    return json({ ok: false, reason: "OPERATOR_UNAUTHORIZED", requestId }, 403, requestId);
  }
  let raw: unknown;
  try {
    raw = await dependencies.payIn({
      target_organization_id: principal.organizationId,
      target_device_id: principal.deviceId,
      target_secret: input.device.secret,
      target_app_version: input.device.appVersion,
      target_session_id: principal.sessionId,
      target_shift_id: input.payIn.shiftId,
      target_amount_minor: input.payIn.amountMinor,
      target_reason: input.payIn.reason,
      target_idempotency_key: input.payIn.idempotencyKey,
    });
  } catch {
    return json({ ok: false, reason: "SERVICE_UNAVAILABLE", retryable: true, requestId }, 503, requestId);
  }
  const result = posStationCashPayInDatabaseSuccessSchema.safeParse(raw);
  if (!result.success) {
    const reason = databaseReason(raw);
    return json({ ok: false, reason: reason ?? "SERVICE_UNAVAILABLE",
      ...(!reason ? { retryable: true } : {}), requestId },
      reason ? statusFor(reason) : 503, requestId);
  }
  const movement = result.data;
  if (movement.organizationId !== principal.organizationId
    || movement.storeId !== principal.storeId
    || movement.registerId !== principal.registerId
    || movement.deviceId !== principal.deviceId
    || movement.operatorSessionId !== principal.sessionId
    || movement.employeeId !== principal.employeeId
    || movement.shiftId !== input.payIn.shiftId
    || movement.amountMinor !== input.payIn.amountMinor) {
    return json({ ok: false, reason: "SERVICE_UNAVAILABLE", retryable: true, requestId }, 503, requestId);
  }
  return json({ ok: true, movementId: movement.movementId,
    createdAt: movement.createdAt, wasReplayed: movement.wasReplayed,
    operatorSessionId: principal.sessionId }, 200, requestId);
}
