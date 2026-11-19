import { z } from "zod";
import { operatorAttributionKindSchema, operatorAttributionSchema } from
  "@/features/audit/operator-attribution";

export const stationAccessHistoryResponseSchema = z.object({
  ok: z.literal(true),
  organizationId: z.uuid(),
  storeId: z.uuid().nullable(),
  operatorKind: operatorAttributionKindSchema.nullable(),
  events: z.array(z.object({
    eventId: z.uuid(),
    organizationId: z.uuid(),
    storeId: z.uuid().nullable(),
    deviceId: z.uuid().nullable(),
    operatorSessionId: z.uuid().nullable(),
    actorEmployeeId: z.uuid().nullable(),
    operator: operatorAttributionSchema,
    eventCode: z.string().max(100),
    reasonCode: z.string().max(100).nullable(),
    policyVersion: z.number().int().positive().nullable(),
    createdAt: z.string(),
  })).max(100),
});

export type StationAccessEvent = z.infer<typeof stationAccessHistoryResponseSchema>["events"][number];
