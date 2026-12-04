import type { createAccountTransactionRunner } from "./account-transaction.js";
import { AccountIdentityError } from "./account-transaction.js";

const tables: Record<string, readonly string[]> = {
  employees: ["id", "employee_number", "job_title", "organization_id", "status", "profile_id", "created_at"],
  organizations: ["id", "name", "currency_code", "timezone", "status", "suspended_at", "suspension_reason", "archive_requested_at", "archived_at", "business_type", "device_management_enabled", "created_at"],
  profiles: ["id", "full_name", "email", "created_at"],
  employee_invitations: ["id", "email", "organization_name_snapshot", "role_name_snapshot", "store_name_snapshot", "expires_at", "accepted_at", "revoked_at", "created_at"],
};
const rpcs: Record<string, Record<string, string>> = {
  current_profile_id: {},
  ensure_current_identity_profile: { target_email: "text", target_full_name: "text" },
  account_access_v1: { target_command: "text" },
  get_current_workspace_authorization_v1: { target_organization_id: "uuid" },
  get_organization_readiness_access: { target_organization_id: "uuid" },
  bootstrap_organization_v2: { organization_name: "text", store_name: "text", register_name: "text", currency_code: "text", timezone_name: "text", business_type: "text" },
  accept_employee_invitation: { invitation_token_hash: "text" },
  manage_organization_lifecycle: { target_organization_id: "uuid", target_action: "text", target_reason: "text" },
  get_organization_usage_snapshot: { target_organization_id: "uuid" },
};
const quote = (name: string) => `"${name}"`;
class InvalidAccountRequest extends Error {}
function requireInput(value: unknown): asserts value {
  if (!value) throw new InvalidAccountRequest();
}
function errorResponse(code: string, status: number) {
  return Response.json({ code, message: "The account request could not be completed.", details: null, hint: null }, { status, headers: { "cache-control": "private, no-store" } });
}

export function createAccountFetch(options: {
  token: string;
  dataApiUrl: string;
  run: ReturnType<typeof createAccountTransactionRunner>;
}): typeof fetch {
  const base = new URL(options.dataApiUrl.replace(/\/$/, "") + "/");
  return async (input, init) => {
    try {
      const request = new Request(input, init), url = new URL(request.url);
      requireInput(!request.signal.aborted && url.origin === base.origin && url.pathname.startsWith(base.pathname));
      const resource = url.pathname.slice(base.pathname.length);
      let sql: string; const values: unknown[] = [];
      let rpc = false, setReturning = false;
      if (resource.startsWith("rpc/")) {
        const name = resource.slice(4), signature = rpcs[name];
        requireInput(Object.hasOwn(rpcs, name) && signature && request.method === "POST" && !url.search);
        const body = await request.text(); requireInput(Buffer.byteLength(body) <= 65536);
        const args: unknown = JSON.parse(body || "{}");
        requireInput(args && typeof args === "object" && !Array.isArray(args));
        const entries = Object.entries(args);
        requireInput(entries.every(([key, value]) => Object.hasOwn(signature, key) && (value === null || typeof value === "string")));
        const bindings = entries.map(([key, value]) => { values.push(value); return `${quote(key)} => $${values.length}::${signature[key]}`; });
        const call = `public.${quote(name)}(${bindings.join(", ")})`;
        setReturning = name === "bootstrap_organization_v2";
        sql = setReturning ? `SELECT to_jsonb(result) AS value FROM ${call} AS result` : `SELECT ${call} AS value`; rpc = true;
      } else {
        const allowed = tables[resource]; requireInput(Object.hasOwn(tables, resource) && allowed && request.method === "GET");
        const columns = (url.searchParams.get("select") ?? "").split(",").map(c => c.trim());
        requireInput(columns.length > 0 && columns.every(c => allowed.includes(c)));
        const where: string[] = []; let order = "", limit = "";
        for (const [key, value] of url.searchParams) {
          if (key === "select") continue;
          if (key === "limit") { requireInput(/^\d{1,6}$/.test(value)); values.push(Number(value)); limit = ` LIMIT $${values.length}`; continue; }
          if (key === "order") {
            const [column, direction, extra] = value.split(".");
            requireInput(allowed.includes(column) && ["asc", "desc"].includes(direction) && !extra);
            order = ` ORDER BY ${quote(column)} ${direction.toUpperCase()}`; continue;
          }
          requireInput(allowed.includes(key));
          if (value === "is.null") { where.push(`${quote(key)} IS NULL`); continue; }
          if (value.startsWith("in.(") && value.endsWith(")")) {
            const ids = value.slice(4, -1).split(","); requireInput(ids.every(id => /^[0-9a-f-]{36}$/i.test(id)));
            values.push(ids); where.push(`${quote(key)} = ANY($${values.length})`); continue;
          }
          const match = /^(eq|gt)\.(.*)$/s.exec(value); requireInput(match);
          values.push(match[2]); where.push(`${quote(key)} ${match[1] === "eq" ? "=" : ">"} $${values.length}`);
        }
        sql = `SELECT ${columns.map(quote).join(", ")} FROM public.${quote(resource)}${where.length ? " WHERE " + where.join(" AND ") : ""}${order}${limit}`;
      }
      const rows = await options.run(options.token, async database => (await database.query(sql, values)).rows);
      const data = rpc ? setReturning ? rows.map(row => row.value) : rows[0]?.value ?? null : rows;
      if (!rpc && request.headers.get("accept")?.includes("application/vnd.pgrst.object+json")) {
        if (rows.length !== 1) return errorResponse("PGRST116", 406);
        return Response.json(rows[0], { headers: { "cache-control": "private, no-store" } });
      }
      return Response.json(data, { headers: { "cache-control": "private, no-store" } });
    } catch (error) {
      if (error instanceof InvalidAccountRequest || error instanceof SyntaxError) return errorResponse("INVALID_ACCOUNT_REQUEST", 400);
      if (error instanceof AccountIdentityError) return errorResponse(error.code, error.status);
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;
      if (code === "42501") return errorResponse(code, 403);
      if (typeof code === "string" && /^(22|23)/.test(code)) return errorResponse(code, 400);
      return errorResponse("ACCOUNT_DATABASE_UNAVAILABLE", 503);
    }
  };
}
