import { z } from "zod";

export const employeePinReadinessResponseSchema = z.object({
  ok: z.literal(true),
  organizationId: z.uuid(),
  employees: z.array(z.object({
    employeeId: z.uuid(),
    pinIsSet: z.boolean(),
  })),
});
