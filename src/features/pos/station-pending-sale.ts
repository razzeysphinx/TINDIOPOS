import {stationCheckoutLinesMatch,stationPricingMatches} from "@tindio/contracts/station-cash-catalog";
import {assertLegacyDeliveryResolved} from "@/features/offline/browser-custody";
import {stationPayInIntentSchema, stationPayInMatches, type StationPayInIntent, type StationPayInOutcome} from "@tindio/contracts/station-operations";
import { z } from "zod";

import { posStationCashCheckoutRequestSchema } from "@tindio/contracts/station-checkout";
import { posOperatorKindSchema } from "@tindio/contracts/station-operator";
import { posStationCashDraftSchema, type PosStationCashDraft } from "@tindio/contracts/station-cash-catalog";

const DATABASE_NAME = "tindio-station-sales";
const STORE_NAME = "pending-cash-sales";
const PAY_IN_STORE = "station-cash-pay-ins";
const DRAFT_STORE = "station-cash-drafts";

const completionSchema = z.strictObject({
  saleId: z.uuid(), receiptId: z.uuid(),
  receiptNumber: z.number().int().positive().safe(),
  totalMinor: z.number().int().positive().safe(),
  changeMinor: z.number().int().min(0).safe(),
});

const pendingSaleSchema = z.strictObject({
  scope: z.string().min(1), organizationId: z.uuid(),
  deviceId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(),
  operatorKind: posOperatorKindSchema, employeeId: z.uuid().nullable(),
  originalSessionId: z.uuid(), createdAt: z.iso.datetime(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  checkout: posStationCashCheckoutRequestSchema.shape.checkout,
  state: z.enum(["PENDING", "COMPLETED", "CANCELLED"]),
  completion: completionSchema.nullable(),
}).superRefine((sale, context) => {
  if (sale.scope !== stationSaleScope(sale.organizationId, sale.deviceId)) {
    context.addIssue({ code: "custom", path: ["scope"], message: "Saved station scope does not match." });
  }
  if ((sale.operatorKind === "INDIVIDUAL_OPERATOR") !== (sale.employeeId !== null)) {
    context.addIssue({ code: "custom", path: ["employeeId"], message: "Saved operator attribution does not match." });
  }
  if (sale.state === "COMPLETED") {
    if (!sale.completion || (sale.checkout.expectedTotalMinor!==undefined&&sale.completion.totalMinor!==sale.checkout.expectedTotalMinor) || sale.completion.changeMinor !== sale.checkout.cash.tenderedMinor - sale.completion.totalMinor) {
      context.addIssue({ code: "custom", path: ["completion"], message: "Saved completion does not match the payment." });
    }
  } else if (sale.completion !== null) {
    context.addIssue({ code: "custom", path: ["completion"], message: "Uncompleted checkout contains completion data." });
  }
});

export type StationPendingSale = z.infer<typeof pendingSaleSchema>;
export type StationSaleCompletion = z.infer<typeof completionSchema>;

export function stationSaleScope(organizationId: string, deviceId: string) {
  return `${organizationId}:${deviceId}`;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Station storage is unavailable."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 3);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(PAY_IN_STORE)) database.createObjectStore(PAY_IN_STORE, { keyPath: "scope" });
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "scope" });
      }
      if (!database.objectStoreNames.contains(DRAFT_STORE)) database.createObjectStore(DRAFT_STORE, { keyPath: "scope" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Station storage failed."));
    request.onblocked = () => reject(new Error("Station storage is blocked."));
  });
}

async function transact<T>(mode: IDBTransactionMode,
  action: (store: IDBObjectStore, finish: (value: T) => void,
    fail: (error: unknown) => void, drafts: IDBObjectStore, payIns: IDBObjectStore) => void): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction([STORE_NAME, DRAFT_STORE, PAY_IN_STORE], mode);
      let value: T;
      transaction.oncomplete = () => resolve(value);
      transaction.onerror = () => reject(transaction.error ?? new Error("Station storage failed."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Station storage failed."));
      const fail = (error: unknown) => { transaction.abort(); reject(error); };
      try { action(transaction.objectStore(STORE_NAME), (result) => { value = result; }, fail, transaction.objectStore(DRAFT_STORE), transaction.objectStore(PAY_IN_STORE)); }
      catch (error) { transaction.abort(); reject(error); }
    });
  } finally { database.close(); }
}

