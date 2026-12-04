import type { SQLiteDatabase } from "expo-sqlite";
import { stationOutagePermitSchema, stationOutageEventSchema, type StationOutagePermit, type StationOutageEvent } from "@tindio/contracts/station-outage";
import { stationOfflineWorkspaceSchema, type StationOfflineWorkspace } from "@tindio/contracts/station-offline-workspace";
import { readStationOutageAcceptance } from "../../../modules/tindio-offline-verifier";
import { getTindioDatabase } from "../../db/database";
import { enqueueSaleCompletedEvent, readOutboxEventForKey } from "../../db/outbox";
import type { DurableSaleSnapshotV2, NewDurableOutboxEvent } from "../outbox/outbox-types";
import { stationOutageReplayEvent } from "./station-outage-event";
import { offlineWorkspaceDigest } from "./station-offline-workspace-store";

export type StationOutageContext = { permit: StationOutagePermit; workspace: StationOfflineWorkspace; workspaceJson: string; signedPermit: string; employeeName: string };
type Input = { eventId: string; idempotencyKey: string; items: StationOutageEvent["checkout"]["items"]; tenderedMinor: number };

export async function persistStationOutagePermit(context: StationOutageContext) {
  const p = stationOutagePermitSchema.parse(context.permit);
  const db = await getTindioDatabase();
  await db.withExclusiveTransactionAsync(async tx => {
    const old = await tx.getFirstAsync<{ claims_json: string; signed_permit: string; workspace_json: string }>("SELECT claims_json,signed_permit,workspace_json FROM station_outage_permits WHERE permit_id=?", p.permitId);
    const claims = JSON.stringify(p);
    if (old && (old.claims_json !== claims || old.signed_permit !== context.signedPermit || old.workspace_json !== context.workspaceJson)) throw Error("OUTAGE_EVIDENCE_MISMATCH");
    if (!old) await tx.runAsync("INSERT INTO station_outage_permits(permit_id,organization_id,device_id,claims_json,signed_permit,workspace_json,max_sales,max_sale_minor,max_total_minor) VALUES(?,?,?,?,?,?,?,?,?)",
      p.permitId, p.organizationId, p.deviceId, claims, context.signedPermit, context.workspaceJson, p.maxSales, p.maxSaleMinor, p.maxTotalMinor);
  });
}

function preparedSale(context: StationOutageContext, input: Input, elapsedMs: number): NewDurableOutboxEvent {
  const p = stationOutagePermitSchema.parse(context.permit), w = stationOfflineWorkspaceSchema.parse(JSON.parse(context.workspaceJson));
  if (JSON.stringify(w) !== JSON.stringify(context.workspace)
    || w.organizationId !== p.organizationId || w.deviceId !== p.deviceId || w.employeeId !== p.employeeId
    || w.storeId !== p.storeId || w.registerId !== p.registerId || w.operatorSessionId !== p.operatorSessionId
    || w.policyId !== p.policyId || w.policyVersion !== p.policyVersion || w.permissionVersion !== p.permissionVersion
    || w.shiftId !== p.shiftId || w.currencyCode !== p.currencyCode || !context.employeeName.trim()) throw Error("OUTAGE_EVIDENCE_MISMATCH");
  const lines = input.items.map((item, index) => {
    const product = w.items.find(product => product.productId === item.productId && product.variantId === item.variantId);
    if (!product || product.isVariablePrice || product.allowFractionalQuantity || (product.modifierGroups?.length ?? 0) > 0) throw Error("UNSUPPORTED_OFFLINE_CART");
    const total = product.priceMinor * item.quantity;
    if (!Number.isSafeInteger(total) || total <= 0) throw Error("UNSUPPORTED_OFFLINE_CART");
    return { lineNumber: index + 1, productId: item.productId, variantId: item.variantId, productName: product.name,
      variantName: null, sku: product.sku, barcode: product.barcode, unit: product.unit,
      quantity: item.quantity, unitPriceMinor: product.priceMinor, modifierTotalMinor: 0, lineTotalMinor: total };
  });
  const total = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0), method = w.cashPaymentMethods[0];
  const createdAt = new Date(p.issuedAtSec * 1000 + elapsedMs).toISOString();
  const reference = `OFF-${input.idempotencyKey.replaceAll("-", "").slice(0, 10).toUpperCase()}`;
  stationOutageEventSchema.parse({ version: 1, mode: p.mode, permitId: p.permitId, processNonce: p.processNonce, elapsedMs,
    eventId: input.eventId, deviceSequence: 1, localReceiptReference: reference, createdAt,
    employeeId: p.employeeId, shiftId: p.shiftId, expectedTotalMinor: total, currencyCode: p.currencyCode,
    checkout: { idempotencyKey: input.idempotencyKey, items: input.items, cash: { paymentMethodId: method.id, tenderedMinor: input.tenderedMinor } } });
  if (total > p.maxSaleMinor || elapsedMs >= (p.expiresAtSec - p.issuedAtSec) * 1000) throw Error("OUTAGE_LIMIT_EXCEEDED");
  const snapshot: DurableSaleSnapshotV2 = { version: 2, capturedAt: createdAt, organizationId: p.organizationId,
    deviceId: p.deviceId, storeId: p.storeId, registerId: p.registerId, shiftId: p.shiftId, employeeId: p.employeeId,
    employeeName: context.employeeName, organizationName: w.organizationName, storeName: w.storeName, registerName: w.registerName,
    currencyCode: p.currencyCode, localReceiptReference: reference, subtotalMinor: total, discountMinor: 0, taxMinor: 0,
    totalMinor: total, tenderedMinor: input.tenderedMinor, changeMinor: input.tenderedMinor - total,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0), discount: null, tax: null,
    payment: { methodId: method.id, methodName: method.name, methodType: "CASH" }, lines };
  return { eventId: input.eventId, organizationId: p.organizationId, deviceId: p.deviceId, storeId: p.storeId,
    registerId: p.registerId, shiftId: p.shiftId, idempotencyKey: input.idempotencyKey, localReference: reference, createdAt, snapshot,
    payload: { checkout: { storeId: p.storeId, registerId: p.registerId, idempotencyKey: input.idempotencyKey,
      customerId: null, loyaltyRedemptionPoints: 0, discountId: null, taxRateId: null, diningOptionId: null, openTicketId: null,
      offlineExpectedTotalMinor: total, items: input.items.map(item => ({ ...item, unitPriceMinor: null, modifierOptionIds: [], itemNote: null })),
      payments: [{ paymentMethodId: method.id, tenderedAmount: (input.tenderedMinor / 100).toFixed(2), referenceNumber: "", note: "" }] },
      offline: { localReceiptReference: reference, createdAt, shiftId: p.shiftId, deviceId: p.deviceId,
        outage: { version: 1, mode: p.mode, permitId: p.permitId, processNonce: p.processNonce, elapsedMs } } } };
}

