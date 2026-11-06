import { z } from "zod";

export const stationSessionSchema = z.object({
  sessionId: z.uuid(),
  organizationId: z.uuid(),
  storeId: z.uuid(),
  registerId: z.uuid(),
  deviceId: z.uuid(),
  deviceName: z.string(),
  operatorKind: z.enum(["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR"]),
  employeeId: z.uuid().nullable(),
  verificationMethod: z.enum(["ONLINE_PIN", "OFFLINE_PIN"]),
  openedAt: z.string(),
  lastSeenAt: z.string(),
  expiresAt: z.string(),
  lockedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  revokeReason: z.string().nullable(),
  state: z.enum(["OPEN", "LOCKED", "REVOKED", "EXPIRED"]),
});
export type StationSession = z.infer<typeof stationSessionSchema>;

export const stationSessionsResponseSchema = z.object({
  ok: z.literal(true),
  organizationId: z.uuid(),
  storeId: z.uuid().nullable(),
  sessions: z.array(stationSessionSchema).max(100),
});

export const revokeStationSessionResponseSchema = z.object({
  ok: z.literal(true),
  sessionId: z.uuid(),
  revokedAt: z.string(),
  alreadyRevoked: z.boolean(),
});