export async function readStationPendingSale(scope: string): Promise<StationPendingSale | null> {
  const raw = await transact<unknown>("readonly", (store, finish) => {
    const request = store.get(scope);
    request.onsuccess = () => finish(request.result);
  });
  if (raw === undefined) return null;
  const sale = pendingSaleSchema.parse(raw);
  if (sale.scope !== scope) throw new Error("Saved station scope changed.");
  return sale;
}

export async function reserveStationPendingSale(value: StationPendingSale): Promise<void> {
  await assertLegacyDeliveryResolved();
  pendingSaleSchema.parse(value);
  await transact<void>("readwrite", (store, _finish, fail, drafts, payIns) => {
    const cash = payIns.get(value.scope);
    cash.onsuccess = () => { if (cash.result !== undefined) fail(new Error("Recover and acknowledge the cash addition before checkout.")); };
    const request = drafts.get(value.scope);
    request.onsuccess = () => {
      try {
        const draft = posStationCashDraftSchema.parse(request.result);
        assertDraftOwner(draft, value);
        if(!stationPricingMatches(draft.pricing,value.checkout.pricing))throw Error('Saved tax or discount changed. Review checkout.');
        if (!stationCheckoutLinesMatch(draft.items,value.checkout.items)) throw new Error("Saved cart changed. Review it before checkout.");
        store.add(value);
      } catch (error) { fail(error); }
    };
  });
}

function assertDraftOwner(draft: PosStationCashDraft, actor: Omit<PosStationCashDraft, "items">) {
  if (draft.organizationId !== actor.organizationId || draft.deviceId !== actor.deviceId
    || draft.storeId !== actor.storeId || draft.registerId !== actor.registerId
    || draft.operatorKind !== actor.operatorKind || draft.employeeId !== actor.employeeId) {
    throw new Error("A saved cart belongs to another operator or station binding. Its original operator must resume or discard it.");
  }
}

export async function readStationCashDraft(scope: string): Promise<PosStationCashDraft | null> {
  return transact("readonly", (_store, finish, fail, drafts) => {
    const request = drafts.get(scope);
    request.onsuccess = () => {
      try {
        const draft = request.result === undefined ? null : posStationCashDraftSchema.parse(request.result);
        if (draft && stationSaleScope(draft.organizationId, draft.deviceId) !== scope) throw new Error("Saved cart scope changed.");
        finish(draft);
      } catch (error) { fail(error); }
    };
  });
}

export async function saveStationCashDraft(actor: Omit<PosStationCashDraft, "items">, items: PosStationCashDraft["items"]) {
  await assertLegacyDeliveryResolved();
  const scope = stationSaleScope(actor.organizationId, actor.deviceId);
  if (items.length) posStationCashDraftSchema.parse({ ...actor, items });
  await transact<void>("readwrite", (store, _finish, fail, drafts,payIns) => {
    const cash=payIns.get(scope);cash.onsuccess=()=>{if(cash.result!==undefined)fail(new Error("Recover the saved cash addition before changing the cart."));};
    const pending = store.get(scope);
    pending.onsuccess = () => {
      try {
        if (pending.result !== undefined) throw new Error("Recover and acknowledge the saved checkout before changing or discarding its cart.");
        const existing = drafts.get(scope);
        existing.onsuccess = () => {
          try {
            if (existing.result !== undefined) assertDraftOwner(posStationCashDraftSchema.parse(existing.result), actor);
            if (items.length) drafts.put({ ...actor, items, scope }); else drafts.delete(scope);
          } catch (error) { fail(error); }
        };
      } catch (error) { fail(error); }
    };
  });
}

export async function completeStationPendingSale(
  scope: string, idempotencyKey: string, completion: StationSaleCompletion,
): Promise<StationPendingSale> {
  completionSchema.parse(completion);
  return transact<StationPendingSale>("readwrite", (store, finish, fail, drafts) => {
    const request = store.get(scope);
    request.onsuccess = () => {
      try {
        const current = pendingSaleSchema.parse(request.result);
        if (current.scope !== scope || current.checkout.idempotencyKey !== idempotencyKey
          || current.state === "CANCELLED") {
          throw new Error("Pending sale key changed.");
        }
        if (current.state === "COMPLETED" && Object.keys(completion).some((field) =>
          completion[field as keyof StationSaleCompletion] !== current.completion?.[field as keyof StationSaleCompletion])) {
          throw new Error("Saved completion changed. Keep the original result for review.");
        }
        const updated = pendingSaleSchema.parse({ ...current, state: "COMPLETED", completion });
        store.put(updated);
        drafts.delete(scope);
        finish(updated);
      } catch (error) {
        fail(error);
      }
    };
  });
}

