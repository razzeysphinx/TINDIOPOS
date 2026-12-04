import {
  type AuthFailure,
  type AuthResult,
  type AuthTokenVerifier,
  type AuthVerifiedClaims,
  type TindioAuthProvider,
} from "@tindio/contracts/auth";
import { createRemoteJWKSet, jwtVerify } from "jose";

export type BackendAuthEnvironment = {
  TINDIO_AUTH_PROVIDER?: string;
  TINDIO_AUTH_PROOF_MODE?: string;
  TINDIO_AUTH_CUTOVER_MODE?: string;
  NODE_ENV?: string;
  VERCEL?: string;
  VERCEL_ENV?: string;
  NEON_AUTH_BASE_URL?: string;
  NEON_AUTH_JWKS_URL?: string;
};

type NeonTokenVerification = (
  token: string,
) => Promise<Record<string, unknown>>;

const neonRemoteKeySets = new Map<
  string,
  ReturnType<typeof createRemoteJWKSet>
>();

function stringClaim(
  claims: Record<string, unknown>,
  key: string,
): string | null {
  const value = claims[key];
  return typeof value === "string" && value.length > 0
    ? value
    : null;
}

function expiresAt(
  claims: Record<string, unknown>,
): string | null {
  const value = claims.exp;
  return typeof value === "number" && Number.isFinite(value)
    ? new Date(value * 1_000).toISOString()
    : null;
}

function neonAuthFailure(error: unknown): AuthFailure {
  const code =
    error
    && typeof error === "object"
    && "code" in error
    && typeof error.code === "string"
      ? error.code
      : null;
  const providerUnavailable =
    [
      "ERR_JWKS_TIMEOUT",
      "ERR_JWKS_MULTIPLE_MATCHING_KEYS",
      "ERR_JOSE_GENERIC",
      "ERR_JWKS_INVALID",
      "ERR_JWK_INVALID",
    ].includes(code ?? "")
    || error instanceof TypeError;

  return {
    code: providerUnavailable
      ? "PROVIDER_UNAVAILABLE"
      : "INVALID_TOKEN",
    message: providerUnavailable
      ? "The Neon authentication keys are unavailable."
      : "The Neon access token is invalid.",
    status: providerUnavailable ? null : 401,
  };
}

function managedNeonAuthConfiguration(
  environment: BackendAuthEnvironment,
) {
  const baseUrl = environment.NEON_AUTH_BASE_URL?.trim();
  const jwksUrl = environment.NEON_AUTH_JWKS_URL?.trim();

  if (!baseUrl || !jwksUrl) return null;

  try {
    const base = new URL(baseUrl);
    const jwks = new URL(jwksUrl);
    const managedHost =
      /^[a-z0-9-]+\.neonauth(?:\.[a-z0-9-]+)*\.neon\.tech$/i;
    const normalizedBasePath = base.pathname.replace(/\/$/, "");

    if (
      base.protocol !== "https:"
      || !managedHost.test(base.hostname)
      || !normalizedBasePath.endsWith("/auth")
      || base.username
      || base.password
      || base.search
      || base.hash
      || jwks.protocol !== "https:"
      || jwks.origin !== base.origin
      || jwks.pathname
        !== `${normalizedBasePath}/.well-known/jwks.json`
      || jwks.username
      || jwks.password
      || jwks.search
      || jwks.hash
    ) {
      return null;
    }

    return {
      baseUrl: base.toString(),
      issuer: base.origin,
      jwksUrl: jwks.toString(),
    } as const;
  } catch {
    return null;
  }
}

export function resolveBackendAuthProvider(
  configuredProvider: string | null | undefined,
  environment: BackendAuthEnvironment = {},
): TindioAuthProvider {
  if (configuredProvider?.trim() && configuredProvider.trim() !== "neon") {
    throw new Error("Only Neon authentication is supported");
  }
  return "neon";
}

export function createBackendAuthTokenVerifier({
  environment,
  fetchImpl = fetch,
  verifyNeonToken,
}: {
  environment: BackendAuthEnvironment;
  fetchImpl?: typeof fetch;
  verifyNeonToken?: NeonTokenVerification;
}): AuthTokenVerifier {
  const provider = resolveBackendAuthProvider(
    environment.TINDIO_AUTH_PROVIDER,
    environment,
  );

  const configuration = managedNeonAuthConfiguration(environment);
  if (!configuration) {
    throw new Error("Managed Neon Auth configuration is required");
  }
  const keySet = neonRemoteKeySets.get(configuration.jwksUrl)
    ?? createRemoteJWKSet(new URL(configuration.jwksUrl));
  neonRemoteKeySets.set(configuration.jwksUrl, keySet);
  const verify = verifyNeonToken ?? (async (token: string) => {
    const { payload } = await jwtVerify(token, keySet, {
      algorithms: ["EdDSA"],
      issuer: configuration.issuer,
    });
    return payload as Record<string, unknown>;
  });

  return {
    provider,
    async verifyAccessToken(
      token: string,
    ): Promise<AuthResult<AuthVerifiedClaims>> {
      try {
        const claims = await verify(token);
        const subject = stringClaim(claims, "sub");
        const role = stringClaim(claims, "role");

        if (!subject || role !== "authenticated") {
          return {
            ok: false,
            error: neonAuthFailure(
              new Error("The token has no authenticated subject."),
            ),
          };
        }

        return {
          ok: true,
          value: {
            provider,
            subject,
            email: stringClaim(claims, "email"),
            role,
            sessionId:
              stringClaim(claims, "session_id")
              ?? stringClaim(claims, "sid"),
            expiresAt: expiresAt(claims),
            raw: claims,
          },
        };
      } catch (error) {
        return { ok: false, error: neonAuthFailure(error) };
      }
    },
  };
}

export function createBackendClaimsVerifier(
  options: Parameters<typeof createBackendAuthTokenVerifier>[0],
) {
  const verifier = createBackendAuthTokenVerifier(options);
  return async (token: string) => {
    const result = await verifier.verifyAccessToken(token);
    if (!result.ok) {
      return {
        data: null,
        error: Object.assign(
          new Error(result.error.message),
          result.error.status === null ? {} : { status: result.error.status },
        ),
      };
    }
    return { data: { claims: result.value.raw }, error: null };
  };
}
