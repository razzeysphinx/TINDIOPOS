import {
  POS_OPERATOR_PROTOCOL_VERSION,
  POS_STATION_BOOTSTRAP_PATH,
  POS_STATION_OPERATORS_PATH,
  POS_STATION_EMPLOYEE_UNLOCK_PATH,
  POS_STATION_SHARED_UNLOCK_PATH,
  POS_STATION_OPERATOR_REFRESH_PATH,
  POS_STATION_OPERATOR_LOCK_PATH,
  POS_STATION_OFFLINE_MANIFEST_PATH,
  posOperatorListSuccessSchema,
  posStationBootstrapSuccessSchema,
  type PosOperatorAttribution,
  type PosOperatorErrorCode,
  type PosStationPolicy,
} from "@tindio/contracts/station-operator";
import {
  POS_STATION_OFFLINE_MANIFEST_REVALIDATE_PATH,
  posOfflineManifestRevalidateSuccessSchema,
  posOfflineManifestSuccessSchema,
  POS_STATION_OFFLINE_CASH_REPLAY_PATH,
  posOfflineCashReplaySuccessSchema,
  type PosOfflineCashReplayRequest,
} from "@tindio/contracts/station-offline";
import type { MobileDeviceIdentity } from "../device/device-store";
import { mobileEnvironment } from "../../lib/env";
import { fetchWithTimeout } from "../../lib/request-timeout";
import { POS_STATION_CASH_CATALOG_PATH, posStationCashCatalogSuccessSchema } from "@tindio/contracts/station-cash-catalog";
import { POS_STATION_CASH_CHECKOUT_PATH, posStationCashCheckoutSuccessSchema,
  type PosStationCashCheckoutRequest } from "@tindio/contracts/station-checkout";
import { POS_STATION_CASH_CHECKOUT_OUTCOME_PATH,
  posStationCashCheckoutOutcomeSuccessSchema } from "@tindio/contracts/station-checkout-outcome";
import { POS_STATION_SHIFT_STATUS_PATH, POS_STATION_SHIFT_OPEN_PATH,
  posStationShiftStatusSuccessSchema, posStationShiftOpenSuccessSchema } from "@tindio/contracts/station-shift";

export type StationBootstrap = {
  organizationId: string;
  storeId: string;
  registerId: string;
  deviceId: string;
  deviceName: string;
  policy: PosStationPolicy;
};
export type StationGrant = {
  grant: string;
  sessionId: string;
  expiresAt: string;
  operator: PosOperatorAttribution;
  policyVersion: number;
};

const errorMessages: Partial<Record<PosOperatorErrorCode, string>> = {
  STATION_NOT_ENROLLED: "This station is not enrolled. Ask a manager to prepare it.",
  STATION_REVOKED: "This station was revoked. Ask a manager to enroll it again.",
  STATION_BINDING_INVALID: "This station's location binding changed. Ask a manager for help.",
  PIN_INVALID: "Incorrect PIN. Try again.",
  PIN_LOCKED: "Too many attempts. Ask a manager for help.",
  PIN_NOT_SET: "This employee needs a PIN before using the register.",
  OPERATOR_LOCKED: "This register is locked. Try unlocking again.",
  ACCESS_MODE_MISMATCH: "The access policy changed. Refresh this station.",
  GRANT_EXPIRED: "The operator session expired. Unlock again.",
  GRANT_REVOKED: "The operator session was revoked. Unlock again.",
  POLICY_CHANGED: "The access policy changed. Unlock again.",
  PERMISSION_CHANGED: "The operator's permissions changed. Unlock again.",
  OPERATOR_UNAUTHORIZED: "This operator does not have permission for that station action.",
  SHIFT_CLOSED: "Open a register shift before checkout.",
  SHIFT_CONFLICT: "The register shift changed. Refresh the cashier before continuing.",
  SERVICE_UNAVAILABLE: "The station service is unavailable. Saved transactions remain on this device.",
};

export class StationApiError extends Error {
  constructor(readonly reason: PosOperatorErrorCode | "NETWORK_UNAVAILABLE" | string,
    message?: string, readonly status?: number) {
    super(message ?? errorMessages[reason as PosOperatorErrorCode] ?? "Station access is unavailable.");
    this.name = "StationApiError";
  }
}

