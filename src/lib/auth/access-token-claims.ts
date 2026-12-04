import "server-only";

import {
  createRemoteJWKSet,
  errors,
  jwtVerify,
} from "jose";


type ClaimsResult = {
  data: {
    claims: Record<string, unknown>;
  } | null;
  error: unknown;
};

const remoteKeySets = new Map<
  string,
  ReturnType<typeof createRemoteJWKSet>
>();

class InvalidAccessTokenError extends Error {
  readonly status = 401;

  constructor() {
    super("The access token is invalid or expired.");
    this.name = "InvalidAccessTokenError";
  }
}

function neonConfiguration() {
  const baseUrl =
    process.env.NEON_AUTH_BASE_URL?.trim();
  const jwksUrl =
    process.env.NEON_AUTH_JWKS_URL?.trim();

  if (!baseUrl || !jwksUrl) return null;

  try {
    const base = new URL(baseUrl);
    const jwks = new URL(jwksUrl);
    const normalizedBasePath =
      base.pathname.replace(/\/$/, "");

    if (
      base.protocol !== "https:"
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
      issuer: base.origin,
      jwksUrl: jwks.toString(),
    } as const;
  } catch {
    return null;
  }
}

function providerUnavailable(
  error: unknown,
) {
  return error instanceof TypeError
    || error instanceof errors.JOSEError && ["ERR_JOSE_GENERIC", "ERR_JWKS_INVALID", "ERR_JWK_INVALID"].includes(error.code)
    || error instanceof errors.JWKSTimeout
    || error instanceof errors.JWKSMultipleMatchingKeys;
}

export async function getAccessTokenClaims(
  _client: unknown,
  token: string,
): Promise<ClaimsResult> {
  const configuration =
    neonConfiguration();

  if (!configuration) {
    return {
      data: null,
      error:
        new Error(
          "Managed Neon Auth verification is not configured.",
        ),
    };
  }

  try {
    const keySet =
      remoteKeySets.get(
        configuration.jwksUrl,
      )
      ?? createRemoteJWKSet(
        new URL(
          configuration.jwksUrl,
        ),
      );

    remoteKeySets.set(
      configuration.jwksUrl,
      keySet,
    );

    const { payload } =
      await jwtVerify(
        token,
        keySet,
        {
          algorithms: ["EdDSA"],
          issuer:
            configuration.issuer,
        },
      );

    if (
      typeof payload.sub !== "string"
      || payload.sub.length === 0
      || payload.role !== "authenticated"
    ) {
      throw new InvalidAccessTokenError();
    }

    return {
      data: {
        claims:
          payload as Record<
            string,
            unknown
          >,
      },
      error: null,
    };
  } catch (error) {
    return {
      data: null,
      error:
        providerUnavailable(error)
          ? error
          : new InvalidAccessTokenError(),
    };
  }
}
