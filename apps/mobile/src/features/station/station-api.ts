import {assertStationDeliveryReady} from "./station-delivery-custody";
import { invalidateStationOutagePermit } from "../../../modules/tindio-offline-verifier";
import { STATION_OUTAGE_ISSUE_PATH, STATION_OUTAGE_REPLAY_PATH, STATION_OUTAGE_CLOSE_PATH,
  stationOutageIssueSuccessSchema, stationOutageReplaySuccessSchema, stationOutageCloseRequestSchema,
  stationOutageCloseSuccessSchema, type StationOutageEvent } from "@tindio/contracts/station-outage";
import { STATION_OUTAGE_RECOVERY_PATH, stationOutageRecoverySchema } from "@tindio/contracts/station-outage";
import {POS_STATION_OPERATIONS_PATH,stationOperationResultSchema,type StationOperation} from "@tindio/contracts/station-operations";
import {
  POS_OPERATOR_PROTOCOL_VERSION,
  POS_STATION_ACCESS_MESSAGES,
  POS_STATION_BOOTSTRAP_PATH,
  POS_STATION_OPERATORS_PATH,
  POS_STATION_EMPLOYEE_UNLOCK_PATH,
  POS_STATION_PIN_UNLOCK_PATH,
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
import {readStationResponse, isStationAccessDenial, STATION_CONNECTION_COPY} from "@tindio/contracts/station-connectivity";
import {stationConnection} from "./station-connection";
import { POS_STATION_CASH_CATALOG_PATH, posStationCashCatalogSuccessSchema, initialStationCatalogBrowse, stationCatalogPageMatches, type StationCatalogBrowse } from "@tindio/contracts/station-cash-catalog";
import { POS_STATION_CASH_CHECKOUT_PATH, posStationCashCheckoutSuccessSchema,
  type PosStationCashCheckoutRequest } from "@tindio/contracts/station-checkout";
import { POS_STATION_CASH_CHECKOUT_OUTCOME_PATH,
  posStationCashCheckoutOutcomeSuccessSchema } from "@tindio/contracts/station-checkout-outcome";
import { POS_STATION_SHIFT_STATUS_PATH, POS_STATION_SHIFT_OPEN_PATH, POS_STATION_SHIFT_CLOSE_PATH,
  posStationShiftStatusSuccessSchema, posStationShiftOpenSuccessSchema, posStationShiftCloseSuccessSchema } from "@tindio/contracts/station-shift";
import { POS_STATION_RECEIPT_DETAIL_PATH, posStationReceiptDetailSchema } from "@tindio/contracts/station-receipt";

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

export class StationApiError extends Error {
  constructor(readonly reason: PosOperatorErrorCode | "NETWORK_UNAVAILABLE" | string,
    message?: string, readonly status?: number) {
    super(message ?? POS_STATION_ACCESS_MESSAGES[reason as PosOperatorErrorCode] ?? "Station access is unavailable.");
    this.name = "StationApiError";
  }
}

async function post<T>(path: string, identity: MobileDeviceIdentity, extra: Record<string, unknown> = {}): Promise<T> {
  if([POS_STATION_CASH_CHECKOUT_PATH,POS_STATION_SHIFT_OPEN_PATH,POS_STATION_SHIFT_CLOSE_PATH].includes(path as never)||(path===POS_STATION_OPERATIONS_PATH&&(extra.operation as {action?:string}|undefined)?.action==="pay-in"))await assertStationDeliveryReady(identity.organizationId);
  const url = new URL(path, `${mobileEnvironment.tindioApiUrl}/`).toString();
  let response: Response;
  let raw: unknown;
  try {
    ({response,body:raw} = await readStationResponse(fetch, url, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        protocolVersion: POS_OPERATOR_PROTOCOL_VERSION,
        organizationId: identity.organizationId,
        device: identity.credential,
        ...extra,
      }),
    }));
  } catch {
    if(path!==POS_STATION_OPERATOR_LOCK_PATH)stationConnection.report({organizationId:identity.organizationId,deviceId:identity.credential.deviceId,kind:"CONNECTION_LOST"});
    throw new StationApiError("NETWORK_UNAVAILABLE",STATION_CONNECTION_COPY.reconnect);
  }
  const body = raw as { ok?: boolean; reason?: PosOperatorErrorCode } & Record<string, unknown>;
  // Receipt detail returns the detail object directly, without an ok envelope.
  // Accept that shape only for this endpoint after validating its schema.
  const receiptSuccess = path === POS_STATION_RECEIPT_DETAIL_PATH && body?.ok === undefined
    && posStationReceiptDetailSchema.safeParse(body).success;
  if (!response.ok || (body.ok !== true && !receiptSuccess)) {
    if(path!==POS_STATION_OPERATOR_LOCK_PATH&&isStationAccessDenial(body.reason)) stationConnection.report({organizationId:identity.organizationId,deviceId:identity.credential.deviceId,kind:"ACCESS_CHANGED"});
    throw new StationApiError(body.reason ?? "SERVICE_UNAVAILABLE", undefined, response.status);
  }
  return body as T;
}

