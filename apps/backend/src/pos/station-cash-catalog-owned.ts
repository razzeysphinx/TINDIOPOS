import { posOperatorErrorCodeSchema, type PosOperatorErrorCode } from "@tindio/contracts/station-operator";
import {
  posStationCashCatalogRequestSchema, posStationCashCatalogSuccessSchema, stationCatalogPageMatches,
} from "@tindio/contracts/station-cash-catalog";

import { authorizeStationOperator } from "./station-authorize.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

export type StationCashCatalogDependencies = StationDiscoveryDependencies & {
  signingKeyHex: string | undefined;
  browseEnabled?: boolean;
  loadCashCatalog: (args: Record<string, unknown>) => Promise<unknown>;
};

function reply(body: object, status: number, requestId: string) {
  return Response.json(body, { status, headers: {
    "cache-control": "private, no-store", "x-tindio-request-id": requestId,
  } });
}

function failure(reason: PosOperatorErrorCode, requestId: string) {
  const status = reason === "INVALID_REQUEST" ? 400
    : reason === "SERVICE_UNAVAILABLE" ? 503
      : reason === "OPERATOR_LOCKED" ? 423 : 403;
  return reply({ ok: false, reason, requestId }, status, requestId);
}

export async function handleOwnedStationCashCatalog(
  request: Request, dependencies: StationCashCatalogDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return failure("INVALID_REQUEST", requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return failure("INVALID_REQUEST", requestId); }
  const parsed = posStationCashCatalogRequestSchema.safeParse(body);
  if (!parsed.success) return failure("INVALID_REQUEST", requestId);
  const input = parsed.data;
  const authorization = await authorizeStationOperator(input,
    ["sales.create", "payments.accept"], dependencies);
  if (!authorization.ok) return failure(authorization.reason, requestId);
  const { principal } = authorization;
  if (input.browse && !dependencies.browseEnabled) return failure("SERVICE_UNAVAILABLE", requestId);
  let raw: unknown;
  try {
    raw = await dependencies.loadCashCatalog({
      target_organization_id: principal.organizationId,
      target_device_id: principal.deviceId,
      target_secret: input.device.secret,
      target_app_version: input.device.appVersion,
      target_session_id: principal.sessionId,
      target_search: input.search ?? "",
      target_limit: input.limit ?? 50,
      ...(input.configurationVersion!==undefined?{target_configuration_version:input.configurationVersion}:{}),
      ...(input.browse ? { target_browse: input.browse } : {}),
    });
  } catch { return failure("SERVICE_UNAVAILABLE", requestId); }
  const result = posStationCashCatalogSuccessSchema.safeParse(raw);
  if (!result.success) {
    const reason = raw && typeof raw === "object" && !Array.isArray(raw)
      && "reason" in raw ? posOperatorErrorCodeSchema.safeParse(raw.reason) : null;
    return failure(reason?.success ? reason.data : "SERVICE_UNAVAILABLE", requestId);
  }
  const catalog = result.data;
  if((input.configurationVersion===3||input.configurationVersion===4)&&!catalog.pricing)return failure('SERVICE_UNAVAILABLE',requestId);
  if (catalog.organizationId !== principal.organizationId
    || catalog.storeId !== principal.storeId
    || catalog.registerId !== principal.registerId
    || catalog.operatorSessionId !== principal.sessionId) {
    return failure("SERVICE_UNAVAILABLE", requestId);
  }
  if (input.browse && !stationCatalogPageMatches(catalog, input.browse, input.search ?? "")) {
    return failure("SERVICE_UNAVAILABLE", requestId);
  }
  return reply(catalog, 200, requestId);
}
