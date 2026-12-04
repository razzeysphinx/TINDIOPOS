import {
  stationOutageReplayRequestSchema, stationOutageReplaySuccessSchema,
  stationOutageCloseRequestSchema, stationOutageCloseSuccessSchema,
} from "@tindio/contracts/station-outage";
import { authorizeStationOperator } from "./station-authorize.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

type Dependencies = StationDiscoveryDependencies & { enabled: boolean; signingKeyHex: string | undefined; nowMs?: () => number };
const denials = new Set(["INVALID_REQUEST", "STATION_REVOKED", "STATION_BINDING_INVALID",
  "STATION_UNAUTHORIZED", "DEVICE_UNAUTHORIZED", "PERMIT_NOT_FOUND", "PERMIT_CLOSED",
  "OUTAGE_EVIDENCE_MISMATCH", "OUTAGE_LIMIT_EXCEEDED", "REPLAY_IDENTITY_CONFLICT",
  "SEQUENCE_GAP", "SEQUENCE_CONFLICT", "REVIEW_REQUIRED", "OUTAGE_UNRESOLVED", "OUTAGE_STILL_ACTIVE"]);

export async function handleOwnedStationOutageReplay(
  request: Request, d: Dependencies, action: "replay" | "close" = "replay",
): Promise<Response> {
  const requestId = d.createRequestId();
  const reply = (body: object, status: number) => Response.json(body, { status,
    headers: { "cache-control": "private, no-store", "x-tindio-request-id": requestId } });
  const fail = (reason: string, status = 503) => reply({ ok: false, reason, requestId }, status);
  // Delivery remains possible when issuance is disabled; it has its own gate.
  if (!d.enabled) return fail("SERVICE_UNAVAILABLE");
  if (request.method !== "POST") return fail("INVALID_REQUEST", 405);
  let raw: unknown;
  try { raw = await request.json(); } catch { return fail("INVALID_REQUEST", 400); }
  try {
    let result: unknown;
    if (action === "close") {
      const parsed = stationOutageCloseRequestSchema.safeParse(raw);
      if (!parsed.success) return fail("INVALID_REQUEST", 400);
      const input = parsed.data;
      const auth = await authorizeStationOperator(input, ["sales.create", "payments.accept"], d);
      if (!auth.ok) return fail(auth.reason, auth.reason === "SERVICE_UNAVAILABLE" ? 503 : 403);
      if (auth.principal.kind !== "INDIVIDUAL_OPERATOR") return fail("OPERATOR_UNAUTHORIZED", 403);
      result = await d.rpc("close_pos_station_outage_permit_v1", {
        target_organization_id: input.organizationId, target_device_id: input.device.deviceId,
        target_secret: input.device.secret, target_app_version: input.device.appVersion,
        target_session_id: auth.principal.sessionId, target_permit_id: input.permitId,
        target_events: input.acceptedEvents, target_total_minor: input.acceptedTotalMinor,
      });
      const success = stationOutageCloseSuccessSchema.safeParse(result);
      if (success.success && success.data.permitId === input.permitId
        && success.data.acceptedSales === input.acceptedEvents.length
        && success.data.acceptedTotalMinor === input.acceptedTotalMinor) return reply(success.data, 200);
    } else {
      const parsed = stationOutageReplayRequestSchema.safeParse(raw);
      if (!parsed.success) return fail("INVALID_REQUEST", 400);
      const input = parsed.data;
      result = await d.rpc("replay_pos_station_outage_sale_v1", {
        target_organization_id: input.organizationId, target_device_id: input.device.deviceId,
        target_secret: input.device.secret, target_app_version: input.device.appVersion,
        target_event: input.event,
      });
      const success = stationOutageReplaySuccessSchema.safeParse(result), event = input.event;
      if (success.success && success.data.eventId === event.eventId
        && success.data.permitId === event.permitId && success.data.deviceSequence === event.deviceSequence
        && success.data.serverCheckpoint >= event.deviceSequence && success.data.employeeId === event.employeeId
        && success.data.totalMinor === event.expectedTotalMinor && success.data.currencyCode === event.currencyCode
        && success.data.tenderedMinor === event.checkout.cash.tenderedMinor
        && success.data.changeMinor === event.checkout.cash.tenderedMinor - event.expectedTotalMinor) return reply(success.data, 200);
    }
    const reason = result && typeof result === "object" && "reason" in result ? String(result.reason) : "SERVICE_UNAVAILABLE";
    return denials.has(reason) ? fail(reason, 409) : fail("SERVICE_UNAVAILABLE");
  } catch { return fail("SERVICE_UNAVAILABLE"); }
}
