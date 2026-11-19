import type { PosStationCashCheckoutRequest, PosStationCashCheckoutSuccess } from "@tindio/contracts/station-checkout";
import type { PosStationCashCatalog } from "@tindio/contracts/station-cash-catalog";
import type { StationGrant, StationBootstrap } from "./station-api";
import type { MobileDeviceIdentity } from "../device/device-store";
import { getTindioDatabase } from "../../db/database";

export type StationCartItem = PosStationCashCatalog["items"][number] & { quantity: number };
export type StationCashIntent = {
  organizationId: string; deviceId: string; idempotencyKey: string;
  operatorKind: StationGrant["operator"]["kind"]; employeeId: string | null;
  payload: PosStationCashCheckoutRequest["checkout"];
  state: "PREPARED" | "SUBMITTING" | "UNKNOWN";
};
const operatorId = (grant: StationGrant) => grant.operator.kind === "INDIVIDUAL_OPERATOR" ? grant.operator.employeeId : null;

export async function loadStationCart(identity: MobileDeviceIdentity, grant: StationGrant): Promise<StationCartItem[]> {
  const database = await getTindioDatabase();
  const row = await database.getFirstAsync<{ operator_kind: string; employee_id: string | null; items_json: string }>(
    "SELECT operator_kind,employee_id,items_json FROM station_cash_drafts WHERE organization_id=? AND device_id=?",
    identity.organizationId, identity.credential.deviceId);
  if (!row) return [];
  if (row.operator_kind !== grant.operator.kind || row.employee_id !== operatorId(grant)) {
    throw new Error("Another operator has an unfinished cart on this station. Ask that operator to unlock and finish or clear it.");
  }
  try {
    const items = JSON.parse(row.items_json) as StationCartItem[];
    if (!Array.isArray(items) || items.some((item) => !item.productId || !Number.isInteger(item.quantity) || item.quantity < 1)) throw new Error();
    return items;
  } catch { throw new Error("The saved cart needs review. Checkout is blocked to protect transaction custody."); }
}

export async function saveStationCart(identity: MobileDeviceIdentity, station: StationBootstrap, grant: StationGrant, items: StationCartItem[]) {
  const database = await getTindioDatabase();
  await database.withExclusiveTransactionAsync(async (transaction) => {
    const existing = await transaction.getFirstAsync<{ operator_kind: string; employee_id: string | null }>(
      "SELECT operator_kind,employee_id FROM station_cash_drafts WHERE organization_id=? AND device_id=?",
      identity.organizationId, identity.credential.deviceId);
    if (existing && (existing.operator_kind !== grant.operator.kind || existing.employee_id !== operatorId(grant))) {
      throw new Error("Another operator's cart is saved on this station.");
    }
    if (!items.length) {
      await transaction.runAsync("DELETE FROM station_cash_drafts WHERE organization_id=? AND device_id=?",
        identity.organizationId, identity.credential.deviceId);
      return;
    }
    await transaction.runAsync(`INSERT INTO station_cash_drafts
      (organization_id,device_id,store_id,register_id,operator_kind,employee_id,items_json,updated_at)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(organization_id,device_id) DO UPDATE SET
      items_json=excluded.items_json,updated_at=excluded.updated_at`,
      identity.organizationId, identity.credential.deviceId, station.storeId, station.registerId,
      grant.operator.kind, operatorId(grant), JSON.stringify(items), new Date().toISOString());
  });
}