export async function cancelStationPendingSale(
  scope: string, idempotencyKey: string,
): Promise<StationPendingSale> {
  return transact<StationPendingSale>("readwrite", (store, finish, fail) => {
    const request = store.get(scope);
    request.onsuccess = () => {
      try {
        const current = pendingSaleSchema.parse(request.result);
        if (current.scope !== scope || current.checkout.idempotencyKey !== idempotencyKey
          || current.state !== "PENDING") {
          throw new Error("Pending sale key changed.");
        }
        const updated: StationPendingSale = { ...current,
          state: "CANCELLED", completion: null };
        store.put(updated);
        finish(updated);
      } catch (error) { fail(error); }
    };
  });
}

export async function acknowledgeStationSale(
  scope: string, idempotencyKey: string,
): Promise<void> {
  await transact<void>("readwrite", (store, _finish, fail) => {
    const request = store.get(scope);
    request.onsuccess = () => {
      try {
        const current = pendingSaleSchema.parse(request.result);
        if (current.scope !== scope || current.checkout.idempotencyKey !== idempotencyKey
          || !["COMPLETED", "CANCELLED"].includes(current.state)) {
          throw new Error("Only a resolved sale may be acknowledged.");
        }
        store.delete(scope);
      } catch (error) {
        fail(error);
      }
    };
  });
}


export async function readStationPayIn(scope:string):Promise<StationPayInIntent|null> {
  return transact("readonly",(_store,finish,fail,_drafts,payIns)=>{
    const request=payIns.get(scope);request.onsuccess=()=>{try{
      if(request.result===undefined){finish(null);return;}
      const intent=stationPayInIntentSchema.parse(request.result);
      if(stationSaleScope(intent.organizationId,intent.deviceId)!==scope)throw new Error("Cash addition scope changed.");
      finish(intent);
    }catch(error){fail(error);}};
  });
}
export async function reserveStationPayIn(value:StationPayInIntent){
  await assertLegacyDeliveryResolved();
  const intent=stationPayInIntentSchema.parse(value);if(intent.state!=="PENDING")throw new Error("Invalid new cash addition.");
  const scope=stationSaleScope(intent.organizationId,intent.deviceId);
  await transact<void>("readwrite",(sales,_finish,fail,drafts,payIns)=>{
    for(const store of [sales,drafts,payIns]){const request=store.get(scope);request.onsuccess=()=>{if(request.result!==undefined)fail(new Error("Finish saved work before adding cash."));};}
    payIns.add({...intent,scope});
  });
}
export async function settleStationPayIn(scope:string,key:string,result:StationPayInOutcome){
  await transact<void>("readwrite",(_sales,_finish,fail,_drafts,payIns)=>{
    const request=payIns.get(scope);request.onsuccess=()=>{try{
      const intent=stationPayInIntentSchema.parse(request.result);
      if(intent.payIn.idempotencyKey!==key||!stationPayInMatches(intent,result)||result.status==="UNRESOLVED")throw new Error("Cash outcome changed.");
      if(intent.result&&(intent.result.status!==result.status||intent.result.movementId!==result.movementId||intent.result.createdAt!==result.createdAt))throw new Error("Conflicting cash outcome needs review.");
      payIns.put({...stationPayInIntentSchema.parse({...intent,state:result.status,result}),scope});
    }catch(error){fail(error);}};
  });
}
export async function acknowledgeStationPayIn(scope:string,key:string,employeeId:string){
  await transact<void>("readwrite",(_sales,_finish,fail,_drafts,payIns)=>{const request=payIns.get(scope);request.onsuccess=()=>{try{
    const intent=stationPayInIntentSchema.parse(request.result);
    if(intent.state==="PENDING"||intent.employeeId!==employeeId||intent.payIn.idempotencyKey!==key)throw new Error("Cash addition is not ready for acknowledgement.");
    payIns.delete(scope);
  }catch(error){fail(error);}};});
}
