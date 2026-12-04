import "react-native-url-polyfill/auto";

import Constants from "expo-constants";

import type {
  AttendanceEmployeesResult,
  CheckoutSaleActionResult,
  PosDeviceBinding,
  PosDeviceCredential,
  PosDeviceSyncCheckpoint,
  PosDeviceValidationResponse,
  PosBootstrapV2CoreResponse,
  PosCatalogV2Response,
  PosCloseShiftV2Response,
  PosCustomerSearchResponse,
  PosLiveV2Response,
  PosModifiersV2Response,
  PosOpenShiftV2Response,
  PosReceiptDetail,
  PosReceiptListResponse,
  PosReferenceV2Response,
  PosSyncBaselineResponse,
  PosSyncCursorExpiredResponse,
  PosSyncPullResponse,
  PosSyncResnapshotResponse,
  PosSyncPushEvent,
  PosSyncPushResponse,
  TicketActionResult,
  TicketMutationResult,
  TimeClockActionResult,
  ValidateCartStockActionResult,
  ValidateCartStockValues,
  CreateCustomerValues,
  PosCustomerCreationResult,
} from "@tindio/contracts";
import { POS_CHECKOUT_PATH } from "@tindio/contracts/checkout";
import {
  TINDIO_AUTH_PROVIDER_HEADER,
  TINDIO_CLIENT_CAPABILITIES_HEADER,
  TINDIO_CLIENT_VERSION_HEADER,
  TINDIO_CURRENT_AUTH_CLIENT_CAPABILITIES,
  serializeAuthClientCapabilities,
  type AuthClientUpgradeRequiredResponse,
} from "@tindio/contracts/auth-client-compatibility";
import {
  POS_ATTENDANCE_CLOCK_IN_PATH,
  POS_ATTENDANCE_CLOCK_OUT_PATH,
  type ClockInValues,
  type ClockOutValues,
} from "@tindio/contracts/attendance-mutation";
import { POS_CUSTOMER_CREATION_PATH } from "@tindio/contracts/customer-creation";
import { POS_OPEN_TICKET_CANCEL_PATH } from "@tindio/contracts/open-ticket-cancel";
import {
  POS_OPEN_TICKET_MOVE_LINES_PATH,
  type MoveOpenTicketLinesValues,
  type OpenTicketMoveLinesResult,
} from "@tindio/contracts/open-ticket-move-lines";
import {
  POS_OPEN_TICKET_SPLIT_PATH,
  type OpenTicketSplitResult,
} from "@tindio/contracts/open-ticket-split";
import { POS_OPEN_TICKET_SAVE_PATH } from "@tindio/contracts/open-ticket-save";
import {
  POS_OPEN_TICKET_MERGE_PATH,
  type OpenTicketMergeResult,
} from "@tindio/contracts/open-ticket-merge";
import { posRefundPath, type RefundSaleResult } from "@tindio/contracts/refund";
import {
  posTransferReceiptPath,
  type TransferReceiptResult,
} from "@tindio/contracts/transfer-receipt";
import { mobileEnvironment } from "./env";
import {
  observeApiResponseBytes,
  recordApiCall,
} from "../features/performance/performance-metrics";
import { mobileAuth } from "../features/session/auth-provider";
import {
  fetchWithTimeout,
  PosApiRequestTimeoutError,
} from "./request-timeout";

const ORGANIZATION_HEADER = "x-tindio-organization-id";
const STORE_HEADER = "x-tindio-store-id";
const REGISTER_HEADER = "x-tindio-register-id";
const MOBILE_CLIENT_VERSION = Constants.expoConfig?.version ?? "unknown";
const MOBILE_CLIENT_CAPABILITIES = serializeAuthClientCapabilities(
  TINDIO_CURRENT_AUTH_CLIENT_CAPABILITIES,
);

export type BasicActionResult =
  | { ok: true; message: string }
  | { ok: false; message: string };

export type CustomerCreateResult = PosCustomerCreationResult;

export type RefundResult = RefundSaleResult;

export type TransferReceiveResult =
  | { ok: true; message: string; data?: { receiptId?: string; stockRequestId?: string } }
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

export class TindioApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason: string,
    readonly requestId: string | null,
    readonly retryAfterMs: number | null = null,
  ) {
    super(message);
    this.name = "TindioApiError";
  }
}

