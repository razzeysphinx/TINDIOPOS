import type {StationOperationsDependencies} from "./station-operations-owned.js";
import type {StationWorkspaceDependencies} from "./station-workspace-owned.js";
import {isStationSupportAction} from "@tindio/contracts/station-support";
import pg from "pg";

import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";
import type { StationCashCheckoutDependencies } from "./station-cash-checkout-owned.js";
import type { StationReceiptDependencies } from "./station-receipt-owned.js";
import type { StationCashPayInDependencies } from "./station-cash-pay-in-owned.js";
import type { StationCashCatalogDependencies } from "./station-cash-catalog-owned.js";
import type { StationCheckoutOutcomeDependencies } from "./station-checkout-outcome-owned.js";
import type { StationShiftDependencies } from "./station-shift-owned.js";

type QueryPool = Pick<pg.Pool, "query">;
type Options = {
  connectionString: string | undefined;
  createRequestId: () => string;
  pool?: QueryPool;
};

let stationPool: pg.Pool | null = null;
let stationPoolUrl: string | null = null;

function validatedConnectionString(value: string | undefined): string {
  if (!value) throw new Error("NEON_STATION_DATABASE_URL is required");
  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol)
    || decodeURIComponent(url.username) !== "tindio_station_api"
    || !url.password || !url.hostname
    || url.searchParams.get("sslmode") !== "require") {
    throw new Error("NEON_STATION_DATABASE_URL must use the dedicated TLS station role");
  }
  return value;
}

function pooledConnection(connectionString: string): pg.Pool {
  if (stationPool && stationPoolUrl === connectionString) return stationPool;
  if (stationPool) throw new Error("Station database connection cannot change during one process lifetime");
  stationPool = new pg.Pool({
    connectionString, max: 4, connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000, statement_timeout: 5_000,
    query_timeout: 8_000,
  });
  stationPool.on("error", () => { /* A later query reconnects; never log credentials. */ });
  stationPoolUrl = connectionString;
  return stationPool;
}

export function createStationDiscoveryDependencies({
  connectionString, createRequestId, pool,
}: Options): StationDiscoveryDependencies {
  const url = validatedConnectionString(connectionString);
  const database = pool ?? pooledConnection(url);
  return {
    createRequestId,
    rpc: async (name, args) => {
      const params = [args.target_organization_id, args.target_device_id,
        args.target_secret, args.target_app_version];
      let query: string;
      if (name === "get_pos_station_outage_recovery_v1") {
        query = "select public.get_pos_station_outage_recovery_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid) as result";
        params.push(args.target_session_id,args.target_permit_id);
      } else if (name === "replay_pos_station_outage_sale_v1") {
        query = "select public.replay_pos_station_outage_sale_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::jsonb) as result";
        params.push(JSON.stringify(args.target_event));
      } else if (name === "close_pos_station_outage_permit_v1") {
        query = "select public.close_pos_station_outage_permit_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid,$7::jsonb,$8::bigint) as result";
        params.push(args.target_session_id, args.target_permit_id, JSON.stringify(args.target_events), args.target_total_minor);
      } else if(name==="issue_pos_station_outage_permit_v1"){
        query="select public.issue_pos_station_outage_permit_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text,$7::uuid,$8::timestamptz) as result";
        params.push(args.target_session_id,args.target_process_nonce,args.target_permit_id,args.target_grant_expires_at);
      } else if(name==="get_pos_station_offline_workspace_v1"){
        query="select public.get_pos_station_offline_workspace_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid) as result";params.push(args.target_session_id);
      } else if (name === "get_pos_station_bootstrap_v1") {
        query = "select public.get_pos_station_bootstrap_v1($1::uuid,$2::uuid,$3::text,$4::text) as result";
      } else if (name === "list_pos_station_operators_v1") {
        query = "select public.list_pos_station_operators_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::text) as result";
        params.push(args.target_search);
      } else if (name === "unlock_pos_station_pin_v1") {
        query = "select public.unlock_pos_station_pin_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::text) as result";
        params.push(args.target_pin);
      } else if (name === "unlock_pos_station_employee_v1") {
        query = "select public.unlock_pos_station_employee_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text) as result";
        params.push(args.target_employee_id, args.target_pin);
      } else if (name === "unlock_pos_station_shared_v1") {
        query = "select public.unlock_pos_station_shared_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::text) as result";
        params.push(args.target_pin);
      } else if (name === "validate_pos_operator_session_v1") {
        query = "select public.validate_pos_operator_session_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid) as result";
        params.push(args.target_session_id);
      } else if (name === "end_pos_operator_session_v1") {
        query = "select public.end_pos_operator_session_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text,$7::text) as result";
        params.push(args.target_session_id, args.target_action, args.target_reason);
      } else if (name === "prepare_pos_station_offline_manifest_v1") {
        query = "select public.prepare_pos_station_offline_manifest_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid,$7::uuid) as result";
        params.push(args.target_session_id, args.target_manifest_id, args.target_verifier_id);
      } else if (name === "revalidate_pos_station_offline_manifest_v1") {
        query = "select public.revalidate_pos_station_offline_manifest_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid) as result";
        params.push(args.target_manifest_id, args.target_verifier_id);
      } else if (name === "replay_pos_station_offline_cash_sale_v1"||name === "replay_pos_station_offline_cash_sale_v2") {
        query = "select public.replay_pos_station_offline_cash_sale_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::bigint,$7::text,$8::timestamptz,$9::uuid,$10::uuid,$11::uuid,$12::uuid,$13::bigint,$14::bigint,$15::bigint,$16::bigint,$17::bigint,$18::uuid,$19::jsonb,$20::uuid,$21::bigint) as result";
        params.push(args.target_event_id, args.target_device_sequence,
          args.target_local_receipt_reference, args.target_local_created_at,
          args.target_shift_id, args.target_manifest_id, args.target_verifier_id,
          args.target_employee_id, args.target_policy_version,
          args.target_permission_version, args.target_revocation_checkpoint,
          args.target_trusted_time_sec, args.target_trusted_sequence,
          args.target_idempotency_key, JSON.stringify(args.target_items),
          args.target_cash_method_id, args.target_tendered_minor);
          if(name==="replay_pos_station_offline_cash_sale_v2"){
            query=query.replace("replay_pos_station_offline_cash_sale_v1(","replay_pos_station_offline_cash_sale_v2(").replace("$21::bigint)","$21::bigint,$22::bigint,$23::text)");
            params.push(args.target_expected_total_minor,args.target_currency_code);
          }
      } else {
        throw new Error("Unknown station RPC");
      }
      const response = await database.query(query, params);
      return response.rows[0]?.result ?? null;
    },
  };
}

