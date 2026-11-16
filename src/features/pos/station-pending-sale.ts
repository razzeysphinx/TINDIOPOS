import { z } from "zod";

import { posStationCashCheckoutRequestSchema } from "@tindio/contracts/station-checkout";
import { posOperatorKindSchema } from "@tindio/contracts/station-operator";

const DATABASE_NAME = "tindio-station-sales";
const STORE_NAME = "pending-cash-sales";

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
  checkout: posStationCashCheckoutRequestSchema.shape.checkout,
  state: z.enum(["PENDING", "COMPLETED", "CANCELLED"]),
  completion: completionSchema.nullable(),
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
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "scope" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Station storage failed."));
    request.onblocked = () => reject(new Error("Station storage is blocked."));
  });
}

async function transact<T>(mode: IDBTransactionMode,
  action: (store: IDBObjectStore, finish: (value: T) => void,
    fail: (error: unknown) => void) => void): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      let value: T;
      transaction.oncomplete = () => resolve(value);
      transaction.onerror = () => reject(transaction.error ?? new Error("Station storage failed."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Station storage failed."));
      const fail = (error: unknown) => { transaction.abort(); reject(error); };
      try { action(transaction.objectStore(STORE_NAME), (result) => { value = result; }, fail); }
      catch (error) { transaction.abort(); reject(error); }
    });
  } finally { database.close(); }
}

export async function readStationPendingSale(scope: string): Promise<StationPendingSale | null> {
  const raw = await transact<unknown>("readonly", (store, finish) => {
    const request = store.get(scope);
    request.onsuccess = () => finish(request.result);
  });
  return raw === undefined ? null : pendingSaleSchema.parse(raw);
}

export async function reserveStationPendingSale(value: StationPendingSale): Promise<void> {
  pendingSaleSchema.parse(value);
  await transact<void>("readwrite", (store) => { store.add(value); });
}

export async function completeStationPendingSale(
  scope: string, idempotencyKey: string, completion: StationSaleCompletion,
): Promise<StationPendingSale> {
  completionSchema.parse(completion);
  return transact<StationPendingSale>("readwrite", (store, finish, fail) => {
    const request = store.get(scope);
    request.onsuccess = () => {
      try {
        const current = pendingSaleSchema.parse(request.result);
        if (current.checkout.idempotencyKey !== idempotencyKey) {
          throw new Error("Pending sale key changed.");
        }
        const updated: StationPendingSale = { ...current,
          state: "COMPLETED", completion };
        store.put(updated);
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
        if (current.checkout.idempotencyKey !== idempotencyKey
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
        if (current.checkout.idempotencyKey !== idempotencyKey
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