export class TindioClientUpgradeRequiredError extends TindioApiError {
  constructor(
    message: string,
    readonly requiredCapability: string,
    readonly preservesRecovery: true,
    requestId: string | null,
  ) {
    super(message, 426, "POS_CLIENT_UPGRADE_REQUIRED", requestId);
    this.name = "TindioClientUpgradeRequiredError";
  }
}

export function isClientUpgradeRequired(
  error: unknown,
): error is TindioClientUpgradeRequiredError {
  return error instanceof TindioClientUpgradeRequiredError;
}

function retryAfterMs(response: Response) {
  const value = response.headers.get("retry-after");
  if (!value) return null;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds)
    ? seconds * 1_000
    : Date.parse(value) - Date.now();
  return Number.isFinite(delay) && delay > 0
    ? Math.min(300_000, Math.round(delay))
    : null;
}

export function isExplicitAuthorizationDenial(error: unknown) {
  return (
    error instanceof TindioApiError
    && (error.status === 401 || error.status === 403)
  );
}

function responseFailureReason(payload: unknown, status: number) {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const value = payload as Record<string, unknown>;
    if (typeof value.reason === "string" && value.reason.length <= 120) return value.reason;
    if (typeof value.code === "string" && value.code.length <= 120) return value.code;
  }
  return `HTTP_${status}`;
}

function responseFailureMessage(reason: string, status: number) {
  if (reason === "AUTH_REQUIRED" || reason === "AUTH_INVALID" || reason === "AUTH_INVALID_OR_UNAVAILABLE") {
    return "Your sign-in could not be verified.";
  }
  if (reason === "ORGANIZATION_FORBIDDEN" || reason === "ORGANIZATION_INACTIVE") {
    return "This business is not available to your account.";
  }
  if (reason === "DATABASE_UNAVAILABLE" || reason === "INVALID_CORE_RESPONSE" || reason === "INVALID_BUSINESS_CONTEXT") {
    return "The register service is temporarily unavailable.";
  }
  if (status === 403) return "Your account is not authorized to use this register.";
  if (status === 401) return "Sign in again to continue.";
  if (status >= 500) return "TINDIO could not reach the register service.";
  return `TINDIO request failed (${status}).`;
}

const endpoint = (pathname: string) =>
  new URL(pathname, `${mobileEnvironment.tindioApiUrl}/`).toString();

async function token(refresh: boolean) {
  const result = refresh
    ? await mobileAuth.refreshSession()
    : await mobileAuth.getSession();

  if (!result.ok || !result.value) {
    throw new TindioApiError("Sign in is required.", 401, "AUTH_REQUIRED", null);
  }

  return result.value.accessToken;
}

export async function requestPosV2Raw(
  pathname: string,
  {
    organizationId,
    init = {},
  }: {
    organizationId?: string;
    init?: RequestInit;
  } = {},
) {
  const startedAt = Date.now();
  let retried = false;

  try {
    const headers = new Headers({
      Accept: "application/json",
      Authorization: `Bearer ${await token(false)}`,
      [TINDIO_CLIENT_VERSION_HEADER]: MOBILE_CLIENT_VERSION,
      [TINDIO_CLIENT_CAPABILITIES_HEADER]: MOBILE_CLIENT_CAPABILITIES,
      [TINDIO_AUTH_PROVIDER_HEADER]: mobileAuth.provider,
    });

    if (organizationId) headers.set(ORGANIZATION_HEADER, organizationId);

    for (const [key, value] of new Headers(init.headers).entries()) {
      headers.set(key, value);
    }

    let response = await fetchWithTimeout(fetch, endpoint(pathname), {
      ...init,
      method: init.method ?? "GET",
      headers,
    });

    if (response.status === 401) {
      retried = true;
      headers.set("Authorization", `Bearer ${await token(true)}`);
      response = await fetchWithTimeout(fetch, endpoint(pathname), {
        ...init,
        method: init.method ?? "GET",
        headers,
      });
    }

    recordApiCall({
      durationMs: Date.now() - startedAt,
      responseBytes: observeApiResponseBytes(response),
      retried,
      failed: !response.ok,
    });
    return response;
  } catch (error) {
    recordApiCall({ durationMs: Date.now() - startedAt, responseBytes: 0, retried, failed: true });
    if (error instanceof PosApiRequestTimeoutError) {
      throw new TindioApiError(
        error.message,
        0,
        "REQUEST_TIMEOUT",
        null,
      );
    }
    throw error;
  }
}

