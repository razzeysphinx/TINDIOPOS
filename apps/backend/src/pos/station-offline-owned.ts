import {
  posOfflineManifestPreparationSuccessSchema,
  posOfflineManifestRequestSchema,
  type PosOfflineManifestPreparationSuccess,
} from "@tindio/contracts/station-offline";
import {
  posOperatorErrorCodeSchema,
  type PosOperatorErrorCode,
} from "@tindio/contracts/station-operator";

import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";
import { operatorGrantKeyIsValid, verifyOperatorGrant } from "./station-grant.js";
import { signOfflineManifest } from "./station-offline-manifest.js";

export type StationOfflineDependencies = StationDiscoveryDependencies & {
  operatorGrantKeyHex: string | undefined;
  offlineManifestPrivateKeyPem: string | undefined;
  offlineManifestKeyId: string | undefined;
  createManifestId: () => string;
  nowMs?: () => number;
};

function json(body: unknown, status: number, requestId: string): Response {
  const response = Response.json(body, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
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
function matchesGrant(
  prepared: PosOfflineManifestPreparationSuccess,
  grant: NonNullable<Awaited<ReturnType<typeof verifyOperatorGrant>>>,
  verifierId: string,
): boolean {
  return prepared.organizationId === grant.organizationId
    && prepared.storeId === grant.storeId
    && prepared.registerId === grant.registerId
    && prepared.deviceId === grant.deviceId
    && prepared.operatorKind === "INDIVIDUAL_OPERATOR"
    && prepared.employeeId === grant.employeeId
    && prepared.policyId === grant.policyId
    && prepared.policyVersion === grant.policyVersion
    && prepared.permissionVersion === grant.permissionVersion
    && prepared.verifierId === verifierId;
}

export async function handleOwnedStationOfflineManifest(
  request: Request,
  dependencies: StationOfflineDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return failure("INVALID_REQUEST", 405, requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return failure("INVALID_REQUEST", 400, requestId); }
  const parsed = posOfflineManifestRequestSchema.safeParse(body);
  if (!parsed.success) return failure("INVALID_REQUEST", 400, requestId);
  if (!operatorGrantKeyIsValid(dependencies.operatorGrantKeyHex)
    || !dependencies.offlineManifestPrivateKeyPem
    || !dependencies.offlineManifestKeyId
    || dependencies.offlineManifestKeyId.length > 128) {
    return failure("SERVICE_UNAVAILABLE", 503, requestId);
  }
  const input = parsed.data;
  const nowMs = dependencies.nowMs?.() ?? Date.now();
  const grant = await verifyOperatorGrant(input.grant, dependencies.operatorGrantKeyHex, nowMs);
  if (!grant) return failure("GRANT_INVALID", 403, requestId);
  if (grant.organizationId !== input.organizationId
    || grant.deviceId !== input.device.deviceId) {
    return failure("STATION_BINDING_INVALID", 403, requestId);
  }
  if (grant.kind !== "INDIVIDUAL_OPERATOR" || !grant.employeeId) {
    return failure("OFFLINE_UNLOCK_UNAVAILABLE", 403, requestId);
  }
  const manifestId = dependencies.createManifestId();
  try {
    const result = await dependencies.rpc("prepare_pos_station_offline_manifest_v1", {
      target_organization_id: input.organizationId,
      target_device_id: input.device.deviceId,
      target_secret: input.device.secret,
      target_app_version: input.device.appVersion,
      target_session_id: grant.sessionId,
      target_manifest_id: manifestId,
      target_verifier_id: input.verifierId,
    });
    const success = posOfflineManifestPreparationSuccessSchema.safeParse(result);
    if (!success.success) {
      const reason = databaseReason(result);
      if (!reason) return failure("SERVICE_UNAVAILABLE", 503, requestId);
      const status = reason === "INVALID_REQUEST" ? 400
        : reason === "OPERATOR_LOCKED" || reason === "POLICY_CHANGED"
          || reason === "PERMISSION_CHANGED" ? 409 : 403;
      return failure(reason, status, requestId);
    }
    const prepared = success.data;
    if (prepared.manifestId !== manifestId
      || !matchesGrant(prepared, grant, input.verifierId)) {
      return failure("SERVICE_UNAVAILABLE", 503, requestId);
    }
    const nowSec = Math.floor(nowMs / 1000);
    if (prepared.issuedAtSec < nowSec - 60 || prepared.issuedAtSec > nowSec + 60
      || prepared.expiresAtSec <= nowSec
      || prepared.expiresAtSec - prepared.issuedAtSec > 8 * 60 * 60) {
      return failure("SERVICE_UNAVAILABLE", 503, requestId);
    }
    const { ok: _ok, ...claims } = prepared;
    const manifest = await signOfflineManifest(
      claims,
      dependencies.offlineManifestPrivateKeyPem,
      dependencies.offlineManifestKeyId,
    );
    return json({
      ok: true,
      manifest,
      manifestId,
      expiresAt: new Date(prepared.expiresAtSec * 1000).toISOString(),
      verifierId: prepared.verifierId,
      keyId: dependencies.offlineManifestKeyId,
    }, 200, requestId);
  } catch {
    return failure("SERVICE_UNAVAILABLE", 503, requestId);
  }
}
