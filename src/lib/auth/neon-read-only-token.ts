import "server-only";

import { cookies } from "next/headers";

import {
  getNeonWebProofConfiguration,
  getNeonWebProofOrigin,
} from "@/lib/auth/neon-web-proof";

const NEON_AUTH_COOKIE_PREFIX = "__Secure-neon-auth";
const NEON_AUTH_SESSION_COOKIE = `${NEON_AUTH_COOKIE_PREFIX}.session_token`;

type NeonTokenResponse = {
  token?: unknown;
};

/**
 * Reads the current Neon JWT without allowing the upstream response to mutate
 * cookies. Server Components may read cookies, but Next.js only permits cookie
 * writes in Server Actions and Route Handlers.
 */
export async function getNeonReadOnlyToken(): Promise<string | null> {
  const cookieStore = await cookies();
  if (!cookieStore.has(NEON_AUTH_SESSION_COOKIE)) return null;

  const cookieHeader = cookieStore
    .getAll()
    .filter(({ name }) => name.startsWith(NEON_AUTH_COOKIE_PREFIX))
    .map(({ name, value }) => `${name}=${value}`)
    .join("; ");
  if (!cookieHeader) return null;

  const { baseUrl } = getNeonWebProofConfiguration();

  try {
    const response = await fetch(new URL("token", `${baseUrl}/`), {
      method: "GET",
      headers: {
        Accept: "application/json",
        Cookie: cookieHeader,
        Origin: getNeonWebProofOrigin(),
        "x-neon-auth-proxy": "nextjs",
      },
      cache: "no-store",
    });
    if (!response.ok) return null;

    const data = (await response.json()) as NeonTokenResponse;
    return typeof data.token === "string" && data.token.split(".").length === 3
      ? data.token
      : null;
  } catch {
    return null;
  }
}