export function createStationCashCheckoutDependencies(
  options: Options & { signingKeyHex: string | undefined },
): StationCashCheckoutDependencies {
  const url = validatedConnectionString(options.connectionString);
  const database = options.pool ?? pooledConnection(url);
  return {
    ...createStationDiscoveryDependencies(options),
    signingKeyHex: options.signingKeyHex,
    checkout: async (args) => {
      const response = await database.query(
        args.target_configuration_version===4?"select public.checkout_pos_station_cash_v4($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::uuid,$8::uuid,$9::jsonb,$10::uuid,$11::bigint,$12::bigint,$13::jsonb,$14::uuid) as result":args.target_configuration_version===3?"select public.checkout_pos_station_cash_v3($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::uuid,$8::uuid,$9::jsonb,$10::uuid,$11::bigint,$12::bigint,$13::jsonb) as result":args.target_configuration_version===2?"select public.checkout_pos_station_cash_v2($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::uuid,$8::uuid,$9::jsonb,$10::uuid,$11::bigint,$12::bigint) as result":"select public.checkout_pos_station_cash_v1($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::uuid,$8::uuid,$9::jsonb,$10::uuid,$11::bigint) as result",
        [args.target_organization_id, args.target_store_id, args.target_register_id,
          args.target_device_id, args.target_secret, args.target_app_version,
          args.target_session_id, args.target_idempotency_key,
          JSON.stringify(args.target_items), args.target_cash_method_id,
            args.target_tendered_minor,...(args.target_configuration_version!==undefined?[args.target_expected_total_minor]:[]),...((args.target_configuration_version===3||args.target_configuration_version===4)?[JSON.stringify(args.target_pricing)]:[]),...(args.target_configuration_version===4?[args.target_approval_request_id]:[])],
      );
      return response.rows[0]?.result ?? null;
    },
  };
}

export function createStationCashCatalogDependencies(
  options: Options & { signingKeyHex: string | undefined; browseEnabled?: boolean },
): StationCashCatalogDependencies {
  const url = validatedConnectionString(options.connectionString);
  const database = options.pool ?? pooledConnection(url);
  return {
    ...createStationDiscoveryDependencies(options),
    signingKeyHex: options.signingKeyHex,
    browseEnabled: options.browseEnabled === true,
    loadCashCatalog: async (args) => {
      const response = await database.query(
        args.target_browse
          ? args.target_configuration_version===4?"select public.get_pos_station_cash_catalog_v5($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text,$7::jsonb) as result":args.target_configuration_version===3?"select public.get_pos_station_cash_catalog_v4($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text,$7::jsonb) as result":args.target_configuration_version===2?"select public.get_pos_station_cash_catalog_v3($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text,$7::jsonb) as result":"select public.get_pos_station_cash_catalog_v2($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text,$7::jsonb) as result"
          : "select public.get_pos_station_cash_catalog_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text,$7::integer) as result",
        [args.target_organization_id, args.target_device_id, args.target_secret,
          args.target_app_version, args.target_session_id, args.target_search,
          args.target_browse ? JSON.stringify(args.target_browse) : args.target_limit],
      );
      return response.rows[0]?.result ?? null;
    },
  };
}

