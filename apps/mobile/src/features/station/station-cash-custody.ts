import {stationCheckoutLinesMatch,stationPricingMatches,stationPricingSchema,defaultStationPricing,type StationPricing,type StationConfiguredLine} from "@tindio/contracts/station-cash-catalog";
import {assertStationDeliveryReady} from "./station-delivery-custody";
import {stationPayInIntentSchema,assertStationPayInOwner} from "@tindio/contracts/station-operations";
import type { PosStationCashCheckoutRequest, PosStationCashCheckoutSuccess } from "@tindio/contracts/station-checkout";
import type { StationGrant, StationBootstrap } from "./station-api";
import type { MobileDeviceIdentity } from "../device/device-store";
import { getTindioDatabase } from "../../db/database";
import { posStationCashCheckoutSuccessSchema } from "@tindio/contracts/station-checkout";
import { posStationCashCheckoutOutcomeSuccessSchema } from "@tindio/contracts/station-checkout-outcome";
import { stationCashCompletionMatchesIntent, stationCashOutcomeMatchesIntent } from "./station-cash-recovery";
import { posStationCashDraftSchema } from "@tindio/contracts/station-cash-catalog";

export type StationCartItem = StationConfiguredLine;
export type StationCashIntent = {
  organizationId: string; deviceId: string; idempotencyKey: string;
  storeId: string; registerId: string;
  currencyCode?: string | null;
  operatorKind: StationGrant["operator"]["kind"]; employeeId: string | null;
  originalSessionId: string | null;
  payload: PosStationCashCheckoutRequest["checkout"];
  state: "PREPARED" | "SUBMITTING" | "UNKNOWN" | "COMPLETED" | "CANCELLED";
  completion?: Pick<PosStationCashCheckoutSuccess,
    "saleId" | "receiptId" | "receiptNumber" | "totalMinor" | "changeMinor">;
};
const operatorId = (grant: StationGrant) => grant.operator.kind === "INDIVIDUAL_OPERATOR" ? grant.operator.employeeId : null;
type StoredStationCashIntent = {
  idempotency_key: string; operator_kind: StationCashIntent["operatorKind"];
  employee_id: string | null; operator_session_id: string | null;
  store_id: string; register_id: string; currency_code: string | null;
  payload_json: string; result_json: string | null; state: StationCashIntent["state"];
};
const storedIntentColumns = "idempotency_key,operator_kind,employee_id,operator_session_id,store_id,register_id,currency_code,payload_json,result_json,state";

export async function assertStationCartAccess(identity: MobileDeviceIdentity, station: StationBootstrap,
  actor: { kind: StationGrant["operator"]["kind"]; employeeId: string | null }) {
  const database = await getTindioDatabase();
  const cash = await database.getFirstAsync<{payload_json:string}>("SELECT payload_json FROM station_cash_pay_in_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL",identity.organizationId,identity.credential.deviceId);
  if(cash){const saved=stationPayInIntentSchema.parse(JSON.parse(cash.payload_json));assertStationPayInOwner(saved,{organizationId:identity.organizationId,deviceId:identity.credential.deviceId,storeId:station.storeId,registerId:station.registerId,employeeId:actor.employeeId});}
  const row = await database.getFirstAsync<{ operator_kind: string; employee_id: string | null; store_id: string; register_id: string }>(
    "SELECT operator_kind,employee_id,store_id,register_id FROM station_cash_drafts WHERE organization_id=? AND device_id=?",
    identity.organizationId, identity.credential.deviceId);
  if (row && (row.operator_kind !== actor.kind || row.employee_id !== actor.employeeId
    || row.store_id !== station.storeId || row.register_id !== station.registerId)) {
    throw new Error("A saved cart belongs to another operator or station binding. Its original operator must resume or explicitly discard it before switching.");
  }
}

