import { z } from "zod";

export const stationAccessHistoryResponseSchema = z.object({
  ok: z.literal(true),
  organizationId: z.uuid(),
  storeId: z.uuid().nullable(),
  events: z.array(z.object({
    eventId: z.uuid(),
    organizationId: z.uuid(),
    storeId: z.uuid().nullable(),
    deviceId: z.uuid().nullable(),
    operatorSessionId: z.uuid().nullable(),
    actorEmployeeId: z.uuid().nullable(),
    eventCode: z.string().max(100),
    reasonCode: z.string().max(100).nullable(),
    policyVersion: z.number().int().positive().nullable(),
    createdAt: z.string(),
  })).max(100),
});

export type StationAccessEvent = z.infer<typeof stationAccessHistoryResponseSchema>["events"][number];
