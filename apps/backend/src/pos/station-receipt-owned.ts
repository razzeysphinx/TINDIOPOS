import { posOperatorErrorCodeSchema,
  type PosOperatorErrorCode } from "@tindio/contracts/station-operator";
import { posStationReceiptRequestSchema, posStationReceiptDatabaseSuccessSchema }
  from "@tindio/contracts/station-receipt";

import { isReceiptDetail } from "./receipt-detail-owned.js";
import { authorizeStationOperator } from "./station-authorize.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

export type StationReceiptDependencies = StationDiscoveryDependencies & {
  signingKeyHex: string | undefined;
  nowMs?: () => number;
  loadReceipt: (args: Record<string, unknown>) => Promise<unknown>;
};

function json(body: unknown, status: number, requestId: string): Response {
  const response = Response.json(body, { status,
    headers: { "cache-control": "private, no-store" } });
  response.headers.set("x-tindio-request-id", requestId);
  return response;
}
function statusFor(reason: PosOperatorErrorCode): number {
  if (reason === "INVALID_REQUEST") return 400;
  if (reason === "SERVICE_UNAVAILABLE") return 503;
  if (reason === "OPERATOR_LOCKED") return 423;
  if (["POLICY_CHANGED", "PERMISSION_CHANGED", "SHIFT_CLOSED", "SHIFT_CONFLICT"]
    .includes(reason)) return 409;
  return 403;
}
function databaseReason(raw: unknown): PosOperatorErrorCode | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !("reason" in raw)) return null;
  const parsed = posOperatorErrorCodeSchema.safeParse(raw.reason);
  return parsed.success ? parsed.data : null;
}

export async function handleOwnedStationReceipt(
  request: Request, dependencies: StationReceiptDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") {
    return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 405, requestId);
  }
  let body: unknown;
  try { body = await request.json(); }
  catch { return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId); }
  const parsed = posStationReceiptRequestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId);
  }
  const input = parsed.data;
  const authorization = await authorizeStationOperator(input,
    ["receipts.view"], dependencies);
  if (!authorization.ok) {
    return json({ ok: false, reason: authorization.reason, requestId },
      statusFor(authorization.reason), requestId);
  }
  const { principal } = authorization;
  let raw: unknown;
  try {
    raw = await dependencies.loadReceipt({
      target_organization_id: principal.organizationId,
      target_device_id: principal.deviceId,
      target_secret: input.device.secret,
      target_app_version: input.device.appVersion,
      target_session_id: principal.sessionId,
      target_receipt_id: input.receiptId,
    });
  } catch {
    return json({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId }, 503, requestId);
  }
  const result = posStationReceiptDatabaseSuccessSchema.safeParse(raw);
  if (!result.success) {
    const reason = databaseReason(raw);
    return json({ ok: false, reason: reason ?? "SERVICE_UNAVAILABLE", requestId },
      reason ? statusFor(reason) : 503, requestId);
  }
  const value = result.data;
  if (value.organizationId !== principal.organizationId
    || value.storeId !== principal.storeId
    || value.registerId !== principal.registerId
    || value.deviceId !== principal.deviceId
    || value.operatorSessionId !== principal.sessionId
    || value.operatorKind !== principal.kind
    || value.employeeId !== principal.employeeId
    || value.receiptId !== input.receiptId
    || !isReceiptDetail(value.detail)
    || value.detail.receipt.id !== input.receiptId
    || value.detail.sale.storeId !== principal.storeId
    || value.detail.sale.registerId !== principal.registerId) {
    return json({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId }, 503, requestId);
  }
  return json(value.detail, 200, requestId);
}