export async function bootstrapStation(identity: MobileDeviceIdentity) {
  const raw = await post<unknown>(POS_STATION_BOOTSTRAP_PATH, identity);
  const parsed = posStationBootstrapSuccessSchema.safeParse(raw);
  if (!parsed.success) throw new StationApiError("SERVICE_UNAVAILABLE");
  const result = parsed.data;
  if (result.policy.mode==="OWNER_QUICK_ACCESS" && !mobileEnvironment.ownerAccessEnabled) throw new StationApiError("ACCESS_MODE_MISMATCH");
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
export async function unlockStationPin(identity:MobileDeviceIdentity,pin:string) {
  return grantResponse(await post<unknown>(POS_STATION_PIN_UNLOCK_PATH,identity,{pin}));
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
  invalidateStationOutagePermit();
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
    || parsed.data.employeeId !== event.operator.employeeId
    ||parsed.data.totalMinor!==event.expectedTotalMinor||parsed.data.currencyCode!==event.currencyCode||parsed.data.tenderedMinor!==event.checkout.cash.tenderedMinor||parsed.data.changeMinor!==event.checkout.cash.tenderedMinor-event.expectedTotalMinor) {
    throw new StationApiError("SERVICE_UNAVAILABLE");
  }
  return parsed.data;
}
export async function issueStationOutagePermit(identity: MobileDeviceIdentity, current: StationGrant, processNonce: string) {
  return stationOutageIssueSuccessSchema.parse(await post<unknown>(STATION_OUTAGE_ISSUE_PATH, identity, { grant: current.grant, processNonce }));
}
export async function inspectStationOutageRecovery(identity: MobileDeviceIdentity, current: StationGrant, permitId?:string) {
  const result = stationOutageRecoverySchema.parse(await post<unknown>(STATION_OUTAGE_RECOVERY_PATH, identity, { grant: current.grant,...(permitId?{permitId}:{}) }));
  const p = result.permit;
  if ((permitId && p?.permitId !== permitId) || (p && (p.organizationId !== identity.organizationId || p.deviceId !== identity.credential.deviceId
    || p.storeId !== identity.binding?.storeId || p.registerId !== identity.binding?.registerId
    || current.operator.kind !== "INDIVIDUAL_OPERATOR" || p.employeeId !== current.operator.employeeId))) throw new StationApiError("OUTAGE_UNRESOLVED");
  return result;
}
export async function replayStationOutageCashSale(identity: MobileDeviceIdentity, event: StationOutageEvent) {
  const parsed = stationOutageReplaySuccessSchema.safeParse(await post<unknown>(STATION_OUTAGE_REPLAY_PATH, identity, { event }));
  if (!parsed.success || parsed.data.eventId !== event.eventId || parsed.data.permitId !== event.permitId
    || parsed.data.deviceSequence !== event.deviceSequence || parsed.data.serverCheckpoint < event.deviceSequence
    || parsed.data.employeeId !== event.employeeId || parsed.data.totalMinor !== event.expectedTotalMinor
    || parsed.data.currencyCode !== event.currencyCode || parsed.data.tenderedMinor !== event.checkout.cash.tenderedMinor
    || parsed.data.changeMinor !== event.checkout.cash.tenderedMinor - event.expectedTotalMinor) throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data;
}
export async function closeStationOutagePermit(identity: MobileDeviceIdentity, current: StationGrant,
  closure: Pick<ReturnType<typeof stationOutageCloseRequestSchema.parse>, "permitId" | "acceptedEvents" | "acceptedTotalMinor">) {
  const result = stationOutageCloseSuccessSchema.parse(await post<unknown>(STATION_OUTAGE_CLOSE_PATH, identity, { grant: current.grant, ...closure }));
  if (result.permitId !== closure.permitId || result.acceptedSales !== closure.acceptedEvents.length
    || result.acceptedTotalMinor !== closure.acceptedTotalMinor) throw new StationApiError("SERVICE_UNAVAILABLE");
  return result;
}
export async function stationCashCatalog(identity: MobileDeviceIdentity, current: StationGrant, search = "", browse: StationCatalogBrowse = initialStationCatalogBrowse()) {
  const raw = await post<unknown>(POS_STATION_CASH_CATALOG_PATH, identity,
    { grant: current.grant, search: search.trim(), browse,configurationVersion:4 });
  const parsed = posStationCashCatalogSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.operatorSessionId !== current.sessionId
    || parsed.data.organizationId !== identity.organizationId
    || !stationCatalogPageMatches(parsed.data, browse, search)) throw new StationApiError("SERVICE_UNAVAILABLE");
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
export async function stationOpenShift(identity: MobileDeviceIdentity, current: StationGrant, openingCashMinor: number, openingNote = "") {
  const raw = await post<unknown>(POS_STATION_SHIFT_OPEN_PATH, identity,
    { grant: current.grant, openingCashMinor, openingNote });
  const parsed = posStationShiftOpenSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.operatorSessionId !== current.sessionId) throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data;
}
export async function stationCloseShift(identity: MobileDeviceIdentity, current: StationGrant,
  input: { shiftId: string; countedCashMinor: number; closingNote: string }) {
  const raw = await post<unknown>(POS_STATION_SHIFT_CLOSE_PATH, identity, { grant: current.grant, ...input });
  const parsed = posStationShiftCloseSuccessSchema.safeParse(raw);
  if (!parsed.success || parsed.data.operatorSessionId !== current.sessionId
    || parsed.data.shiftId !== input.shiftId || parsed.data.countedCashMinor !== input.countedCashMinor
    || parsed.data.differenceMinor !== parsed.data.countedCashMinor - parsed.data.expectedCashMinor) {
    throw new StationApiError("SERVICE_UNAVAILABLE", "Shift close could not be verified. Refresh shift status before another drawer action.");
  }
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

export async function stationReceiptDetail(identity: MobileDeviceIdentity, current: StationGrant, receiptId: string) {
  const raw = await post<unknown>(POS_STATION_RECEIPT_DETAIL_PATH, identity, { grant: current.grant, receiptId });
  const parsed = posStationReceiptDetailSchema.safeParse(raw);
  if (!parsed.success || parsed.data.receipt.id !== receiptId) throw new StationApiError("SERVICE_UNAVAILABLE");
  return parsed.data;
}


export async function stationOperation(identity:MobileDeviceIdentity,current:StationGrant,operation:StationOperation){
  const parsed=stationOperationResultSchema.safeParse(await post<unknown>(POS_STATION_OPERATIONS_PATH,identity,{grant:current.grant,operation}));if(!parsed.success)throw new StationApiError("SERVICE_UNAVAILABLE");const result=parsed.data;
  if(result.organizationId!==identity.organizationId||result.deviceId!==identity.credential.deviceId||result.currentOperatorSessionId!==current.sessionId)throw new StationApiError("SERVICE_UNAVAILABLE");
  return result;
}

/** Internal station transport; owned endpoints and response schemas still enforce authority. */
export const stationWorkspacePost=post;
