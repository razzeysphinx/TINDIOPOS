import { createAuthClient } from "@neondatabase/auth";
import { SupabaseAuthAdapter } from "@neondatabase/auth/vanilla/adapters";

export function createNeonCertificationAuth(environment = process.env) {
  let base, origin;
  try {
    base = new URL(environment.NEON_AUTH_BASE_URL);
    origin = new URL(environment.TINDIO_AUTH_ORIGIN);
    if (base.protocol !== "https:"
      || !/^[a-z0-9-]+\.neonauth(?:\.[a-z0-9-]+)*\.neon\.tech$/i.test(base.hostname)
      || !base.pathname.replace(/\/$/, "").endsWith("/auth")
      || base.username || base.password || base.search || base.hash
      || !(origin.protocol === "https:" || (origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname)))
      || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error();
  } catch {
    throw new Error("BLOCKED: Certification requires a managed NEON_AUTH_BASE_URL and credential-free HTTPS or loopback TINDIO_AUTH_ORIGIN.");
  }

  // The upstream adapter name describes its API shape; authentication uses Neon.
  const cookies = new Map();
  return createAuthClient(base.href.replace(/\/$/, ""), {
    adapter: SupabaseAuthAdapter({ fetchOptions: {
      headers: { origin: origin.origin },
      timeout: 10_000,
      retry: 0,
      redirect: "error",
      onRequest(request) {
        const headers = new Headers(request.headers);
        headers.set("origin", origin.origin);
        if (cookies.size) headers.set("cookie", [...cookies].map(([name, value]) => `${name}=${value}`).join("; "));
        request.headers = headers;
      },
      onSuccess({ response }) {
        for (const cookie of response.headers.getSetCookie()) {
          const pair = cookie.split(";", 1)[0], separator = pair.indexOf("=");
          if (separator <= 0) continue;
          const name = pair.slice(0, separator), value = pair.slice(separator + 1);
          if (value) cookies.set(name, value); else cookies.delete(name);
        }
      },
    } }),
  });
}