export async function acceptStationOutageCashSale(context: StationOutageContext, input: Input,
  onAccepted: (transaction: SQLiteDatabase) => Promise<void>,
  beforeEnqueue?: (transaction: SQLiteDatabase) => Promise<void>) {
  const p = context.permit;
  const existing = await readOutboxEventForKey(p.organizationId, input.idempotencyKey);
  if (existing) {
    const event = stationOutageReplayEvent(existing);
    if (!event || existing.eventId !== input.eventId || existing.deviceId !== p.deviceId || event.permitId !== p.permitId
      || event.processNonce !== p.processNonce || event.employeeId !== p.employeeId || event.shiftId !== p.shiftId
      || event.currencyCode !== p.currencyCode || event.checkout.cash.tenderedMinor !== input.tenderedMinor
      || JSON.stringify(event.checkout.items) !== JSON.stringify(input.items)) throw Error("REPLAY_IDENTITY_CONFLICT");
    return existing;
  }
  if (typeof onAccepted !== "function") throw Error("CUSTODY_NOT_PREPARED");
  const proof = await readStationOutageAcceptance(p.permitId);
  if (proof.permitId !== p.permitId || proof.processNonce !== p.processNonce
    || JSON.stringify(stationOutagePermitSchema.parse(JSON.parse(proof.claimsJson))) !== JSON.stringify(stationOutagePermitSchema.parse(p))
    || await offlineWorkspaceDigest(context.workspaceJson) !== p.workspaceSha256) throw Error("OUTAGE_AUTHORITY_UNAVAILABLE");
  const sale = preparedSale(context, input, proof.elapsedMs);
  const event = await enqueueSaleCompletedEvent(sale, async tx => {
    // This transaction already owns the receipt and FIFO row. Failure rolls all of them back.
    const row = await tx.getFirstAsync<{ claims_json: string; workspace_json: string; signed_permit: string }>("SELECT claims_json,workspace_json,signed_permit FROM station_outage_permits WHERE permit_id=? AND state='OPEN'", p.permitId);
    if (!row || row.claims_json !== JSON.stringify(p) || row.workspace_json !== context.workspaceJson || row.signed_permit !== context.signedPermit) throw Error("OUTAGE_EVIDENCE_MISMATCH");
    const pending = await tx.getFirstAsync(`SELECT 1 FROM checkout_intents WHERE state IN ('PREPARED','SUBMITTING','UNKNOWN')
      UNION ALL SELECT 1 FROM station_cash_checkout_intents WHERE acknowledged_at IS NULL
      UNION ALL SELECT 1 FROM station_cash_pay_in_intents WHERE acknowledged_at IS NULL
      UNION ALL SELECT 1 FROM station_offline_checkout_intents WHERE acknowledged_at IS NULL
      UNION ALL SELECT 1 FROM account_financial_actions WHERE acknowledged_at IS NULL LIMIT 1`);
    if (pending) throw Error("EARLIER_CUSTODY_UNRESOLVED");
    const prior = await tx.getAllAsync<{ event_id: string; state: string; organization_id: string; device_id: string; payload_json: string }>("SELECT event_id,state,organization_id,device_id,payload_json FROM outbox_events WHERE state<>'SYNCED' AND event_id<>?", input.eventId);
    if (prior.some(event => event.state !== "LOCAL_PENDING" || event.organization_id !== p.organizationId || event.device_id !== p.deviceId || JSON.parse(event.payload_json).offline?.outage?.permitId !== p.permitId)) throw Error("EARLIER_CUSTODY_UNRESOLVED");
    const updated = await tx.runAsync("UPDATE station_outage_permits SET used_sales=used_sales+1,used_total_minor=used_total_minor+? WHERE permit_id=? AND state='OPEN' AND used_sales<max_sales AND ?<=max_sale_minor AND used_total_minor<=max_total_minor-?",
      sale.snapshot.totalMinor, p.permitId, sale.snapshot.totalMinor, sale.snapshot.totalMinor);
    if (updated.changes !== 1) throw Error("OUTAGE_LIMIT_EXCEEDED");
    const sequence = await tx.getFirstAsync<{ device_sequence: number }>("SELECT device_sequence FROM outbox_events WHERE event_id=?", input.eventId);
    const accepted = stationOutageEventSchema.parse({ permitId: proof.permitId, processNonce: proof.processNonce, elapsedMs: proof.elapsedMs, version: 1, mode: p.mode,
      eventId: input.eventId, deviceSequence: sequence?.device_sequence, createdAt: sale.createdAt,
      localReceiptReference: sale.localReference, employeeId: p.employeeId, shiftId: p.shiftId,
      expectedTotalMinor: sale.snapshot.totalMinor, currencyCode: p.currencyCode,
      checkout: { idempotencyKey: input.idempotencyKey, items: input.items,
        cash: { paymentMethodId: context.workspace.cashPaymentMethods[0].id, tenderedMinor: input.tenderedMinor } } });
    await tx.runAsync("INSERT INTO station_outage_events(event_id,permit_id,idempotency_key,event_json,total_minor) VALUES(?,?,?,?,?)", input.eventId,p.permitId,input.idempotencyKey,JSON.stringify(accepted),sale.snapshot.totalMinor);
    await onAccepted(tx);
    const still = await readStationOutageAcceptance(p.permitId);
    if (still.permitId !== p.permitId || still.processNonce !== p.processNonce || still.elapsedMs < proof.elapsedMs) throw Error("OUTAGE_AUTHORITY_UNAVAILABLE");
  }, beforeEnqueue);
  const replay = event && stationOutageReplayEvent(event);
  if (!event || !replay || event.eventId !== input.eventId || event.deviceId !== p.deviceId
    || replay.permitId !== p.permitId || replay.processNonce !== p.processNonce
    || replay.checkout.cash.tenderedMinor !== input.tenderedMinor
    || JSON.stringify(replay.checkout.items) !== JSON.stringify(input.items)) throw Error("REPLAY_IDENTITY_CONFLICT");
  return event;
}

