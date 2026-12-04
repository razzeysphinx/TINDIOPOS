import { z } from "zod";

import { posOperatorGrantRequestSchema } from "@tindio/contracts/station-operator";

export const POS_STATION_SECTIONS = [
  { id: "sell", label: "Sell" }, { id: "receipts", label: "Receipts" },
  { id: "shift", label: "Shift and cash" },
  {id:"tickets",label:"Open tickets"},{id:"transfers",label:"Incoming stock"},{id:"time-clock",label:"Time clock"},{id:"support",label:"Help and recovery"},
] as const;
export type PosStationSection = typeof POS_STATION_SECTIONS[number]["id"];
export function createStationActionGate() {
  let active = false;
  return { tryAcquire(): (() => void) | null {
    if (active) return null;
    active = true;
    let released = false;
    return () => { if (!released) { released = true; active = false; } };
  } };
}
export type StationActionGate = ReturnType<typeof createStationActionGate>;
export const POS_STATION_CASH_HANDOFF = "Cash pay-out requires an authorized manager in Back Office. Cash pay-in is available here only when the station service confirms your eligibility.";

export const POS_STATION_SHIFT_STATUS_PATH = "/api/pos/v2/station/shifts/status" as const;
export const POS_STATION_SHIFT_OPEN_PATH = "/api/pos/v2/station/shifts/open" as const;
export const POS_STATION_SHIFT_CLOSE_PATH = "/api/pos/v2/station/shifts/close" as const;

export const posStationShiftStatusRequestSchema = posOperatorGrantRequestSchema.strict();
export const posStationShiftOpenRequestSchema = posOperatorGrantRequestSchema
  .extend({ openingCashMinor: z.number().int().min(0).safe().max(1_000_000_000_000),
    openingNote: z.string().trim().max(500) }).strict();
export const posStationShiftCloseRequestSchema = posOperatorGrantRequestSchema
  .extend({ shiftId: z.uuid(),
    countedCashMinor: z.number().int().min(0).safe().max(1_000_000_000_000),
    closingNote: z.string().trim().max(500) }).strict();

export const posStationShiftStatusSuccessSchema = z.object({
  ok: z.literal(true), organizationId: z.uuid(), deviceId: z.uuid(),
  storeId: z.uuid(), registerId: z.uuid(), operatorSessionId: z.uuid(),
  shift: z.object({ id: z.uuid(), custodianEmployeeId: z.uuid(),
    openingCashMinor: z.number().int().min(0).safe(),
    openedAt: z.iso.datetime({ offset: true }) }).nullable(),
});
export const posStationShiftOpenSuccessSchema = z.object({
  ok: z.literal(true), shiftId: z.uuid(),
  openedAt: z.iso.datetime({ offset: true }),
  wasReplayed: z.boolean(), operatorSessionId: z.uuid(),
});
export const posStationShiftCloseSuccessSchema = z.object({
  ok: z.literal(true), shiftId: z.uuid(),
  expectedCashMinor: z.number().int().min(0).safe(),
  countedCashMinor: z.number().int().min(0).safe(),
  differenceMinor: z.number().int().safe(),
  closedAt: z.iso.datetime({ offset: true }),
  wasReplayed: z.boolean(), operatorSessionId: z.uuid(),
});
