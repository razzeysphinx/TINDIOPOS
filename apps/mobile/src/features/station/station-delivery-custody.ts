import type {SQLiteDatabase} from "expo-sqlite";
import {getTindioDatabase} from "../../db/database";
export async function assertStationDeliveryReady(organizationId:string,database?:Pick<SQLiteDatabase,"getFirstAsync">){
 const db=database??await getTindioDatabase();
 const row=await db.getFirstAsync<{count:number}>("SELECT (SELECT COUNT(*) FROM outbox_events WHERE organization_id=? AND state<>'SYNCED')+(SELECT COUNT(*) FROM checkout_intents WHERE organization_id=? AND state IN ('PREPARED','SUBMITTING','UNKNOWN'))+(SELECT COUNT(*) FROM station_offline_checkout_intents WHERE organization_id=? AND acknowledged_at IS NULL) AS count",organizationId,organizationId,organizationId);
 if(!row||!Number.isSafeInteger(row.count)||row.count!==0)throw new Error("Saved sales need synchronization or authorized review before new payments or drawer changes. Saved work stays on this device.");
}
