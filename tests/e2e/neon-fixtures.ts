import { neonE2eTarget, verifyNeonE2eTarget } from "../../scripts/lib/neon-e2e-target.mjs";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { createAuthClient } from "@neondatabase/auth";
import { BetterAuthVanillaAdapter, SupabaseAuthAdapter } from "@neondatabase/auth/vanilla/adapters";
import { NeonPostgrestClient } from "@neondatabase/postgrest-js";

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`BLOCKED: ${name} is required for isolated Neon E2E fixtures.`);
  return value;
}
const target = neonE2eTarget();
const { projectId, branchId, authUrl, dataApiUrl, databaseName, roleName } = target;
let preflight: Promise<void> | undefined;
function ensureIsolatedBranch() {
  return preflight ??= verifyNeonE2eTarget(target);
}

// Node has no browser cookie jar; keep each fixture login isolated.
function authFetchOptions() {
  const cookies = new Map<string, string>();
  const origin = process.env.TINDIO_E2E_APP_ORIGIN ?? "https://127.0.0.1:3100";
  // The installed Neon adapter owns customFetchImpl. Its supported hooks retain
  // the test client's origin and cookie jar without replacing global fetch.
  return {
    headers: { origin },
    onRequest(request: { headers?: HeadersInit }) {
      const headers = new Headers(request.headers);
      headers.set("origin", origin);
      if (cookies.size) headers.set("cookie", [...cookies].map(([name, value]) => `${name}=${value}`).join("; "));
      request.headers = headers;
    },
    onSuccess({ response }: { response: Response }) {
      for (const cookie of response.headers.getSetCookie()) {
        const pair = cookie.split(";", 1)[0];
        const separator = pair.indexOf("=");
        if (separator > 0) {
          const name = pair.slice(0, separator), value = pair.slice(separator + 1);
          if (value) cookies.set(name, value); else cookies.delete(name);
        }
      }
    },
  };
}

export async function signInNeonFixture(email: string, password: string) {
  await ensureIsolatedBranch();
  const auth = createAuthClient(authUrl, { adapter: SupabaseAuthAdapter({ fetchOptions: authFetchOptions() }) });
  const { data, error } = await auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error("Unable to authenticate the Neon E2E fixture.");
  return {
    accessToken: data.session.access_token,
    client: new NeonPostgrestClient({ dataApiUrl, options: { global: { fetch, headers: { Authorization: `Bearer ${data.session.access_token}` } } } }),
  };
}

export async function createConfirmedNeonFixture(email: string, name: string, password: string) {
  await ensureIsolatedBranch();
  if (!/^[a-z0-9+._-]+@tindio\.local$/i.test(email)) throw new Error("E2E fixture email must use tindio.local.");
  const auth = createAuthClient(authUrl, { adapter: BetterAuthVanillaAdapter({ fetchOptions: authFetchOptions() }) });
  const created = await auth.signUp.email({ email, name, password, callbackURL: `${process.env.TINDIO_E2E_APP_ORIGIN ?? "https://127.0.0.1:3100"}/login` });
  if (created.error || !created.data?.user) throw new Error("Unable to create the Neon E2E fixture.");
  if (!created.data.user.emailVerified) {
    const sent = await auth.emailOtp.sendVerificationOtp({ email, type: "email-verification" });
    if (sent.error) throw new Error("Unable to request the Neon E2E verification challenge.");
    // Same branch-local verification proof as scripts/phase-e6-neon-web-lifecycle-proof.mjs.
    const cliPath = process.env.TINDIO_E2E_NEON_CLI_PATH;
    const executable = process.platform === "win32" || cliPath ? process.execPath : "neon";
    const cliArgs = cliPath ? [cliPath] : process.platform === "win32"
      ? [join(required("APPDATA"), "npm", "node_modules", "neon", "dist", "cli.js")] : [];
    const sql = `select value from neon_auth.verification where identifier = 'email-verification-otp-${email}' and "expiresAt" > now() order by "createdAt" desc limit 1`;
    let stored: string;
    try {
      const result = await promisify(execFile)(executable, [...cliArgs, "psql", branchId, "--project-id", projectId,
        "--database-name", databaseName, "--role-name", roleName, "--", "-X", "-t", "-A", "-c", sql],
        { windowsHide: true, timeout: 30_000, env: process.env });
      stored = result.stdout.trim().split(":", 1)[0];
    } catch {
      throw new Error("BLOCKED: Neon CLI must be installed and authorized to read the isolated branch verification challenge.");
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(stored)) throw new Error("Neon E2E verification challenge has an unsupported format.");
    let otp: string | undefined;
    for (let candidate = 0; candidate <= 999_999; candidate++) {
      const value = String(candidate).padStart(6, "0");
      if (createHash("sha256").update(value).digest("base64url") === stored) { otp = value; break; }
    }
    if (!otp) throw new Error("Unable to recover the isolated Neon E2E verification challenge.");
    const verified = await auth.emailOtp.verifyEmail({ email, otp });
    if (verified.error) throw new Error("Unable to verify the Neon E2E fixture email.");
  }
  const { client } = await signInNeonFixture(email, password);
  const { data: profileId, error: profileError } = await client.rpc("ensure_current_identity_profile", {
    target_email: email, target_full_name: name,
  });
  if (profileError || typeof profileId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(profileId)) {
    throw new Error(`Unable to provision the canonical Neon E2E identity profile (code ${profileError?.code ?? "none"}, reason ${profileError?.message === "A verified Neon identity is required." ? "identity claims missing" : profileError?.message === "The profile email must match the authenticated identity." ? "identity email mismatch" : "unclassified"}, result ${typeof profileId}).`);
  }
  const resolved = await client.rpc("current_profile_id");
  if (resolved.error || resolved.data !== profileId) {
    throw new Error("The isolated fixture needs the canonical Neon identity migration and provider adapter before browser testing.");
  }
  return { ...created.data.user, id: profileId };
}
