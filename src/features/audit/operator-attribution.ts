import { z } from "zod";

export const operatorAttributionKindSchema = z.enum([
  "INDIVIDUAL_OPERATOR",
  "SHARED_LOCATION_OPERATOR",
  "LEGACY_EMPLOYEE",
  "LEGACY_UNATTRIBUTED",
]);

export const operatorAttributionSchema = z.object({
  kind: operatorAttributionKindSchema,
  integrity: z.enum(["VERIFIED", "LEGACY", "BROKEN"]),
  operatorSessionId: z.uuid().nullable(),
  employeeId: z.uuid().nullable(),
  label: z.string().min(1),
});

export type OperatorAttribution = z.infer<typeof operatorAttributionSchema>;
export type OperatorAttributionKind = z.infer<typeof operatorAttributionKindSchema>;

export function operatorAttributionDescription(operator: OperatorAttribution) {
  const mode = operator.kind === "SHARED_LOCATION_OPERATOR"
    ? "Shared location"
    : operator.kind === "INDIVIDUAL_OPERATOR"
      ? "Individual operator"
      : operator.kind === "LEGACY_EMPLOYEE"
        ? "Legacy employee"
        : "Legacy unattributed";
  return `${operator.label} · ${mode} · ${operator.integrity.toLowerCase()}`;
}
