import {assertStationDeliveryReady} from "./station-delivery-custody";
import { getTindioDatabase } from "../../db/database";
import { stationPayInIntentSchema, stationPayInMatches, type StationPayInIntent, type StationPayInOutcome, type StationPayInStore } from "@tindio/contracts/station-operations";
export function stationPayInStore(organizationId: string, deviceId: string): StationPayInStore {
    return {
        async read() {
            const db = await getTindioDatabase();
            const row = await db.getFirstAsync<{
                payload_json: string;
                idempotency_key: string;
            }>("SELECT payload_json,idempotency_key FROM station_cash_pay_in_intents WHERE organization_id=? AND device_id=? AND acknowledged_at IS NULL", organizationId, deviceId);
            if (!row)
                return null;
            const value = stationPayInIntentSchema.parse(JSON.parse(row.payload_json));
            if (value.organizationId !== organizationId || value.deviceId !== deviceId || value.payIn.idempotencyKey !== row.idempotency_key)
                throw new Error("Saved cash scope changed.");
            return value;
        },
        async reserve(value: StationPayInIntent) {
            const intent = stationPayInIntentSchema.parse(value);
            if (intent.organizationId !== organizationId || intent.deviceId !== deviceId || intent.state !== "PENDING")
                throw new Error("Invalid cash scope.");
            const db = await getTindioDatabase();
            await db.withExclusiveTransactionAsync(async (tx) => {
                await assertStationDeliveryReady(organizationId,tx);
                for (const table of ["station_cash_drafts", "station_cash_checkout_intents", "station_cash_pay_in_intents"]) {
                    const row = await tx.getFirstAsync("SELECT 1 FROM " + table + " WHERE organization_id=? AND device_id=?" + (table === "station_cash_drafts" ? "" : " AND acknowledged_at IS NULL") + " LIMIT 1", organizationId, deviceId);
                    if (row)
                        throw new Error("Finish saved work before adding cash.");
                }
                await tx.runAsync("INSERT INTO station_cash_pay_in_intents(organization_id,device_id,idempotency_key,payload_json) VALUES(?,?,?,?)", organizationId, deviceId, intent.payIn.idempotencyKey, JSON.stringify(intent));
            });
        },
        async settle(key: string, result: StationPayInOutcome) {
            const db = await getTindioDatabase();
            await db.withExclusiveTransactionAsync(async (tx) => {
                const row = await tx.getFirstAsync<{
                    payload_json: string;
                    idempotency_key: string;
                }>("SELECT payload_json,idempotency_key FROM station_cash_pay_in_intents WHERE organization_id=? AND device_id=? AND idempotency_key=? AND acknowledged_at IS NULL", organizationId, deviceId, key);
                const intent = stationPayInIntentSchema.parse(JSON.parse(row?.payload_json ?? "null"));
                if (intent.payIn.idempotencyKey !== key || intent.organizationId !== organizationId || intent.deviceId !== deviceId)
                    throw new Error("Saved cash scope changed.");
                if (!stationPayInMatches(intent, result) || result.status === "UNRESOLVED")
                    throw new Error("Cash outcome changed.");
                if (intent.result && (intent.result.status !== result.status || intent.result.movementId !== result.movementId || intent.result.createdAt !== result.createdAt))
                    throw new Error("Conflicting cash outcome needs review.");
                const next = stationPayInIntentSchema.parse({ ...intent, state: result.status, result });
                await tx.runAsync("UPDATE station_cash_pay_in_intents SET payload_json=? WHERE organization_id=? AND device_id=? AND idempotency_key=? AND acknowledged_at IS NULL", JSON.stringify(next), organizationId, deviceId, key);
            });
        },
        async acknowledge(key: string, employeeId: string) {
            const db = await getTindioDatabase();
            await db.withExclusiveTransactionAsync(async (tx) => {
                const row = await tx.getFirstAsync<{
                    payload_json: string;
                    idempotency_key: string;
                }>("SELECT payload_json,idempotency_key FROM station_cash_pay_in_intents WHERE organization_id=? AND device_id=? AND idempotency_key=? AND acknowledged_at IS NULL", organizationId, deviceId, key);
                const intent = stationPayInIntentSchema.parse(JSON.parse(row?.payload_json ?? "null"));
                if (intent.payIn.idempotencyKey !== key || intent.organizationId !== organizationId || intent.deviceId !== deviceId)
                    throw new Error("Saved cash scope changed.");
                if (intent.employeeId !== employeeId || intent.state === "PENDING")
                    throw new Error("Cash addition is not ready for acknowledgement.");
                await tx.runAsync("UPDATE station_cash_pay_in_intents SET acknowledged_at=? WHERE organization_id=? AND device_id=? AND idempotency_key=? AND acknowledged_at IS NULL", new Date().toISOString(), organizationId, deviceId, key);
            });
        }
    };
}
