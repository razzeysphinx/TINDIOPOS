import { posOperatorErrorCodeSchema,
  type PosOperatorErrorCode } from "@tindio/contracts/station-operator";
import {
  posStationShiftCloseRequestSchema, posStationShiftCloseSuccessSchema,
  posStationShiftOpenRequestSchema, posStationShiftOpenSuccessSchema,
  posStationShiftStatusRequestSchema, posStationShiftStatusSuccessSchema,
} from "@tindio/contracts/station-shift";

import { authorizeStationOperator } from "./station-authorize.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

export type StationShiftAction = "status" | "open" | "close";
export type StationShiftDependencies = StationDiscoveryDependencies & {
  signingKeyHex: string | undefined;
  nowMs?: () => number;
  shiftRpc: (action: StationShiftAction,
    args: Record<string, unknown>) => Promise<unknown>;
};

function response(body: unknown, status: number, requestId: string) {
  const result = Response.json(body, { status,
    headers: { "cache-control": "private, no-store" } });
  result.headers.set("x-tindio-request-id", requestId);
  return result;
}
function statusFor(reason: PosOperatorErrorCode) {
  if (reason === "INVALID_REQUEST") return 400;
  if (reason === "SERVICE_UNAVAILABLE") return 503;
  if (reason === "OPERATOR_LOCKED") return 423;
  if (["SHIFT_CLOSED", "SHIFT_CONFLICT", "POLICY_CHANGED", "PERMISSION_CHANGED"]
    .includes(reason)) return 409;
  return 403;
}

export async function handleOwnedStationShift(request: Request,
  action: StationShiftAction, dependencies: StationShiftDependencies): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return response(
    { ok: false, reason: "INVALID_REQUEST", requestId }, 405, requestId);
  let rawBody: unknown;
  try { rawBody = await request.json(); }
  catch { return response({ ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId); }
  const schema = action === "status" ? posStationShiftStatusRequestSchema
    : action === "open" ? posStationShiftOpenRequestSchema
      : posStationShiftCloseRequestSchema;
  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) return response(
    { ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId);
  const input = parsed.data;
  const openInput = action === "open"
    ? posStationShiftOpenRequestSchema.parse(rawBody) : null;
  const closeInput = action === "close"
    ? posStationShiftCloseRequestSchema.parse(rawBody) : null;
  const permission = action === "status" ? "pos.access"
    : action === "open" ? "shifts.open" : "shifts.close";
  const authorization = await authorizeStationOperator(input,
    [permission], dependencies);
  if (!authorization.ok) return response(
    { ok: false, reason: authorization.reason, requestId },
    statusFor(authorization.reason), requestId);
  const { principal } = authorization;
  if (action !== "status" && principal.kind !== "INDIVIDUAL_OPERATOR") {
    return response({ ok: false, reason: "OPERATOR_UNAUTHORIZED", requestId },
      403, requestId);
  }
  let raw: unknown;
  try {
    raw = await dependencies.shiftRpc(action, {
      target_organization_id: principal.organizationId,
      target_device_id: principal.deviceId,
      target_secret: input.device.secret,
      target_app_version: input.device.appVersion,
      target_session_id: principal.sessionId,
      ...(openInput ? { target_opening_cash_minor: openInput.openingCashMinor,
        target_opening_note: openInput.openingNote } : {}),
      ...(closeInput ? { target_shift_id: closeInput.shiftId,
        target_counted_cash_minor: closeInput.countedCashMinor,
        target_closing_note: closeInput.closingNote } : {}),
    });
  } catch {
    return response({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId }, 503, requestId);
  }
  const resultSchema = action === "status" ? posStationShiftStatusSuccessSchema
    : action === "open" ? posStationShiftOpenSuccessSchema
      : posStationShiftCloseSuccessSchema;
  const value = resultSchema.safeParse(raw);
  if (!value.success) {
    const reason = raw && typeof raw === "object" && "reason" in raw
      ? posOperatorErrorCodeSchema.safeParse(raw.reason) : null;
    const code = reason?.success ? reason.data : "SERVICE_UNAVAILABLE";
    return response({ ok: false, reason: code, requestId }, statusFor(code), requestId);
  }
  if (value.data.operatorSessionId !== principal.sessionId
    || (action === "status" && "organizationId" in value.data
      && (value.data.organizationId !== principal.organizationId
        || value.data.deviceId !== principal.deviceId
        || value.data.storeId !== principal.storeId
        || value.data.registerId !== principal.registerId))
    || (closeInput && "shiftId" in value.data
      && value.data.shiftId !== closeInput.shiftId)) {
    return response({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId }, 503, requestId);
  }
  return response(value.data, 200, requestId);
}
