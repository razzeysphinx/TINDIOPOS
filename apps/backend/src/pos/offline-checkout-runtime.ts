import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import { POS_CHECKOUT_RPC, POS_CHECKOUT_STOCK_WARNING_RPC } from "@tindio/contracts/checkout";
import {
  POS_OFFLINE_CHECKOUT_DEVICE_RPC,
  POS_OFFLINE_CHECKOUT_FINALIZE_RPC,
  POS_OFFLINE_CHECKOUT_RECORD_RPC,
  POS_OFFLINE_CHECKOUT_RESERVE_RPC,
} from "@tindio/contracts/offline-checkout";

import {
  toOfflineCheckoutRpcArguments,
  toOfflineRecordArguments,
  toOfflineSequenceReservationArguments,
} from "./offline-checkout-compatibility.js";
import type { OwnedOfflineCheckoutDependencies } from "./offline-checkout-owned.js";

export type OfflineCheckoutEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};
type RuntimeOptions = { environment: OfflineCheckoutEnvironment; fetchImpl?: typeof fetch };

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials`);
  }
  return url.toString();
}

export function createOwnedOfflineCheckoutDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedOfflineCheckoutDependencies {
  const neonDataApiUrl = requiredHttpUrl("NEON_DATA_API_URL", environment.NEON_DATA_API_URL);

  const verifyClaims = createBackendClaimsVerifier({ environment, fetchImpl });
  const createDatabaseClient = (token: string, device?: {
    deviceId: string;
    secret: string;
    appVersion: string;
  } | null) => new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
    global: {
      fetch: fetchWithToken(async () => token, fetchImpl),
      headers: device ? {
        "x-tindio-device-id": device.deviceId,
        "x-tindio-device-secret": device.secret,
        "x-tindio-app-version": device.appVersion,
      } : undefined,
    },
  } });

  return {
    verifyClaims,
    loadCore: async (token, organizationId) => createDatabaseClient(token).rpc(
      "get_pos_bootstrap_core_v2",
      organizationId ? { target_organization_id: organizationId } : {},
    ),
    validateDevice: async (token, organizationId, intent) =>
      createDatabaseClient(token, intent.device).rpc(POS_OFFLINE_CHECKOUT_DEVICE_RPC, {
        target_organization_id: organizationId,
        target_device_id: intent.device.deviceId,
        target_secret: intent.device.secret,
        target_app_version: intent.device.appVersion,
      }),
    reserveSequence: async (token, organizationId, intent) =>
      createDatabaseClient(token, intent.device).rpc(
        POS_OFFLINE_CHECKOUT_RESERVE_RPC,
        toOfflineSequenceReservationArguments(organizationId, intent),
      ),
    loadPaymentMethod: async (token, organizationId, paymentMethodId, device) =>
      createDatabaseClient(token, device)
        .from("payment_methods")
        .select("payment_type, offline_policy")
        .eq("organization_id", organizationId)
        .eq("id", paymentMethodId)
        .maybeSingle(),
    checkout: async (token, organizationId, input, device) =>
      createDatabaseClient(token, device).rpc(
        POS_CHECKOUT_RPC,
        toOfflineCheckoutRpcArguments(organizationId, input),
      ),
    loadStockWarning: async (token, organizationId, storeId, saleId) =>
      createDatabaseClient(token).rpc(POS_CHECKOUT_STOCK_WARNING_RPC, {
        target_organization_id: organizationId,
        target_store_id: storeId,
        target_sale_id: saleId,
      }),
    finalizeSequence: async (token, organizationId, intent, finalState) =>
      createDatabaseClient(token, intent.device).rpc(POS_OFFLINE_CHECKOUT_FINALIZE_RPC, {
        target_organization_id: organizationId,
        target_device_id: intent.device.deviceId,
        target_device_sequence: intent.offline.deviceSequence,
        target_idempotency_key: intent.checkout.idempotencyKey,
        target_final_state: finalState,
      }),
    recordOutcome: async (token, organizationId, body, result, device) =>
      createDatabaseClient(token, device).rpc(
        POS_OFFLINE_CHECKOUT_RECORD_RPC,
        toOfflineRecordArguments(organizationId, body, result),
      ),
  };
}