export function createStationCheckoutOutcomeDependencies(
  options: Options & { signingKeyHex: string | undefined },
): StationCheckoutOutcomeDependencies {
  const url = validatedConnectionString(options.connectionString);
  const database = options.pool ?? pooledConnection(url);
  return {
    ...createStationDiscoveryDependencies(options),
    signingKeyHex: options.signingKeyHex,
    loadOutcome: async (args) => {
      const response = await database.query(
        "select public.get_pos_station_cash_checkout_outcome_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid) as result",
        [args.target_organization_id, args.target_device_id, args.target_secret,
          args.target_app_version, args.target_session_id,
          args.target_idempotency_key],
      );
      return response.rows[0]?.result ?? null;
    },
  };
}

export function createStationReceiptDependencies(
  options: Options & { signingKeyHex: string | undefined },
): StationReceiptDependencies {
  const url = validatedConnectionString(options.connectionString);
  const database = options.pool ?? pooledConnection(url);
  return {
    ...createStationDiscoveryDependencies(options),
    signingKeyHex: options.signingKeyHex,
    loadReceipt: async (args) => {
      const response = await database.query(
        "select public.get_pos_station_receipt_detail_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid) as result",
        [args.target_organization_id, args.target_device_id, args.target_secret,
          args.target_app_version, args.target_session_id, args.target_receipt_id],
      );
      return response.rows[0]?.result ?? null;
    },
  };
}

export function createStationCashPayInDependencies(
  options: Options & { signingKeyHex: string | undefined },
): StationCashPayInDependencies {
  const url = validatedConnectionString(options.connectionString);
  const database = options.pool ?? pooledConnection(url);
  return {
    ...createStationDiscoveryDependencies(options),
    signingKeyHex: options.signingKeyHex,
    payIn: async (args) => {
      const response = await database.query(
        "select public.record_pos_station_cash_pay_in_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid,$7::bigint,$8::text,$9::uuid) as result",
        [args.target_organization_id, args.target_device_id, args.target_secret,
          args.target_app_version, args.target_session_id, args.target_shift_id,
          args.target_amount_minor, args.target_reason, args.target_idempotency_key],
      );
      return response.rows[0]?.result ?? null;
    },
  };
}

export function createStationShiftDependencies(
  options: Options & { signingKeyHex: string | undefined },
): StationShiftDependencies {
  const url = validatedConnectionString(options.connectionString);
  const database = options.pool ?? pooledConnection(url);
  return {
    ...createStationDiscoveryDependencies(options),
    signingKeyHex: options.signingKeyHex,
    shiftRpc: async (action, args) => {
      const common = [args.target_organization_id, args.target_device_id,
        args.target_secret, args.target_app_version, args.target_session_id];
      const query = action === "status"
        ? "select public.get_pos_station_shift_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid) as result"
        : action === "open"
          ? "select public.open_pos_station_shift_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::bigint,$7::text) as result"
          : "select public.close_pos_station_shift_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::uuid,$7::bigint,$8::text) as result";
      const params = action === "status" ? common
        : action === "open" ? [...common, args.target_opening_cash_minor,
          args.target_opening_note]
          : [...common, args.target_shift_id, args.target_counted_cash_minor,
            args.target_closing_note];
      const response = await database.query(query, params);
      return response.rows[0]?.result ?? null;
    },
  };
}


export function createStationOperationsDependencies(options: Options & {signingKeyHex:string|undefined;enabled:boolean}):StationOperationsDependencies {
  const database=options.pool??pooledConnection(validatedConnectionString(options.connectionString));
  return {...createStationDiscoveryDependencies(options),signingKeyHex:options.signingKeyHex,enabled:options.enabled,
    operations:async args=>(await database.query((args.target_payload as {action?:string})?.action?.startsWith('approval-')?"select public.station_discount_approval_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::jsonb) as result":"select public.station_operations_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::jsonb) as result",
      [args.target_organization_id,args.target_device_id,args.target_secret,args.target_app_version,args.target_session_id,JSON.stringify(args.target_payload)])).rows[0]?.result??null};
}

export function createStationWorkspaceDependencies(options:Options & {signingKeyHex:string|undefined;enabled:boolean}):StationWorkspaceDependencies {
  const database=options.pool??pooledConnection(validatedConnectionString(options.connectionString));
  return {...createStationDiscoveryDependencies(options),signingKeyHex:options.signingKeyHex,enabled:options.enabled,
    workspace:async args=>(await database.query(isStationSupportAction(String((args.target_payload as {action?:string})?.action))?'select public.station_workspace_support_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::jsonb) as result':'select public.station_workspace_v1($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::jsonb) as result',
      [args.target_organization_id,args.target_device_id,args.target_secret,args.target_app_version,args.target_session_id,JSON.stringify(args.target_payload)])).rows[0]?.result??null};
}