async function request(
  pathname: string,
  options: {
    organizationId?: string;
    init?: RequestInit;
  } = {},
) {
  const response = await requestPosV2Raw(pathname, options);

  if (!response.ok) {
    const payload = await response.clone().json().catch(() => null) as unknown;
    if (response.status === 426) {
      const upgrade = payload as AuthClientUpgradeRequiredResponse | null;
      if (upgrade?.code === "POS_CLIENT_UPGRADE_REQUIRED" && upgrade.preservesRecovery) {
        throw new TindioClientUpgradeRequiredError(
          upgrade.message,
          upgrade.requiredCapability,
          true,
          response.headers.get("x-tindio-request-id"),
        );
      }
    }

    const reason = responseFailureReason(payload, response.status);

    throw new TindioApiError(
      responseFailureMessage(reason, response.status),
      response.status,
      reason,
      response.headers.get("x-tindio-request-id"),
      retryAfterMs(response),
    );
  }

  return response;
}

const jsonPost = (input: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(input),
});

export async function fetchPosV2Core(organizationId?: string) {
  return (await request("/api/pos/v2/bootstrap", { organizationId }))
    .json() as Promise<PosBootstrapV2CoreResponse>;
}

export async function enrollPosV2Device(
  organizationId: string,
  input: PosDeviceCredential & {
    storeId: string;
    registerId: string;
    name: string;
  },
) {
  return (await request("/api/pos/v2/device/enroll", {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<{ ok: true; device: PosDeviceBinding }>;
}

export async function validatePosV2Device(
  organizationId: string,
  credential: PosDeviceCredential,
) {
  return (await request("/api/pos/v2/device", {
    organizationId,
    init: jsonPost({ organizationId, device: credential }),
  })).json() as Promise<PosDeviceValidationResponse>;
}

export async function fetchPosV2DeviceCheckpoint(
  organizationId: string,
  credential: PosDeviceCredential,
) {
  return (await request("/api/pos/v2/sync/checkpoint", {
    organizationId,
    init: jsonPost({ organizationId, device: credential }),
  })).json() as Promise<
    | { ok: true; checkpoint: PosDeviceSyncCheckpoint }
    | { ok: false; message: string }
  >;
}

export async function fetchPosV2SyncBaseline(
  organizationId: string,
  device: PosDeviceCredential,
) {
  return (await request("/api/pos/v2/sync/baseline", {
    organizationId,
    init: jsonPost({ organizationId, device }),
  })).json() as Promise<PosSyncBaselineResponse>;
}

export async function pushPosV2SyncBatch(
  organizationId: string,
  device: PosDeviceCredential,
  events: PosSyncPushEvent[],
  signal?: AbortSignal,
) {
  return (await request("/api/pos/v2/sync/push", {
    organizationId,
    init: { ...jsonPost({ organizationId, device, events }), signal },
  })).json() as Promise<PosSyncPushResponse>;
}

export async function pullPosV2Delta(
  organizationId: string,
  device: PosDeviceCredential,
  cursor: number,
  limit = 100,
) {
  const response = await requestPosV2Raw("/api/pos/v2/sync/pull", {
    organizationId,
    init: jsonPost({ organizationId, device, cursor, limit }),
  });
  if (response.status === 409) {
    const expired = await response.json().catch(() => null) as PosSyncCursorExpiredResponse | null;
    if (expired?.ok === false && expired.code === "SYNC_CURSOR_EXPIRED") return expired;
  }
  if (!response.ok) {
    throw new TindioApiError(`HTTP_${response.status}`, response.status, `HTTP_${response.status}`, response.headers.get("x-tindio-request-id"), retryAfterMs(response));
  }
  return response.json() as Promise<PosSyncPullResponse>;
}

export async function fetchPosV2SyncResnapshot(
  organizationId: string,
  device: PosDeviceCredential,
) {
  return (await request("/api/pos/v2/sync/resnapshot", {
    organizationId,
    init: jsonPost({ organizationId, device }),
  })).json() as Promise<PosSyncResnapshotResponse>;
}

export async function fetchPosV2Live(
  organizationId: string,
  binding: PosDeviceBinding,
) {
  return (await request("/api/pos/v2/live", {
    organizationId,
    init: {
      headers: {
        [STORE_HEADER]: binding.storeId,
        [REGISTER_HEADER]: binding.registerId,
      },
    },
  })).json() as Promise<PosLiveV2Response>;
}

export async function openPosV2Shift(
  organizationId: string,
  binding: PosDeviceBinding,
  credential: PosDeviceCredential,
  input: {
    openingCash: string;
    openingNote?: string;
  },
) {
  return (await request("/api/pos/v2/shifts/open", {
    organizationId,
    init: jsonPost({
      storeId: binding.storeId,
      registerId: binding.registerId,
      ...input,
      device: credential,
    }),
  })).json() as Promise<PosOpenShiftV2Response>;
}

export async function closePosV2Shift(
  organizationId: string,
  credential: PosDeviceCredential,
  input: {
    shiftId: string;
    countedCash: string;
    closingNote?: string;
    localHighWater: number;
    finalizationToken: string;
  },
) {
  return (await request("/api/pos/v2/shifts/close", {
    organizationId,
    init: jsonPost({ ...input, device: credential }),
  })).json() as Promise<PosCloseShiftV2Response>;
}

export async function acquirePosV2ShiftCustody(
  organizationId: string,
  credential: PosDeviceCredential,
  shiftId: string,
) {
  return (await request("/api/pos/v2/shifts/custody", {
    organizationId,
    init: jsonPost({ shiftId, device: credential }),
  })).json() as Promise<
    | { ok: true; deviceId: string; shiftId: string; state: "ACTIVE" }
    | { ok: false; message: string }
  >;
}

export async function recordPosV2CashMovement(
  organizationId: string,
  input: {
    shiftId: string;
    movementType: "PAY_IN" | "PAY_OUT";
    amount: string;
    reason: string;
    idempotencyKey: string;
    approvalRequestId?: string | null;
  },
) {
  return (await request("/api/pos/v2/shifts/cash-movement", {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<PosCloseShiftV2Response>;
}

export async function fetchPosV2Reference(organizationId: string) {
  return (await request("/api/pos/v2/reference", { organizationId }))
    .json() as Promise<PosReferenceV2Response>;
}

export async function fetchPosV2CatalogPage(
  organizationId: string,
  storeId: string,
  options: {
    offset?: number;
    limit?: number;
    query?: string;
    category?: string;
  } = {},
) {
  const params = new URLSearchParams({
    store: storeId,
    offset: String(options.offset ?? 0),
    limit: String(options.limit ?? 24),
  });

  if (options.query) params.set("query", options.query);
  if (options.category) params.set("category", options.category);

  return (await request(`/api/pos/v2/catalog?${params.toString()}`, {
    organizationId,
  })).json() as Promise<PosCatalogV2Response>;
}

export async function fetchPosV2Customers(
  organizationId: string,
  storeId: string,
  query = "",
) {
  const params = new URLSearchParams({ store: storeId });
  if (query) params.set("q", query);

  return (await request(`/api/pos/v2/customers?${params.toString()}`, {
    organizationId,
  })).json() as Promise<PosCustomerSearchResponse>;
}

export async function searchPosV2Customers(
  organizationId: string,
  storeId: string,
  query = "",
) {
  return fetchPosV2Customers(organizationId, storeId, query);
}

export async function createPosV2Customer(
  organizationId: string,
  input: CreateCustomerValues,
) {
  return (await request(POS_CUSTOMER_CREATION_PATH, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<CustomerCreateResult>;
}

export async function fetchPosV2Receipts(
  organizationId: string,
  options: {
    query?: string;
    before?: number;
  } = {},
) {
  const params = new URLSearchParams();

  if (options.query) params.set("q", options.query);
  if (options.before) params.set("before", String(options.before));

  return (await request(`/api/pos/v2/receipts?${params.toString()}`, {
    organizationId,
  })).json() as Promise<PosReceiptListResponse>;
}

export async function fetchPosV2ReceiptDetail(
  organizationId: string,
  receiptId: string,
) {
  return (await request(`/api/pos/v2/receipts/${receiptId}`, {
    organizationId,
  })).json() as Promise<PosReceiptDetail>;
}

export async function deliverPosV2Receipt(
  organizationId: string,
  receiptId: string,
  input: {
    receiptId: string;
    recipient: string;
    idempotencyKey: string;
  },
) {
  return (await request(`/api/pos/v2/receipts/${receiptId}/delivery`, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<BasicActionResult>;
}

export async function refundPosV2Receipt(
  organizationId: string,
  receiptId: string,
  input: {
    receiptId: string;
    approvalRequestId?:string|null;
    paymentMethodId: string | null;
    idempotencyKey: string;
    reason: string;
    referenceNumber: string;
    items: Array<{
      saleItemId: string;
      quantity: number;
      returnToStock: boolean;
    }>;
  },
) {
  return (await request(posRefundPath(receiptId), {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<RefundResult>;
}

export async function fetchPosV2Modifiers(
  organizationId: string,
  storeId: string,
  productId: string,
) {
  const params = new URLSearchParams({
    store: storeId,
    product: productId,
  });

  return (await request(`/api/pos/v2/modifiers?${params.toString()}`, {
    organizationId,
  })).json() as Promise<PosModifiersV2Response>;
}

export async function validatePosV2CartStock(
  organizationId: string,
  input: ValidateCartStockValues,
) {
  return (await request("/api/pos/v2/cart/validate-stock", {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<ValidateCartStockActionResult>;
}

export async function checkoutPosV2(
  organizationId: string,
  input: unknown,
) {
  return (await request(POS_CHECKOUT_PATH, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<CheckoutSaleActionResult>;
}

export async function fetchPosV2AttendanceEmployees(
  organizationId: string,
  storeId: string,
) {
  return (await request(
    `/api/pos/v2/attendance/employees?store=${encodeURIComponent(storeId)}`,
    { organizationId },
  )).json() as Promise<AttendanceEmployeesResult>;
}

export async function clockInPosV2Employee(
  organizationId: string,
  input: ClockInValues,
) {
  return (await request(POS_ATTENDANCE_CLOCK_IN_PATH, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<TimeClockActionResult>;
}

export async function clockOutPosV2Employee(
  organizationId: string,
  input: ClockOutValues,
) {
  return (await request(POS_ATTENDANCE_CLOCK_OUT_PATH, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<TimeClockActionResult>;
}

export async function savePosV2Ticket(
  organizationId: string,
  input: unknown,
) {
  return (await request(POS_OPEN_TICKET_SAVE_PATH, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<TicketActionResult>;
}

export async function cancelPosV2Ticket(
  organizationId: string,
  input: unknown,
) {
  return (await request(POS_OPEN_TICKET_CANCEL_PATH, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<TicketMutationResult>;
}

export async function splitPosV2Ticket(
  organizationId: string,
  input: unknown,
) {
  return (await request(POS_OPEN_TICKET_SPLIT_PATH, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<OpenTicketSplitResult>;
}

export async function mergePosV2Ticket(
  organizationId: string,
  input: unknown,
) {
  return (await request(POS_OPEN_TICKET_MERGE_PATH, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<OpenTicketMergeResult>;
}

export async function movePosV2TicketLines(
  organizationId: string,
  input: MoveOpenTicketLinesValues,
) {
  return (await request(POS_OPEN_TICKET_MOVE_LINES_PATH, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<OpenTicketMoveLinesResult>;
}

export async function receivePosV2Transfer(
  organizationId: string,
  transferId: string,
  input: unknown,
) {
  return (await request(posTransferReceiptPath(transferId), {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<TransferReceiptResult>;
}

export async function receivePosV2StockRequest(
  organizationId: string,
  stockRequestId: string,
  input: unknown,
) {
  return (await request(`/api/pos/v2/stock-requests/${stockRequestId}/receive`, {
    organizationId,
    init: jsonPost(input),
  })).json() as Promise<TransferReceiveResult>;
}

export async function reportPosV2SyncTelemetry(
  organizationId: string,
  input: {
    device: PosDeviceCredential;
    employeeId: string;
    employeeName: string;
    connectionMode:
      | "CLOUD_ONLINE"
      | "STORE_LOCAL"
      | "DEVICE_ISOLATED"
      | "RECOVERING"
      | "SYNC_REVIEW";
    lastSuccessfulSyncAt: string | null;
    deviceCheckpoint: number;
    serverCheckpoint: number;
    queueDepth: number;
    conflictCount: number;
    failedCount: number;
    offlineSince: string | null;
    crashCount: number;
    crashWindowStartedAt: string | null;
    lastCrashAt: string | null;
    anrCount: number;
    lastAnrAt: string | null;
    apiAverageLatencyMs: number;
    apiMaxLatencyMs: number;
    apiFailureCount: number;
    syncAverageLatencyMs: number;
    syncMaxLatencyMs: number;
    localDatabaseHealth: "HEALTHY" | "CHECK_REQUIRED" | "UNAVAILABLE" | "UNKNOWN";
    localSchemaVersion: number;
  },
) {
  return (
    await request(
      "/api/pos/v2/sync/telemetry",
      {
        organizationId,
        init: jsonPost({
          organizationId,
          ...input,
        }),
      },
    )
  ).json() as Promise<{
    ok: true;
    deviceId: string;
    heartbeatAt: string;
  }>;
}