function decodeSavedCart(raw:string){
 const value=JSON.parse(raw);
 if(Array.isArray(value))return {items:value as StationCartItem[],pricing:defaultStationPricing()};
 if(!value||value.version!==1||!Array.isArray(value.items)||Object.keys(value).some(key=>!['version','items','pricing'].includes(key)))throw Error('Saved cart format needs review.');
 return {items:value.items as StationCartItem[],pricing:stationPricingSchema.parse(value.pricing)};
}
export async function loadStationCart(identity:MobileDeviceIdentity,grant:StationGrant,station:StationBootstrap){return (await loadStationCartState(identity,grant,station)).items;}
export async function loadStationCartState(identity: MobileDeviceIdentity, grant: StationGrant, station: StationBootstrap): Promise<{items:StationCartItem[];pricing:StationPricing}> {
  if (station) await assertStationCartAccess(identity, station, { kind: grant.operator.kind, employeeId: operatorId(grant) });
  const database = await getTindioDatabase();
  const row = await database.getFirstAsync<{ operator_kind: string; employee_id: string | null; items_json: string }>(
    "SELECT operator_kind,employee_id,items_json FROM station_cash_drafts WHERE organization_id=? AND device_id=?",
    identity.organizationId, identity.credential.deviceId);
  if (!row) return {items:[],pricing:defaultStationPricing()};
  if (row.operator_kind !== grant.operator.kind || row.employee_id !== operatorId(grant)) {
    throw new Error("Another operator has an unfinished cart on this station. Ask that operator to unlock and finish or clear it.");
  }
  try {
    const state=decodeSavedCart(row.items_json);
    const draft=posStationCashDraftSchema.parse({organizationId:identity.organizationId,deviceId:identity.credential.deviceId,storeId:station.storeId,registerId:station.registerId,operatorKind:grant.operator.kind,employeeId:operatorId(grant),...state});
    return {items:draft.items,pricing:state.pricing};
  } catch { throw new Error("The saved cart needs review. Checkout is blocked to protect transaction custody."); }
}

export async function saveStationCart(identity: MobileDeviceIdentity, station: StationBootstrap, grant: StationGrant, items: StationCartItem[],pricing?:StationPricing) {
  if (items.length) posStationCashDraftSchema.parse({ organizationId: identity.organizationId,
    deviceId: identity.credential.deviceId, storeId: station.storeId, registerId: station.registerId,
    operatorKind: grant.operator.kind, employeeId: operatorId(grant), items,pricing });
  const database = await getTindioDatabase();
  await database.withExclusiveTransactionAsync(async (transaction) => {
    await assertStationDeliveryReady(identity.organizationId,transaction);
    const cash = await transaction.getFirstAsync("SELECT 1 FROM station_cash_pay_in_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL",identity.organizationId,identity.credential.deviceId);
    if(cash)throw new Error("Recover and acknowledge the saved cash addition first.");
    const pending = await transaction.getFirstAsync<{ idempotency_key: string }>(
      "SELECT idempotency_key FROM station_cash_checkout_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL LIMIT 1",
      identity.organizationId, identity.credential.deviceId);
    if (pending) throw new Error("Recover and acknowledge the saved checkout before changing or discarding its cart.");
    const existing = await transaction.getFirstAsync<{ operator_kind: string; employee_id: string | null; store_id: string; register_id: string }>(
      "SELECT operator_kind,employee_id,store_id,register_id FROM station_cash_drafts WHERE organization_id=? AND device_id=?",
      identity.organizationId, identity.credential.deviceId);
    if (existing && (existing.operator_kind !== grant.operator.kind || existing.employee_id !== operatorId(grant)
      || existing.store_id !== station.storeId || existing.register_id !== station.registerId)) {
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
      grant.operator.kind, operatorId(grant), JSON.stringify(pricing?{version:1,items,pricing}:items), new Date().toISOString());
  });
}