async function post<T>(path: string, identity: MobileDeviceIdentity, extra: Record<string, unknown> = {}): Promise<T> {
  const url = new URL(path, `${mobileEnvironment.tindioApiUrl}/`).toString();
  let response: Response;
  try {
    response = await fetchWithTimeout(fetch, url, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        protocolVersion: POS_OPERATOR_PROTOCOL_VERSION,
        organizationId: identity.organizationId,
        device: identity.credential,
        ...extra,
      }),
    });
  } catch {
    throw new StationApiError("NETWORK_UNAVAILABLE", "The station request could not be confirmed. Check the connection; saved work remains on this device.");
  }
  let body: { ok?: boolean; reason?: PosOperatorErrorCode } & Record<string, unknown>;
  try { body = await response.json(); }
  catch { throw new StationApiError("SERVICE_UNAVAILABLE"); }
  if (!response.ok || body.ok !== true) {
    throw new StationApiError(body.reason ?? "SERVICE_UNAVAILABLE", undefined, response.status);
  }
  return body as T;
}

export async function bootstrapStation(identity: MobileDeviceIdentity) {
  const raw = await post<unknown>(POS_STATION_BOOTSTRAP_PATH, identity);
  const parsed = posStationBootstrapSuccessSchema.safeParse(raw);
  if (!parsed.success) throw new StationApiError("SERVICE_UNAVAILABLE");
  const result = parsed.data;
  if (result.organizationId !== identity.organizationId || result.deviceId !== identity.credential.deviceId
    || (identity.binding && (result.storeId !== identity.binding.storeId
      || result.registerId !== identity.binding.registerId))) {
    throw new StationApiError("STATION_BINDING_INVALID");
  }
  return result;
}
export async function listStationOperators(identity: MobileDeviceIdentity, search = "") {
  const raw = await post<unknown>(POS_STATION_OPERATORS_PATH, identity, { search });
  const parsed = posOperatorListSuccessSchema.safeParse(raw);
  if (!parsed.success) throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data.operators;
}
function grantResponse(value: unknown): StationGrant {
  if (!value || typeof value !== "object") throw new StationApiError("SERVICE_UNAVAILABLE");
  const response = value as Partial<StationGrant>;
  const expiresAtMs = typeof response.expiresAt === "string" ? Date.parse(response.expiresAt) : NaN;
  if (typeof response.grant !== "string" || !response.grant
    || typeof response.sessionId !== "string" || !response.sessionId
    || !Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()
    || !Number.isSafeInteger(response.policyVersion) || !response.operator
    || !["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR"].includes(response.operator.kind)
    || typeof response.operator.displayName !== "string" || !response.operator.displayName) {
    throw new StationApiError("SERVICE_UNAVAILABLE");
  }
  if (response.operator.kind === "INDIVIDUAL_OPERATOR" && !response.operator.employeeId) {
    throw new StationApiError("SERVICE_UNAVAILABLE");
  }
  if (response.operator.kind === "SHARED_LOCATION_OPERATOR" && response.operator.employeeId !== null)
    throw new StationApiError("SERVICE_UNAVAILABLE");
  return response as StationGrant;
}
export async function unlockStation(identity: MobileDeviceIdentity, pin: string, employeeId?: string) {
  const raw = await post<unknown>(employeeId ? POS_STATION_EMPLOYEE_UNLOCK_PATH : POS_STATION_SHARED_UNLOCK_PATH,
    identity, employeeId ? { employeeId, pin } : { pin });
  const result = grantResponse(raw);
  if (employeeId && (result.operator.kind !== "INDIVIDUAL_OPERATOR" || result.operator.employeeId !== employeeId))
    throw new StationApiError("SERVICE_UNAVAILABLE");
  if (!employeeId && result.operator.kind !== "SHARED_LOCATION_OPERATOR") throw new StationApiError("SERVICE_UNAVAILABLE");
  return result;
}
export async function refreshStationGrant(identity: MobileDeviceIdentity, grant: string) {
  return grantResponse(await post<unknown>(POS_STATION_OPERATOR_REFRESH_PATH, identity, { grant }));
}
export async function lockStationGrant(identity: MobileDeviceIdentity, grant: string) {
  return post<{ ok: true; state: "LOCKED" }>(POS_STATION_OPERATOR_LOCK_PATH, identity, { grant });
}
export async function prepareStationOfflineManifest(
  identity: MobileDeviceIdentity,
  current: StationGrant,
  verifierId: string,
) {
  if (!identity.binding || current.operator.kind !== "INDIVIDUAL_OPERATOR") {
    throw new StationApiError("OFFLINE_UNLOCK_UNAVAILABLE");
  }
  const raw = await post<unknown>(POS_STATION_OFFLINE_MANIFEST_PATH, identity, {
    grant: current.grant,
    verifierId,
  });
  const parsed = posOfflineManifestSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.verifierId !== verifierId) {
    throw new StationApiError("SERVICE_UNAVAILABLE");
  }
  return parsed.data;
}
export async function revalidateStationOfflineManifest(
  identity: MobileDeviceIdentity,
  manifestId: string,
  verifierId: string,
) {
  const raw = await post<unknown>(POS_STATION_OFFLINE_MANIFEST_REVALIDATE_PATH, identity, {
    manifestId,
    verifierId,
  });
  const parsed = posOfflineManifestRevalidateSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.manifestId !== manifestId
    || parsed.data.verifierId !== verifierId) throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data;
}
export async function replayStationOfflineCashSale(
  identity: MobileDeviceIdentity,
  event: PosOfflineCashReplayRequest["event"],
) {
  const raw = await post<unknown>(POS_STATION_OFFLINE_CASH_REPLAY_PATH, identity, { event });
  const parsed = posOfflineCashReplaySuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.eventId !== event.eventId
    || parsed.data.deviceSequence !== event.deviceSequence
    || parsed.data.employeeId !== event.operator.employeeId) {
    throw new StationApiError("SERVICE_UNAVAILABLE");
  }
  return parsed.data;
}
export async function stationCashCatalog(identity: MobileDeviceIdentity, current: StationGrant, search = "") {
  const raw = await post<unknown>(POS_STATION_CASH_CATALOG_PATH, identity,
    { grant: current.grant, search, limit: 50 });
  const parsed = posStationCashCatalogSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.operatorSessionId !== current.sessionId
    || parsed.data.organizationId !== identity.organizationId) throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data;
}
export async function stationShiftStatus(identity: MobileDeviceIdentity, current: StationGrant) {
  const raw = await post<unknown>(POS_STATION_SHIFT_STATUS_PATH, identity, { grant: current.grant });
  const parsed = posStationShiftStatusSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.operatorSessionId !== current.sessionId
    || parsed.data.organizationId !== identity.organizationId
    || parsed.data.deviceId !== identity.credential.deviceId) throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data;
}
export async function stationOpenShift(identity: MobileDeviceIdentity, current: StationGrant, openingCashMinor: number) {
  const raw = await post<unknown>(POS_STATION_SHIFT_OPEN_PATH, identity,
    { grant: current.grant, openingCashMinor, openingNote: "" });
  const parsed = posStationShiftOpenSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.operatorSessionId !== current.sessionId) throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data;
}
export async function stationCashCheckout(identity: MobileDeviceIdentity, current: StationGrant,
  checkout: PosStationCashCheckoutRequest["checkout"]) {
  const raw = await post<unknown>(POS_STATION_CASH_CHECKOUT_PATH, identity, { grant: current.grant, checkout });
  const parsed = posStationCashCheckoutSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.operator.sessionId !== current.sessionId
    || parsed.data.operator.kind !== current.operator.kind
    || parsed.data.operator.employeeId !== (current.operator.kind === "INDIVIDUAL_OPERATOR" ? current.operator.employeeId : null))
    throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data;
}
export async function stationCashCheckoutOutcome(identity: MobileDeviceIdentity, current: StationGrant, idempotencyKey: string) {
  const raw = await post<unknown>(POS_STATION_CASH_CHECKOUT_OUTCOME_PATH, identity,
    { grant: current.grant, idempotencyKey });
  const parsed = posStationCashCheckoutOutcomeSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.currentOperatorSessionId !== current.sessionId
    || parsed.data.organizationId !== identity.organizationId
    || parsed.data.deviceId !== identity.credential.deviceId
    || parsed.data.idempotencyKey !== idempotencyKey) throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data;
}
