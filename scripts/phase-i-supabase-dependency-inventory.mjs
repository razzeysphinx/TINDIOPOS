const normalized = (path) => path.replaceAll("\\", "/");

export function classifySupabaseDependency(path) {
  const file = normalized(path);
  if (/^(archive\/|scripts\/recovery\/|docs\/(?:archive|recovery)\/|supabase\/migrations\/)/.test(file)) return "HISTORICAL_EVIDENCE_PRESERVE";
  if (/^(src\/lib\/(?:database|auth)\/|apps\/mobile\/src\/(?:features\/session|lib)\/|apps\/backend\/src\/(?:auth|pos)\/)/.test(file)) return "ACTIVE_RUNTIME";
  if (/^(package\.json|pnpm-lock\.yaml|\.github\/workflows\/|\.env\.example|apps\/[^/]+\/\.env\.example)/.test(file)) return "ACTIVE_BUILD_OR_CONFIGURATION";
  if (/^(scripts\/phase-e-|scripts\/architecture-phase-[efgh])/.test(file)) return "TRANSITION_OR_CERTIFICATION";
  return "REVIEW_REQUIRED";
}

export const phaseI1CanonicalDependencies = Object.freeze([
  { path: "src/lib/database/server.ts", surface: "web", classification: "ACTIVE_RUNTIME" },
  { path: "src/lib/database/client.ts", surface: "web", classification: "ACTIVE_RUNTIME" },
  { path: "apps/mobile/src/lib/env.ts", surface: "mobile", classification: "ACTIVE_RUNTIME" },
  { path: "apps/mobile/src/features/session/auth-provider.ts", surface: "mobile", classification: "ACTIVE_RUNTIME" },
  { path: "apps/backend/src/auth/provider.ts", surface: "backend", classification: "ACTIVE_RUNTIME" },
  { path: "package.json", surface: "workspace", classification: "ACTIVE_BUILD_OR_CONFIGURATION" },
  { path: "pnpm-lock.yaml", surface: "workspace", classification: "ACTIVE_BUILD_OR_CONFIGURATION" },
  { path: "archive/database/supabase-migrations", surface: "database-history", classification: "HISTORICAL_EVIDENCE_PRESERVE" }
]);
