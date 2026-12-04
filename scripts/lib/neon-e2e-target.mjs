import { CANONICAL_PRODUCTION_NEON_TARGET } from "./canonical-production-neon-target.mjs";

export const phase14Origin = "https://127.0.0.1:3100";

export function neonE2eTarget(environment = process.env) {
  function required(name) {
    const value = environment[name]?.trim();
    if (!value) throw new Error(`BLOCKED: ${name} is required for shared-main Neon E2E fixtures.`);
    return value;
  }
  function endpoint(name, auth = false) {
    try {
      const url = new URL(required(name));
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash
        || !url.hostname.endsWith(".neon.tech") || (auth && (!/^[a-z0-9-]+\.neonauth(?:\.[a-z0-9-]+)*\.neon\.tech$/iu.test(url.hostname) || !url.pathname.replace(/\/$/u, "").endsWith("/auth")))) throw new Error();
      return url.href.replace(/\/$/u, "");
    } catch { throw new Error(`BLOCKED: ${name} must be a credential-free managed Neon HTTPS endpoint.`); }
  }
  const projectId = required("TINDIO_E2E_NEON_PROJECT_ID");
  const branchId = required("TINDIO_E2E_NEON_BRANCH_ID");
  if (projectId !== CANONICAL_PRODUCTION_NEON_TARGET.projectId || branchId !== CANONICAL_PRODUCTION_NEON_TARGET.branchId) {
    throw new Error("BLOCKED: Neon E2E fixtures may use only the owner's selected main branch.");
  }
  return {
    projectId, branchId, authUrl: endpoint("TINDIO_E2E_NEON_AUTH_URL", true),
    dataApiUrl: endpoint("TINDIO_E2E_NEON_DATA_API_URL"),
    databaseName: required("TINDIO_E2E_NEON_DATABASE_NAME"),
    roleName: required("TINDIO_E2E_NEON_ROLE_NAME"), apiKey: required("NEON_API_KEY"),
  };
}

export async function verifyNeonE2eTarget(target, fetchImpl = fetch) {
  async function management(path) {
    let response;
    try {
      response = await fetchImpl(`https://console.neon.tech/api/v2/projects/${target.projectId}/branches/${target.branchId}${path}`, {
        headers: { Authorization: `Bearer ${target.apiKey}` }, redirect: "error", signal: AbortSignal.timeout(20_000),
      });
    } catch { throw new Error("BLOCKED: Neon E2E branch preflight could not reach the management API."); }
    if (!response.ok) throw new Error(`BLOCKED: Neon E2E branch preflight returned HTTP ${response.status}.`);
    return response.json();
  }
  const [{ branch }, auth, data, configuration] = await Promise.all([
    management(""), management("/auth"), management(`/data-api/${encodeURIComponent(target.databaseName)}`), management("/auth/email_and_password"),
  ]);
  if (target.branchId !== CANONICAL_PRODUCTION_NEON_TARGET.branchId
    || target.projectId !== CANONICAL_PRODUCTION_NEON_TARGET.projectId
    || target.databaseName !== CANONICAL_PRODUCTION_NEON_TARGET.databaseName
    || branch?.id !== target.branchId || branch.project_id !== target.projectId
    || branch.name !== "main" || branch.default !== true || branch.protected) {
    throw new Error("BLOCKED: Neon E2E fixtures require the owner's unprotected default main branch.");
  }
  if (auth.base_url?.replace(/\/$/u, "") !== target.authUrl || data.url?.replace(/\/$/u, "") !== target.dataApiUrl
    || (auth.db_name && auth.db_name !== target.databaseName)) {
    throw new Error("BLOCKED: Neon E2E Auth, database and Data API must belong to the selected branch.");
  }
  if (!configuration.enabled || configuration.disable_sign_up || configuration.email_verification_method !== "otp") {
    throw new Error("BLOCKED: The shared main branch must already enable password signup and OTP verification for account-creation fixtures.");
  }
}

export function neonE2eEnvironment(environment, target, cookieSecret, runId) {
  const scoped = { ...environment };
  for (const name of Object.keys(scoped)) {
    if (/SUPABASE|^(?:DATABASE_URL(?:_UNPOOLED)?|DIRECT_URL|POSTGRES_URL|NEON_DATABASE_URL|NEON_STATION_DATABASE_URL|NEON_ACCOUNT_DATABASE_URL)$/u.test(name)) scoped[name] = "";
  }
  return {
    ...scoped, NODE_ENV: "production", NODE_TLS_REJECT_UNAUTHORIZED: "1", VERCEL: "", VERCEL_ENV: "",
    NEXT_PUBLIC_APP_URL: phase14Origin, TINDIO_E2E_APP_ORIGIN: phase14Origin,
    TINDIO_AUTH_ORIGIN: phase14Origin, TINDIO_AUTH_PROOF_ORIGIN: phase14Origin,
    TINDIO_DATABASE_PROVIDER: "neon", TINDIO_AUTH_PROVIDER: "neon", TINDIO_AUTH_CUTOVER_MODE: "enabled",
    NEON_AUTH_BASE_URL: target.authUrl, NEXT_PUBLIC_NEON_AUTH_BASE_URL: target.authUrl,
    NEON_AUTH_JWKS_URL: `${target.authUrl}/.well-known/jwks.json`,
    NEON_AUTH_COOKIE_SECRET: cookieSecret, NEON_DATA_API_URL: target.dataApiUrl,
    TINDIO_STATION_BACKEND_URL: "", TINDIO_E2E_RUN_ID: runId,
    TINDIO_TSO_4_UI_ENABLED: "false", TINDIO_TSO_5_WEB_ENABLED: "false",
    TINDIO_ACCOUNT_ONBOARDING_ENABLED: "false", TINDIO_AUTH_CLAIM_MODE: "disabled",
    TINDIO_EMAIL_CODE_SIGN_IN_ENABLED: "false", TINDIO_OWNER_ACCESS_ENABLED: "false",
    NEXT_PUBLIC_TINDIO_OWNER_ACCESS_ENABLED: "false", TINDIO_STATION_OUTAGE_SETTINGS_ENABLED: "false",
    NEXT_PUBLIC_TINDIO_UPX_PREVIEW: "false",
  };
}
