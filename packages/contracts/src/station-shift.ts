import { z } from "zod";

import { posOperatorGrantRequestSchema } from "@tindio/contracts/station-operator";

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
