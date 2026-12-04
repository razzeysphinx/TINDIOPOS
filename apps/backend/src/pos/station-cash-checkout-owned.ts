import { POS_CHECKOUT_UNCONFIRMED_MESSAGE } from "@tindio/contracts/checkout";
import { posOperatorErrorCodeSchema, type PosOperatorErrorCode } from "@tindio/contracts/station-operator";
import {
  posStationCashCheckoutDatabaseSuccessSchema,
  posStationCashCheckoutRequestSchema,
} from "@tindio/contracts/station-checkout";

import { authorizeStationOperator } from "./station-authorize.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

export type StationCashCheckoutDependencies = StationDiscoveryDependencies & {
  signingKeyHex: string | undefined;
  nowMs?: () => number;
  checkout: (args: Record<string, unknown>) => Promise<unknown>;
};

function json(body: unknown, status: number, requestId: string): Response {
  const response = Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
  response.headers.set("x-tindio-request-id", requestId);
  return response;
}
function failure(reason: PosOperatorErrorCode, status: number, requestId: string): Response {
  return json({ ok: false, reason, requestId }, status, requestId);
}
function statusFor(reason: PosOperatorErrorCode): number {
  if (reason === "INVALID_REQUEST") return 400;
  if (reason === "SERVICE_UNAVAILABLE") return 503;
  if (reason === "OPERATOR_LOCKED") return 423;
  if (reason === "SHIFT_CLOSED" || reason === "SHIFT_CONFLICT"
    || reason === "POLICY_CHANGED" || reason === "PERMISSION_CHANGED") return 409;
  return 403;
}
function unconfirmed(requestId: string): Response {
  return json({ ok: false, reason: "SERVICE_UNAVAILABLE",
    message: POS_CHECKOUT_UNCONFIRMED_MESSAGE, retryable: true, requestId }, 503, requestId);
}
function databaseReason(raw: unknown): PosOperatorErrorCode | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !("reason" in raw)) return null;
  const parsed = posOperatorErrorCodeSchema.safeParse(raw.reason);
  return parsed.success ? parsed.data : null;
}

// The database RPC repeats station authorization and commits sale, payment,
// receipt, and stock attribution in one transaction.
export async function handleOwnedStationCashCheckout(
  request: Request, dependencies: StationCashCheckoutDependencies,
): Promise<Response> {
  const requestId = dependencies.createRequestId();
  if (request.method !== "POST") return failure("INVALID_REQUEST", 405, requestId);
  let body: unknown;
  try { body = await request.json(); }
  catch { return failure("INVALID_REQUEST", 400, requestId); }
  const parsed = posStationCashCheckoutRequestSchema.safeParse(body);
  if (!parsed.success) return failure("INVALID_REQUEST", 400, requestId);
  const input = parsed.data;
  const authorization = await authorizeStationOperator(input,
    ["sales.create", "payments.accept",...(input.checkout.pricing?.discountId?["discounts.apply"]:[])], dependencies);
  if (!authorization.ok) {
    return failure(authorization.reason, statusFor(authorization.reason), requestId);
  }
  const { principal } = authorization;
  let raw: unknown;
  try {
    raw = await dependencies.checkout({
      target_organization_id: principal.organizationId,
      target_store_id: principal.storeId,
      target_register_id: principal.registerId,
      target_device_id: principal.deviceId,
      target_secret: input.device.secret,
      target_app_version: input.device.appVersion,
      target_session_id: principal.sessionId,
      target_idempotency_key: input.checkout.idempotencyKey,
      ...(input.checkout.configurationVersion!==undefined?{target_configuration_version:input.checkout.configurationVersion,target_expected_total_minor:input.checkout.expectedTotalMinor}:{}),
      ...((input.checkout.configurationVersion===3||input.checkout.configurationVersion===4)?{target_pricing:input.checkout.pricing}:{}),
      ...(input.checkout.configurationVersion===4?{target_approval_request_id:input.checkout.approvalRequestId??null}:{}),
      target_items: input.checkout.items.map((item) => ({
        product_id: item.productId,
        variant_id: item.variantId,
        quantity: item.quantity,
        ...(input.checkout.configurationVersion!==undefined?{unit_price_minor:item.unitPriceMinor??null,modifier_option_ids:item.modifierOptionIds??[]}:{}),
      })),
      target_cash_method_id: input.checkout.cash.paymentMethodId,
      target_tendered_minor: input.checkout.cash.tenderedMinor,
    });
  } catch { return unconfirmed(requestId); }
  const result = posStationCashCheckoutDatabaseSuccessSchema.safeParse(raw);
  if (!result.success) {
    const reason = databaseReason(raw);
    return reason ? failure(reason, statusFor(reason), requestId)
      : unconfirmed(requestId);
  }
  const sale = result.data;
  if (sale.organizationId !== principal.organizationId
    || sale.storeId !== principal.storeId
    || sale.registerId !== principal.registerId
    || sale.deviceId !== principal.deviceId
    || sale.operatorSessionId !== principal.sessionId
    || sale.operatorKind !== principal.kind
    || sale.employeeId !== principal.employeeId
    || sale.paymentMethodId !== input.checkout.cash.paymentMethodId
    || (input.checkout.configurationVersion!==undefined&&sale.totalMinor!==input.checkout.expectedTotalMinor)
    || sale.totalMinor > input.checkout.cash.tenderedMinor
    || sale.changeMinor !== input.checkout.cash.tenderedMinor - sale.totalMinor) {
    return unconfirmed(requestId);
  }
  return json({ ok: true, saleId: sale.saleId, receiptId: sale.receiptId,
    receiptNumber: sale.receiptNumber, totalMinor: sale.totalMinor,
    changeMinor: sale.changeMinor, wasReplayed: sale.wasReplayed,
    operator: { kind: principal.kind, employeeId: principal.employeeId,
      sessionId: principal.sessionId } }, 200, requestId);
}
