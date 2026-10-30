import {
  posOperatorErrorCodeSchema,
  posOperatorStateDatabaseSuccessSchema,
  type PosOperatorErrorCode,
  type PosOperatorGrantRequest,
  type PosRequestPrincipal,
} from "@tindio/contracts/station-operator";

import { operatorGrantFailureReason, operatorGrantKeyIsValid, verifyOperatorGrant } from "./station-grant.js";
import { resolveOperatorPrincipal, type VerifiedOperatorGrant } from "./station-principal.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

type OperatorPrincipal = Exclude<PosRequestPrincipal, { kind: "HUMAN_ACCOUNT" }>;
type State = ReturnType<typeof posOperatorStateDatabaseSuccessSchema.parse>;
export type StationAuthorization =
  | { ok: true; principal: OperatorPrincipal; grant: VerifiedOperatorGrant; state: State }
  | { ok: false; reason: PosOperatorErrorCode };

function denied(reason: PosOperatorErrorCode): StationAuthorization {
  return { ok: false, reason };
}

// A protected RPC must repeat the session, policy, permission, shift, and
// idempotency checks in its own transaction. This read is the HTTP boundary,
// not an authorization token that SQL may trust later.
export async function authorizeStationOperator(
  input: PosOperatorGrantRequest,
  requiredPermissions: readonly string[],
  dependencies: Pick<StationDiscoveryDependencies, "rpc"> & {
    signingKeyHex: string | undefined;
    nowMs?: () => number;
  },
): Promise<StationAuthorization> {
  if (!operatorGrantKeyIsValid(dependencies.signingKeyHex)) {
    return denied("SERVICE_UNAVAILABLE");
  }
  const nowMs = dependencies.nowMs?.() ?? Date.now();
  const grant = await verifyOperatorGrant(input.grant, dependencies.signingKeyHex, nowMs);
  if (!grant) {
    return denied(await operatorGrantFailureReason(input.grant, dependencies.signingKeyHex, nowMs));
  }
  if (grant.organizationId !== input.organizationId
    || grant.deviceId !== input.device.deviceId) {
    return denied("STATION_BINDING_INVALID");
  }
  let raw: unknown;
  try {
    raw = await dependencies.rpc("validate_pos_operator_session_v1", {
      target_organization_id: input.organizationId,
      target_device_id: input.device.deviceId,
      target_secret: input.device.secret,
      target_app_version: input.device.appVersion,
      target_session_id: grant.sessionId,
    });
  } catch {
    return denied("SERVICE_UNAVAILABLE");
  }
  const parsed = posOperatorStateDatabaseSuccessSchema.safeParse(raw);
  if (!parsed.success) {
    const reason = raw && typeof raw === "object" && !Array.isArray(raw)
      && "reason" in raw ? posOperatorErrorCodeSchema.safeParse(raw.reason) : null;
    return denied(reason?.success ? reason.data : "SERVICE_UNAVAILABLE");
  }
  const state = parsed.data;
  const session = {
    ...state.session,
    expiresAtMs: Date.parse(state.session.expiresAt),
    lastSeenAtMs: Date.parse(state.session.lastSeenAt),
    lockedAtMs: state.session.lockedAt ? Date.parse(state.session.lockedAt) : null,
    revokedAtMs: state.session.revokedAt ? Date.parse(state.session.revokedAt) : null,
  };
  let principal: OperatorPrincipal | null = null;
  for (const permission of ["pos.access", ...requiredPermissions]) {
    const resolved = resolveOperatorPrincipal({
      grant, station: state.station, session,
      policy: state.policy, nowMs, requiredPermission: permission,
    });
    if (!resolved.ok) return denied(resolved.reason);
    principal = resolved.principal;
  }
  if (!principal) return denied("OPERATOR_UNAUTHORIZED");
  return { ok: true, principal, grant, state };
}
