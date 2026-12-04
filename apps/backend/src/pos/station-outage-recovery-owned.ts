import { stationOutageRecoveryRequestSchema, stationOutageRecoverySchema } from "@tindio/contracts/station-outage";
import { authorizeStationOperator } from "./station-authorize.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

export async function handleOwnedStationOutageRecovery(request: Request,
  d: StationDiscoveryDependencies & { enabled: boolean; signingKeyHex: string | undefined; nowMs?: () => number }) {
  const requestId = d.createRequestId();
  const reply = (body: object, status: number) => Response.json(body, { status,
    headers: { "cache-control": "private, no-store", "x-tindio-request-id": requestId } });
  const fail = (reason: string, status = 503) => reply({ ok: false, reason, requestId }, status);
  if (!d.enabled) return fail("SERVICE_UNAVAILABLE");
  if (request.method !== "POST") return fail("INVALID_REQUEST", 405);
  let raw: unknown;try { raw = await request.json(); } catch { return fail("INVALID_REQUEST",400); }
  const input = stationOutageRecoveryRequestSchema.safeParse(raw);
  if (!input.success) return fail("INVALID_REQUEST",400);
  const auth = await authorizeStationOperator(input.data,["sales.create","payments.accept"],d);
  if (!auth.ok) return fail(auth.reason,auth.reason === "SERVICE_UNAVAILABLE" ? 503 : 403);
  const p = auth.principal;
  if (p.kind !== "INDIVIDUAL_OPERATOR") return fail("OPERATOR_UNAUTHORIZED",403);
  try {
    const result = await d.rpc("get_pos_station_outage_recovery_v1",{
      target_organization_id:p.organizationId,target_device_id:p.deviceId,
      target_secret:input.data.device.secret,target_app_version:input.data.device.appVersion,target_session_id:p.sessionId,
      target_permit_id:input.data.permitId ?? null,
    });
    const parsed = stationOutageRecoverySchema.safeParse(result);
    if (!parsed.success) {
      const reason=result&&typeof result==='object'&&'reason' in result?String(result.reason):'';
      return reason==='OUTAGE_UNRESOLVED'||reason==='OPERATOR_UNAUTHORIZED'?fail(reason,409):fail("SERVICE_UNAVAILABLE");
    }
    const permit = parsed.data.permit;
    if ((input.data.permitId && permit?.permitId !== input.data.permitId) || (permit && (permit.organizationId !== p.organizationId || permit.deviceId !== p.deviceId
      || permit.storeId !== p.storeId || permit.registerId !== p.registerId || permit.employeeId !== p.employeeId))) return fail("OUTAGE_UNRESOLVED",409);
    return reply(parsed.data,200);
  } catch { return fail("SERVICE_UNAVAILABLE"); }
}
