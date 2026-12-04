import { evaluateSupabaseRetirement } from "./phase-i-retirement-gate.mjs";
import { posix } from "node:path";

export const protectedEvidencePrefixes = Object.freeze([
  "supabase/migrations/", "docs/archive/", "docs/architecture/",
  "archive/", "scripts/recovery/", "docs/recovery/",
  "docs/mobile-program/evidence/", "apps/mobile/evidence/",
]);

export function planSupabaseRemoval(evidence, requestedPaths = []) {
  const gate = evaluateSupabaseRetirement(evidence);
  const protectedPaths = requestedPaths.filter((path) => {
    const normalized = posix.normalize(path.replaceAll("\\", "/")).toLowerCase().replace(/\/$/, "");
    if (!normalized || normalized === "." || posix.isAbsolute(normalized) || /^[a-z]:/.test(normalized)
      || normalized === ".." || normalized.startsWith("../")) return true;
    return protectedEvidencePrefixes.some((prefix) => normalized === prefix.slice(0, -1)
      || normalized.startsWith(prefix) || prefix.startsWith(`${normalized}/`));
  });
  return Object.freeze({
    executable: gate.allowed && protectedPaths.length === 0,
    decision: gate.allowed && protectedPaths.length === 0 ? "PLAN_ELIGIBLE_FOR_MANUAL_EXECUTION" : "PLAN_ONLY_DO_NOT_EXECUTE",
    protectedPaths,
    missingRequirements: gate.missingRequirements
  });
}
