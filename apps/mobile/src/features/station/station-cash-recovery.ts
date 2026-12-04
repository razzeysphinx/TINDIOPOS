import type { StationCashIntent } from "./station-cash-custody";
import type { StationGrant } from "./station-api";
import type { PosStationCashCheckoutSuccess } from "@tindio/contracts/station-checkout";
import type { PosStationCashCheckoutOutcome } from "@tindio/contracts/station-checkout-outcome";

// A new unlock may look up the original sale, but must never resubmit it under
// a replacement session. The server still decides whether replay is accepted.
export function canSubmitStationCashIntent(
  intent: StationCashIntent, grant: StationGrant, now = Date.now(),
): boolean {
  const expiresAt = Date.parse(grant.expiresAt);
  return typeof intent.originalSessionId === "string"
    && intent.originalSessionId.length > 0
    && intent.originalSessionId === grant.sessionId
    && intent.operatorKind === grant.operator.kind
    && intent.employeeId === (grant.operator.kind === "INDIVIDUAL_OPERATOR"
      ? grant.operator.employeeId : null)
    && (intent.state === "PREPARED" || intent.state === "UNKNOWN")
    && Number.isFinite(now) && Number.isFinite(expiresAt) && now < expiresAt;
}

export function stationCashCompletionMatchesIntent(
  intent: StationCashIntent, result: PosStationCashCheckoutSuccess,
): boolean {
  return !!intent.originalSessionId
    && result.operator.sessionId === intent.originalSessionId
    && result.operator.kind === intent.operatorKind
    && result.operator.employeeId === intent.employeeId
    && (intent.payload.expectedTotalMinor===undefined||result.totalMinor===intent.payload.expectedTotalMinor)
    && result.changeMinor === intent.payload.cash.tenderedMinor - result.totalMinor;
}

export function stationCashIntentMatchesScope(
  intent: StationCashIntent,
  scope: { organizationId: string; deviceId: string; storeId: string; registerId: string },
): boolean {
  return intent.organizationId === scope.organizationId && intent.deviceId === scope.deviceId
    && intent.storeId === scope.storeId && intent.registerId === scope.registerId;
}

export function stationCashOutcomeMatchesIntent(
  intent: StationCashIntent, outcome: PosStationCashCheckoutOutcome,
  scope: { organizationId: string; deviceId: string; storeId: string;
    registerId: string; currentSessionId: string },
): boolean {
  if (!stationCashIntentMatchesScope(intent, scope)
    || outcome.organizationId !== intent.organizationId || outcome.deviceId !== intent.deviceId
    || outcome.storeId !== intent.storeId || outcome.registerId !== intent.registerId
    || outcome.currentOperatorSessionId !== scope.currentSessionId
    || outcome.idempotencyKey !== intent.idempotencyKey) return false;
  if (outcome.status === "UNKNOWN") return true;
  if (!intent.originalSessionId || outcome.originalOperatorSessionId !== intent.originalSessionId) return false;
  if (outcome.status === "CANCELLED") return true;
  return outcome.operatorKind === intent.operatorKind && outcome.employeeId === intent.employeeId
    && (intent.payload.expectedTotalMinor===undefined||outcome.totalMinor===intent.payload.expectedTotalMinor)
    && outcome.paymentMethodId === intent.payload.cash.paymentMethodId
    && outcome.tenderedMinor === intent.payload.cash.tenderedMinor
    && outcome.changeMinor === outcome.tenderedMinor - outcome.totalMinor;
}