export async function assertSavedStationOutageEvent(event: StationOutageEvent) {
  const row = await (await getTindioDatabase()).getFirstAsync<{ event_json: string }>("SELECT event_json FROM station_outage_events WHERE event_id=? AND permit_id=? AND idempotency_key=?", event.eventId,event.permitId,event.checkout.idempotencyKey);
  if (!row || JSON.stringify(stationOutageEventSchema.parse(JSON.parse(row.event_json))) !== JSON.stringify(event)) throw Error("OUTAGE_EVIDENCE_MISMATCH");
}

export async function readStationOutageClosure(permit: StationOutagePermit): Promise<{
  permitId: string; acceptedEvents: { eventId: string; idempotencyKey: string }[]; acceptedTotalMinor: number;
}> {
  const db = await getTindioDatabase();
  let captured: { permitId: string; acceptedEvents: { eventId: string; idempotencyKey: string }[]; acceptedTotalMinor: number } | undefined;
  await db.withExclusiveTransactionAsync(async tx => {
  const rows = await tx.getAllAsync<{ event_id: string; idempotency_key: string; total_minor: number; state: string }>(
    "SELECT s.event_id,s.idempotency_key,s.total_minor,o.state FROM station_outage_events s JOIN outbox_events o ON o.event_id=s.event_id WHERE s.permit_id=? ORDER BY s.event_id", permit.permitId);
  const budget = await tx.getFirstAsync<{ claims_json: string; used_sales: number; used_total_minor: number }>("SELECT claims_json,used_sales,used_total_minor FROM station_outage_permits WHERE permit_id=?", permit.permitId);
  const total = rows.reduce((sum, row) => sum + row.total_minor, 0);
  if (!budget || budget.claims_json !== JSON.stringify(permit) || budget.used_sales !== rows.length || budget.used_total_minor !== total || rows.some(row => row.state !== "SYNCED")) throw Error("OUTAGE_UNRESOLVED");
  captured = { permitId: permit.permitId, acceptedEvents: rows.map(row => ({ eventId: row.event_id, idempotencyKey: row.idempotency_key })), acceptedTotalMinor: total };
  });
  if (!captured) throw Error("OUTAGE_UNRESOLVED");
  return captured;
}
