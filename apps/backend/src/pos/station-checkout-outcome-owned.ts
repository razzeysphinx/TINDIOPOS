import { posOperatorErrorCodeSchema, type PosOperatorErrorCode } from "@tindio/contracts/station-operator";
import {
  posStationCashCheckoutOutcomeRequestSchema,
  posStationCashCheckoutOutcomeSuccessSchema,
} from "@tindio/contracts/station-checkout-outcome";

import { authorizeStationOperator } from "./station-authorize.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

export type StationCheckoutOutcomeDependencies = StationDiscoveryDependencies & {
  signingKeyHex: string | undefined;
  loadOutcome: (args: Record<string, unknown>) => Promise<unknown>;
};

function reply(body: object, status: number, requestId: string): Response {
  return Response.json(body, { status, headers: {
    "cache-control": "private, no-store", "x-tindio-request-id": requestId,
  } });
}

function failure(reason: PosOperatorErrorCode, requestId: string): Response {
  const status = reason === "INVALID_REQUEST" ? 400
    : reason === "SERVICE_UNAVAILABLE" ? 503
      : reason === "OPERATOR_LOCKED" ? 423
        : ["POLICY_CHANGED", "PERMISSION_CHANGED"].includes(reason) ? 409 : 403;
  return reply({ ok: false, reason, requestId }, status, requestId);
}

export async function handleOwnedStationCheckoutOutcome(
  request: Request, dependencies: StationCheckoutOutcomeDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return failure("INVALID_REQUEST", requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return failure("INVALID_REQUEST", requestId); }
  const parsed = posStationCashCheckoutOutcomeRequestSchema.safeParse(body);
  if (!parsed.success) return failure("INVALID_REQUEST", requestId);
  const input = parsed.data;
  const authorization = await authorizeStationOperator(input,
    ["sales.create", "payments.accept"], dependencies);
  if (!authorization.ok) return failure(authorization.reason, requestId);
  const { principal } = authorization;
  let raw: unknown;
  try {
    raw = await dependencies.loadOutcome({
      target_organization_id: principal.organizationId,
      target_device_id: principal.deviceId,
      target_secret: input.device.secret,
      target_app_version: input.device.appVersion,
      target_session_id: principal.sessionId,
      target_idempotency_key: input.idempotencyKey,
    });
  } catch { return failure("SERVICE_UNAVAILABLE", requestId); }
  const result = posStationCashCheckoutOutcomeSuccessSchema.safeParse(raw);
  if (!result.success) {
    const reason = raw && typeof raw === "object" && !Array.isArray(raw)
      && "reason" in raw ? posOperatorErrorCodeSchema.safeParse(raw.reason) : null;
    return failure(reason?.success ? reason.data : "SERVICE_UNAVAILABLE", requestId);
  }
  const outcome = result.data;
  if (outcome.organizationId !== principal.organizationId
    || outcome.storeId !== principal.storeId
    || outcome.registerId !== principal.registerId
    || outcome.deviceId !== principal.deviceId
    || outcome.currentOperatorSessionId !== principal.sessionId
    || outcome.idempotencyKey !== input.idempotencyKey
    || (outcome.status === "COMPLETED"
      && (outcome.operatorKind !== principal.kind
        || outcome.employeeId !== principal.employeeId
        || outcome.changeMinor !== outcome.tenderedMinor - outcome.totalMinor))) {
    return failure("SERVICE_UNAVAILABLE", requestId);
  }
  return reply(outcome, 200, requestId);
}
