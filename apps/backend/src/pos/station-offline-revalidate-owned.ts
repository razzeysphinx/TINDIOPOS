import {
  posOfflineManifestRevalidateRequestSchema,
  posOfflineManifestRevalidateSuccessSchema,
} from "@tindio/contracts/station-offline";
import { posOperatorErrorCodeSchema, type PosOperatorErrorCode } from "@tindio/contracts/station-operator";

import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

function json(body: unknown, status: number, requestId: string): Response {
  const response = Response.json(body, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
  response.headers.set("x-tindio-request-id", requestId);
  return response;
}

export async function handleOwnedStationOfflineManifestRevalidation(
  request: Request,
  dependencies: StationDiscoveryDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 405, requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId); }
  const parsed = posOfflineManifestRevalidateRequestSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId);
  const input = parsed.data;
  try {
    const result = await dependencies.rpc("revalidate_pos_station_offline_manifest_v1", {
      target_organization_id: input.organizationId,
      target_device_id: input.device.deviceId,
      target_secret: input.device.secret,
      target_app_version: input.device.appVersion,
      target_manifest_id: input.manifestId,
      target_verifier_id: input.verifierId,
    });
    const success = posOfflineManifestRevalidateSuccessSchema.safeParse(result);
    if (success.success && success.data.manifestId === input.manifestId
      && success.data.verifierId === input.verifierId) return json(success.data, 200, requestId);
    const reason = result && typeof result === "object" && "reason" in result
      ? posOperatorErrorCodeSchema.safeParse(result.reason) : null;
    const code: PosOperatorErrorCode = reason?.success ? reason.data : "SERVICE_UNAVAILABLE";
    return json({ ok: false, reason: code, requestId }, code === "SERVICE_UNAVAILABLE" ? 503 : 403, requestId);
  } catch {
    return json({ ok: false, reason: "SERVICE_UNAVAILABLE", requestId }, 503, requestId);
  }
}