export async function loadUnresolvedStationCashIntent(identity: MobileDeviceIdentity): Promise<StationCashIntent | null> {
  const database = await getTindioDatabase();
  await database.runAsync(`UPDATE station_cash_checkout_intents SET state='UNKNOWN',updated_at=?
    WHERE organization_id=? AND device_id=? AND state='SUBMITTING'`,
    new Date().toISOString(), identity.organizationId, identity.credential.deviceId);
  const row = await database.getFirstAsync<StoredStationCashIntent>(`SELECT ${storedIntentColumns}
    FROM station_cash_checkout_intents WHERE organization_id=? AND device_id=?
    AND acknowledged_at IS NULL ORDER BY created_at LIMIT 1`,
    identity.organizationId, identity.credential.deviceId);
  if (!row) return null;
  return restoreStationCashIntent(identity, row);
}

function restoreStationCashIntent(identity: MobileDeviceIdentity, row: StoredStationCashIntent): StationCashIntent {
  try {
    const payload = JSON.parse(row.payload_json) as StationCashIntent["payload"];
    if (payload.idempotencyKey !== row.idempotency_key || !Array.isArray(payload.items)) throw new Error();
    const intent: StationCashIntent = { organizationId: identity.organizationId, deviceId: identity.credential.deviceId,
      idempotencyKey: row.idempotency_key, operatorKind: row.operator_kind,
      originalSessionId: row.operator_session_id, storeId: row.store_id, registerId: row.register_id,
      currencyCode: row.currency_code, employeeId: row.employee_id, payload, state: row.state };
    const matchesSavedOutcome = (result: ReturnType<typeof posStationCashCheckoutOutcomeSuccessSchema.parse>) =>
      stationCashOutcomeMatchesIntent(intent, result, {
        organizationId: intent.organizationId, deviceId: intent.deviceId,
        storeId: intent.storeId, registerId: intent.registerId,
        // This is historical response context, not a fresh operator grant.
        currentSessionId: result.currentOperatorSessionId,
      });
    let completion: StationCashIntent["completion"];
    if (row.state === "CANCELLED") {
      const result = posStationCashCheckoutOutcomeSuccessSchema.parse(JSON.parse(row.result_json ?? "null"));
      if (result.status !== "CANCELLED" || !matchesSavedOutcome(result)) throw new Error();
    }
    if (row.state === "COMPLETED") {
      const result: unknown = JSON.parse(row.result_json ?? "null");
      const direct = posStationCashCheckoutSuccessSchema.safeParse(result);
      const recovered = posStationCashCheckoutOutcomeSuccessSchema.safeParse(result);
      if (direct.success && stationCashCompletionMatchesIntent(intent, direct.data)) completion = direct.data;
      else if (recovered.success && recovered.data.status === "COMPLETED" && matchesSavedOutcome(recovered.data)) completion = recovered.data;
      else throw new Error();
    }
    return { ...intent, completion };
  } catch { throw new Error("A saved checkout needs manual recovery. Do not start another sale."); }
}

