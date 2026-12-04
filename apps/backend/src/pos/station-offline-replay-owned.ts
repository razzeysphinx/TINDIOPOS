import {
  posOfflineCashReplayRequestSchema,
  posOfflineCashReplaySuccessSchema,
} from "@tindio/contracts/station-offline";

import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

function json(body: unknown, status: number, requestId: string) {
  const response = Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
  response.headers.set("x-tindio-request-id", requestId);
  return response;
}

export async function handleOwnedStationOfflineCashReplay(
  request: Request,
  dependencies: StationDiscoveryDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 405, requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId); }
  const parsed = posOfflineCashReplayRequestSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, reason: "INVALID_REQUEST", requestId }, 400, requestId);
  const { organizationId, device, event } = parsed.data;
  const operator = event.operator;
  if(event.checkout.cash.tenderedMinor<event.expectedTotalMinor)return json({ok:false,reason:"INVALID_REQUEST",requestId},400,requestId);
  try {
    const result = await dependencies.rpc("replay_pos_station_offline_cash_sale_v2", {
      target_organization_id: organizationId,
      target_device_id: device.deviceId,
      target_secret: device.secret,
      target_app_version: device.appVersion,
      target_event_id: event.eventId,
      target_device_sequence: event.deviceSequence,
      target_local_receipt_reference: event.localReceiptReference,
      target_local_created_at: event.createdAt,
      target_shift_id: event.shiftId,
      target_manifest_id: operator.manifestId,
      target_verifier_id: operator.verifierId,
      target_employee_id: operator.employeeId,
      target_policy_version: operator.policyVersion,
      target_permission_version: operator.permissionVersion,
      target_revocation_checkpoint: operator.revocationCheckpoint,
      target_trusted_time_sec: operator.trustedTimeSec,
      target_trusted_sequence: operator.trustedSequence,
      target_idempotency_key: event.checkout.idempotencyKey,
      target_items: event.checkout.items.map((item) => ({
        product_id: item.productId, variant_id: item.variantId, quantity: item.quantity,
      })),
      target_cash_method_id: event.checkout.cash.paymentMethodId,
      target_tendered_minor: event.checkout.cash.tenderedMinor,
      target_expected_total_minor:event.expectedTotalMinor,target_currency_code:event.currencyCode,
    });
    const success = posOfflineCashReplaySuccessSchema.safeParse(result);
    if (success.success && success.data.eventId === event.eventId
      && success.data.deviceSequence === event.deviceSequence
      && success.data.employeeId === operator.employeeId
      &&success.data.totalMinor===event.expectedTotalMinor&&success.data.currencyCode===event.currencyCode&&success.data.tenderedMinor===event.checkout.cash.tenderedMinor&&success.data.changeMinor===event.checkout.cash.tenderedMinor-event.expectedTotalMinor) return json(success.data, 200, requestId);
    const reason = result && typeof result === "object" && "reason" in result
      && typeof result.reason === "string" ? result.reason : "SERVICE_UNAVAILABLE";
    const retryable = reason === "SERVICE_UNAVAILABLE";
    return json({ ok: false, reason, eventId: event.eventId, requestId }, retryable ? 503 : 409, requestId);
  } catch {
    return json({ ok: false, reason: "SERVICE_UNAVAILABLE", eventId: event.eventId, requestId }, 503, requestId);
  }
}
