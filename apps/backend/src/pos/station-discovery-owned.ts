import {
  posOperatorErrorCodeSchema,
  posOperatorListSuccessSchema,
  posStationBootstrapSuccessSchema,
  posStationOperatorListRequestSchema,
  posStationRequestSchema,
  type PosOperatorErrorCode,
  type PosStationRequest,
} from "@tindio/contracts/station-operator";

export type StationDiscoveryAction = "bootstrap" | "operators";
export type StationRpcName =
  | "get_pos_station_outage_recovery_v1"
  | "replay_pos_station_outage_sale_v1"
  | "close_pos_station_outage_permit_v1"
  | "issue_pos_station_outage_permit_v1"
  | "get_pos_station_offline_workspace_v1"
  | "get_pos_station_bootstrap_v1"
  | "list_pos_station_operators_v1"
  | "unlock_pos_station_pin_v1"
  | "unlock_pos_station_employee_v1"
  | "unlock_pos_station_shared_v1"
  | "validate_pos_operator_session_v1"
  | "end_pos_operator_session_v1"
  | "prepare_pos_station_offline_manifest_v1"
  | "revalidate_pos_station_offline_manifest_v1"
  | "replay_pos_station_offline_cash_sale_v1"
  | "replay_pos_station_offline_cash_sale_v2";
export type StationDiscoveryDependencies = {
  createRequestId: () => string;
  rpc: (name: StationRpcName, args: Record<string, unknown>) => Promise<unknown>;
};

function json(body: unknown, status: number, requestId: string): Response {
  const response = Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
  response.headers.set("x-tindio-request-id", requestId);
  return response;
}
function failure(reason: PosOperatorErrorCode, status: number, requestId: string): Response {
  return json({ ok: false, reason, requestId }, status, requestId);
}
function resultReason(value: unknown): PosOperatorErrorCode | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || !("reason" in value)) return null;
  const parsed = posOperatorErrorCodeSchema.safeParse(value.reason);
  return parsed.success ? parsed.data : null;
}
function args(input: PosStationRequest): Record<string, unknown> {
  return {
    target_organization_id: input.organizationId,
    target_device_id: input.device.deviceId,
    target_secret: input.device.secret,
    target_app_version: input.device.appVersion,
  };
}

export async function handleOwnedStationDiscovery(
  request: Request,
  action: StationDiscoveryAction,
  dependencies: StationDiscoveryDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return failure("INVALID_REQUEST", 405, requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return failure("INVALID_REQUEST", 400, requestId); }
  const parsed = action === "operators"
    ? posStationOperatorListRequestSchema.safeParse(body)
    : posStationRequestSchema.safeParse(body);
  if (!parsed.success) return failure("INVALID_REQUEST", 400, requestId);
  try {
    const result = await dependencies.rpc(
      action === "bootstrap" ? "get_pos_station_bootstrap_v1" : "list_pos_station_operators_v1",
      action === "operators" ? {
        ...args(parsed.data), target_search: "search" in parsed.data ? parsed.data.search ?? "" : "",
      } : args(parsed.data),
    );
    const success = action === "bootstrap"
      ? posStationBootstrapSuccessSchema.safeParse(result)
      : posOperatorListSuccessSchema.safeParse(result);
    if (success.success) {
      if ("organizationId" in success.data && (
        success.data.organizationId !== parsed.data.organizationId
        || success.data.deviceId !== parsed.data.device.deviceId
      )) return failure("SERVICE_UNAVAILABLE", 503, requestId);
      return json(success.data, 200, requestId);
    }
    const reason = resultReason(result);
    if (!reason) return failure("SERVICE_UNAVAILABLE", 503, requestId);
    const status = reason === "INVALID_REQUEST" ? 400
      : reason === "OPERATOR_LOCKED" || reason === "ACCESS_MODE_MISMATCH" ? 409 : 403;
    return failure(reason, status, requestId);
  } catch {
    return failure("SERVICE_UNAVAILABLE", 503, requestId);
  }
}
