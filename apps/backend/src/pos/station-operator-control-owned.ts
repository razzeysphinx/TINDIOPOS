import {
  posOperatorEndDatabaseSuccessSchema,
  posOperatorErrorCodeSchema,
  posOperatorGrantRequestSchema,
  posOperatorRevokeRequestSchema,
  posOperatorStateDatabaseSuccessSchema,
  type PosOperatorErrorCode,
} from "@tindio/contracts/station-operator";

import { issueOperatorGrant, operatorGrantFailureReason, operatorGrantKeyIsValid, verifyOperatorGrant } from "./station-grant.js";
import { resolveOperatorPrincipal } from "./station-principal.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

export type StationOperatorControlAction = "refresh" | "lock" | "revoke";
export type StationOperatorControlDependencies = StationDiscoveryDependencies & {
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

export async function handleOwnedStationOperatorControl(
  request: Request, action: StationOperatorControlAction,
  dependencies: StationOperatorControlDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return failure("INVALID_REQUEST", 405, requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return failure("INVALID_REQUEST", 400, requestId); }
  const parsed = action === "revoke"
    ? posOperatorRevokeRequestSchema.safeParse(body)
    : posOperatorGrantRequestSchema.safeParse(body);
  if (!parsed.success) return failure("INVALID_REQUEST", 400, requestId);
  if (!operatorGrantKeyIsValid(dependencies.signingKeyHex)) {
    return failure("SERVICE_UNAVAILABLE", 503, requestId);
  }
  const input = parsed.data;
  const nowMs = dependencies.nowMs?.() ?? Date.now();
  const grant = await verifyOperatorGrant(input.grant, dependencies.signingKeyHex, nowMs);
  if (!grant) {
    const reason = await operatorGrantFailureReason(input.grant, dependencies.signingKeyHex, nowMs);
    return failure(reason, 403, requestId);
  }
  if (grant.organizationId !== input.organizationId
    || grant.deviceId !== input.device.deviceId) {
    return failure("STATION_BINDING_INVALID", 403, requestId);
  }
  const args = {
    target_organization_id: input.organizationId,
    target_device_id: input.device.deviceId,
    target_secret: input.device.secret,
    target_app_version: input.device.appVersion,
    target_session_id: grant.sessionId,
  };
  try {
    if (action === "refresh") {
      const raw = await dependencies.rpc("validate_pos_operator_session_v1", args);
      const parsedState = posOperatorStateDatabaseSuccessSchema.safeParse(raw);
      if (!parsedState.success) {
        const reason = databaseReason(raw);
        return reason ? failure(reason, reason === "OPERATOR_LOCKED" ? 423 : 403, requestId)
          : failure("SERVICE_UNAVAILABLE", 503, requestId);
      }
      const { station, session, policy } = parsedState.data;
      const resolved = resolveOperatorPrincipal({
        grant, nowMs, requiredPermission: "pos.access",
        station,
        session: {
          ...session,
          expiresAtMs: Date.parse(session.expiresAt),
          lastSeenAtMs: Date.parse(session.lastSeenAt),
          lockedAtMs: session.lockedAt ? Date.parse(session.lockedAt) : null,
          revokedAtMs: session.revokedAt ? Date.parse(session.revokedAt) : null,
        },
        policy,
      });
      if (!resolved.ok) return failure(resolved.reason, 403, requestId);
      const expiresAtMs = Math.min(
        (Math.floor(nowMs / 1000) + 300) * 1000,
        Date.parse(session.expiresAt),
      );
      const renewed = await issueOperatorGrant({ ...grant, expiresAtMs },
        dependencies.signingKeyHex, nowMs);
      return json({ ok: true, grant: renewed, sessionId: session.sessionId,
        expiresAt: new Date(expiresAtMs).toISOString(),
        policyVersion: policy.version,
        operator: { kind: session.kind, employeeId: session.employeeId,
          displayName: session.displayName } }, 200, requestId);
    }
    const raw = await dependencies.rpc("end_pos_operator_session_v1", {
      ...args, target_action: action === "lock" ? "LOCK" : "REVOKE",
      target_reason: action === "revoke" && "reason" in input ? input.reason : null,
    });
    const ended = posOperatorEndDatabaseSuccessSchema.safeParse(raw);
    if (!ended.success) {
      const reason = databaseReason(raw);
      return reason ? failure(reason, 403, requestId)
        : failure("SERVICE_UNAVAILABLE", 503, requestId);
    }
    if (ended.data.sessionId !== grant.sessionId
      || ended.data.state !== (action === "lock" ? "LOCKED" : "REVOKED")) {
      return failure("SERVICE_UNAVAILABLE", 503, requestId);
    }
    return json(ended.data, 200, requestId);
  } catch { return failure("SERVICE_UNAVAILABLE", 503, requestId); }
}