export async function loadUnresolvedStationCashIntent(identity: MobileDeviceIdentity): Promise<StationCashIntent | null> {
  const database = await getTindioDatabase();
  await database.runAsync(`UPDATE station_cash_checkout_intents SET state='UNKNOWN',updated_at=?
    WHERE organization_id=? AND device_id=? AND state='SUBMITTING'`,
    new Date().toISOString(), identity.organizationId, identity.credential.deviceId);
  const row = await database.getFirstAsync<{
    idempotency_key: string; operator_kind: StationCashIntent["operatorKind"];
    employee_id: string | null; payload_json: string; state: StationCashIntent["state"];
  }>(`SELECT idempotency_key,operator_kind,employee_id,payload_json,state
    FROM station_cash_checkout_intents WHERE organization_id=? AND device_id=?
    AND state IN ('PREPARED','SUBMITTING','UNKNOWN') ORDER BY created_at LIMIT 1`,
    identity.organizationId, identity.credential.deviceId);
  if (!row) return null;
  try {
    const payload = JSON.parse(row.payload_json) as StationCashIntent["payload"];
    if (payload.idempotencyKey !== row.idempotency_key || !Array.isArray(payload.items)) throw new Error();
    return { organizationId: identity.organizationId, deviceId: identity.credential.deviceId,
      idempotencyKey: row.idempotency_key, operatorKind: row.operator_kind,
      employeeId: row.employee_id, payload, state: row.state };
  } catch { throw new Error("A saved checkout needs manual recovery. Do not start another sale."); }
}

export async function prepareStationCashIntent(identity: MobileDeviceIdentity, station: StationBootstrap,
  grant: StationGrant, payload: StationCashIntent["payload"]) {
  const database = await getTindioDatabase();
  await database.withExclusiveTransactionAsync(async (transaction) => {
    const existing = await transaction.getFirstAsync<{ idempotency_key: string }>(
      `SELECT idempotency_key FROM station_cash_checkout_intents
       WHERE organization_id=? AND device_id=? AND state IN ('PREPARED','SUBMITTING','UNKNOWN') LIMIT 1`,
      identity.organizationId, identity.credential.deviceId);
    if (existing) throw new Error("Resolve the previous checkout before starting another sale.");
    const now = new Date().toISOString();
    await transaction.runAsync(`INSERT INTO station_cash_checkout_intents
      (organization_id,device_id,idempotency_key,store_id,register_id,operator_kind,employee_id,
       operator_session_id,payload_json,state,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,'PREPARED',?,?)`,
      identity.organizationId, identity.credential.deviceId, payload.idempotencyKey,
      station.storeId, station.registerId, grant.operator.kind, operatorId(grant),
      grant.sessionId, JSON.stringify(payload), now, now);
  });
}

export async function markStationCashIntent(identity: MobileDeviceIdentity, key: string,
  state: "SUBMITTING" | "UNKNOWN" | "COMPLETED" | "CANCELLED", result?: PosStationCashCheckoutSuccess | object) {
  const database = await getTindioDatabase();
  await database.runAsync(`UPDATE station_cash_checkout_intents SET state=?,result_json=?,updated_at=?
    WHERE organization_id=? AND device_id=? AND idempotency_key=? AND state IN ('PREPARED','SUBMITTING','UNKNOWN')`,
    state, result ? JSON.stringify(result) : null, new Date().toISOString(),
    identity.organizationId, identity.credential.deviceId, key);
}

export async function completeStationCashIntent(identity: MobileDeviceIdentity, key: string, result: object) {
  const database = await getTindioDatabase();
  await database.withExclusiveTransactionAsync(async (transaction) => {
    const row = await transaction.getFirstAsync<{ state: string }>(
      "SELECT state FROM station_cash_checkout_intents WHERE organization_id=? AND device_id=? AND idempotency_key=?",
      identity.organizationId, identity.credential.deviceId, key);
    if (!row || !["PREPARED", "SUBMITTING", "UNKNOWN", "COMPLETED"].includes(row.state)) {
      throw new Error("STATION_CHECKOUT_INTENT_MISSING");
    }
    if (row.state !== "COMPLETED") {
      await transaction.runAsync(`UPDATE station_cash_checkout_intents
        SET state='COMPLETED',result_json=?,updated_at=?
        WHERE organization_id=? AND device_id=? AND idempotency_key=?`,
        JSON.stringify(result), new Date().toISOString(),
        identity.organizationId, identity.credential.deviceId, key);
    }
    await transaction.runAsync("DELETE FROM station_cash_drafts WHERE organization_id=? AND device_id=?",
      identity.organizationId, identity.credential.deviceId);
  });
}