export async function prepareStationCashIntent(identity: MobileDeviceIdentity, station: StationBootstrap,
  grant: StationGrant, payload: StationCashIntent["payload"], currencyCode: string | null = null) {
  if (currencyCode !== null && !/^[A-Z]{3}$/.test(currencyCode)) throw new Error("Invalid checkout currency.");
  const database = await getTindioDatabase();
  await database.withExclusiveTransactionAsync(async (transaction) => {
    await assertStationDeliveryReady(identity.organizationId,transaction);
    const cash = await transaction.getFirstAsync("SELECT 1 FROM station_cash_pay_in_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL",identity.organizationId,identity.credential.deviceId);
    if(cash)throw new Error("Recover and acknowledge the saved cash addition first.");
    const existing = await transaction.getFirstAsync<{ idempotency_key: string }>(
      `SELECT idempotency_key FROM station_cash_checkout_intents
       WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL LIMIT 1`,
      identity.organizationId, identity.credential.deviceId);
    if (existing) throw new Error("Resolve the previous checkout before starting another sale.");
    const draft = await transaction.getFirstAsync<{ operator_kind: string; employee_id: string | null;
      store_id: string; register_id: string; items_json: string }>(
      "SELECT operator_kind,employee_id,store_id,register_id,items_json FROM station_cash_drafts WHERE organization_id=? AND device_id=?",
      identity.organizationId, identity.credential.deviceId);
    if (!draft || draft.operator_kind !== grant.operator.kind || draft.employee_id !== operatorId(grant)
      || draft.store_id !== station.storeId || draft.register_id !== station.registerId) {
      throw new Error("The saved cart is missing or belongs to another operator. Review it before checkout.");
    }
    const saved=decodeSavedCart(draft.items_json);
    if(!stationPricingMatches(saved.pricing,payload.pricing))throw Error('Saved tax or discount changed. Review checkout.');
    if (!stationCheckoutLinesMatch(saved.items,payload.items)) throw new Error("The saved cart changed. Review it before checkout.");
    const now = new Date().toISOString();
    await transaction.runAsync(`INSERT INTO station_cash_checkout_intents
      (organization_id,device_id,idempotency_key,store_id,register_id,operator_kind,employee_id,
       operator_session_id,payload_json,currency_code,state,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,'PREPARED',?,?)`,
      identity.organizationId, identity.credential.deviceId, payload.idempotencyKey,
      station.storeId, station.registerId, grant.operator.kind, operatorId(grant),
      grant.sessionId, JSON.stringify(payload), currencyCode, now, now);
  });
}

export async function acknowledgeStationCashIntent(identity: MobileDeviceIdentity, grant: StationGrant, key: string) {
  const database = await getTindioDatabase();
  await database.withExclusiveTransactionAsync(async (transaction) => {
    const cash = await transaction.getFirstAsync("SELECT 1 FROM station_cash_pay_in_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL",identity.organizationId,identity.credential.deviceId);
    if(cash)throw new Error("Recover and acknowledge the saved cash addition first.");
    const row = await transaction.getFirstAsync<StoredStationCashIntent>(`SELECT ${storedIntentColumns} FROM station_cash_checkout_intents
      WHERE organization_id=? AND device_id=? AND idempotency_key=? AND acknowledged_at IS NULL`,
      identity.organizationId, identity.credential.deviceId, key);
    if (!row || !["COMPLETED", "CANCELLED"].includes(row.state)
      || row.operator_kind !== grant.operator.kind || row.employee_id !== operatorId(grant)) {
      throw new Error("This checkout cannot be acknowledged by the current operator.");
    }
    restoreStationCashIntent(identity, row);
    await transaction.runAsync("UPDATE station_offline_checkout_intents SET state=?,acknowledged_at=? WHERE organization_id=? AND device_id=? AND idempotency_key=? AND acknowledged_at IS NULL",row.state==="COMPLETED"?"ACCEPTED":"CANCELLED",new Date().toISOString(),identity.organizationId,identity.credential.deviceId,key);
    await transaction.runAsync(`UPDATE station_cash_checkout_intents SET acknowledged_at=?,updated_at=?
      WHERE organization_id=? AND device_id=? AND idempotency_key=?`,
      new Date().toISOString(), new Date().toISOString(), identity.organizationId, identity.credential.deviceId, key);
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
    const cash = await transaction.getFirstAsync("SELECT 1 FROM station_cash_pay_in_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL",identity.organizationId,identity.credential.deviceId);
    if(cash)throw new Error("Recover and acknowledge the saved cash addition first.");
    const row = await transaction.getFirstAsync<{ state: string }>(
      "SELECT state FROM station_cash_checkout_intents WHERE organization_id=? AND device_id=? AND idempotency_key=?",
      identity.organizationId, identity.credential.deviceId, key);
    if (!row || !["PREPARED", "SUBMITTING", "UNKNOWN", "COMPLETED"].includes(row.state)) {
      throw new Error("STATION_CHECKOUT_INTENT_MISSING");
    }
    // Completion and draft cleanup committed atomically the first time. A
    // delayed duplicate must not delete a later cart after acknowledgement.
    if (row.state === "COMPLETED") return;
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
