import type { AuthTokenVerifier } from "@tindio/contracts/auth";
import type { Pool, PoolClient } from "pg";

const cleanIdentitySql = `SELECT public.native_account_identity_is_clear_v1()
  AND coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb = '{}'::jsonb
  AND current_user NOT IN ('authenticated', 'tindio_authenticated') AS clean`;

export class AccountIdentityError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) {
    super(message); this.name = "AccountIdentityError";
  }
}

// Server-internal runner: the bounded account transport owns the SQL.
export function createAccountTransactionRunner({ pool, verifier }: {
  pool: Pick<Pool, "connect">;
  verifier: AuthTokenVerifier;
}) {
  return async function run<T>(token: string, work: (database: Pick<PoolClient, "query">) => Promise<T>): Promise<T> {
    const verified = await verifier.verifyAccessToken(token);
    if (!verified.ok) throw new AccountIdentityError(verified.error.code, verified.error.status ?? 503, "Verified account identity is required");
    const identity = verified.value;
    const claims = identity.raw;
    const valid = () => verifier.provider === "neon" && identity.provider === "neon"
      && Boolean(identity.subject) && claims.sub === identity.subject
      && identity.role === "authenticated" && claims.role === "authenticated"
      && typeof claims.exp === "number" && Number.isFinite(claims.exp)
      && claims.exp * 1000 > Date.now();
    if (!valid()) throw new AccountIdentityError("INVALID_TOKEN", 401, "Verified unexpired account identity is required");
    const serializedClaims = JSON.stringify(claims);
    const client = await pool.connect();
    let active = false;
    let committing = false;
    let discard = false;
    const assertClean = async () => {
      const result = await client.query<{ clean: boolean }>(cleanIdentitySql);
      if (result.rows[0]?.clean !== true) throw new Error("Account connection identity cleanup failed");
    };
    try {
      // This also loads the extension on this physical backend before claims are set.
      await assertClean();
      await client.query("BEGIN");
      active = true;
      await client.query("SELECT set_config('request.jwt.claims', $1, true)", [serializedClaims]);
      await client.query("SET LOCAL ROLE tindio_authenticated");
      await client.query("SET LOCAL row_security = on");
      const role = await client.query<{ restricted: boolean }>(`SELECT current_user = 'tindio_authenticated'
        AND NOT rolsuper AND NOT rolbypassrls AS restricted FROM pg_roles WHERE rolname = current_user`);
      if (role.rows[0]?.restricted !== true) throw new Error("Restricted account role is required");
      if (!valid()) throw new AccountIdentityError("INVALID_TOKEN", 401, "Account identity expired while waiting for the database");
      const result = await work({ query: client.query.bind(client) });
      committing = true;
      await client.query("COMMIT");
      active = false;
      await assertClean();
      return result;
    } catch (error) {
      discard = committing || !active;
      if (active) {
        try {
          await client.query("ROLLBACK");
          await assertClean();
        } catch {
          discard = true;
        }
      }
      throw error;
    } finally {
      client.release(discard);
    }
  };
}
