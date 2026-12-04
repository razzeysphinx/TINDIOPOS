import "server-only";

import { createNeonAuth } from "@neondatabase/auth/next/server";

import { isManagedNeonAuthUrl, resolveWebAuthProvider } from "@/lib/auth/provider";

const SYNTHETIC_EMAIL_SUFFIX = "@auth-proof.tindio.invalid";

export class NeonWebProofConfigurationError extends Error {
  readonly code = "NEON_WEB_PROOF_NOT_ENABLED";

  constructor() {
    super("The isolated Neon Web Auth proof is not enabled for this runtime.");
    this.name = "NeonWebProofConfigurationError";
  }
}

export function isSyntheticNeonProofEmail(email: string) {
  return email.trim().toLowerCase().endsWith(SYNTHETIC_EMAIL_SUFFIX);
}

export function getNeonWebProofConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
) {
  const baseUrl = environment.NEON_AUTH_BASE_URL?.trim();
  const cookieSecret = environment.NEON_AUTH_COOKIE_SECRET?.trim();
  const sessionDataTtl = Number(
    environment.TINDIO_AUTH_PROOF_SESSION_DATA_TTL ?? "1",
  );

  try {
    const provider = resolveWebAuthProvider(
      environment.TINDIO_AUTH_PROVIDER,
      {
        mode: environment.TINDIO_AUTH_PROOF_MODE,
        cutoverMode: environment.TINDIO_AUTH_CUTOVER_MODE,
        nodeEnvironment: environment.NODE_ENV,
        deploymentEnvironment:
          environment.VERCEL_ENV
          ?? environment.VERCEL,
        neonAuthBaseUrl: baseUrl,
      },
    );

    if (
      provider !== "neon"
      || !baseUrl
      || !isManagedNeonAuthUrl(baseUrl)
      || !cookieSecret
      || cookieSecret.length < 32
      || !Number.isInteger(sessionDataTtl)
      || sessionDataTtl < 1
      || sessionDataTtl > 60
    ) {
      throw new NeonWebProofConfigurationError();
    }
  } catch (error) {
    if (error instanceof NeonWebProofConfigurationError) throw error;
    throw new NeonWebProofConfigurationError();
  }

  return {
    baseUrl,
    cookieSecret,
    sessionDataTtl,
    syntheticEmailSuffix: SYNTHETIC_EMAIL_SUFFIX,
  } as const;
}

export function getNeonWebProofOrigin(
  environment: NodeJS.ProcessEnv = process.env,
) {
  const isCutover = (environment.TINDIO_AUTH_CUTOVER_MODE ?? "enabled") === "enabled";
  const rawOrigin = (isCutover
    ? environment.TINDIO_AUTH_ORIGIN
    : environment.TINDIO_AUTH_PROOF_ORIGIN)?.trim();

  try {
    if (!rawOrigin) throw new NeonWebProofConfigurationError();
    const origin = new URL(rawOrigin);
    const validOrigin = isCutover
      ? origin.protocol === "https:" || (environment.NODE_ENV !== "production"
        && !environment.VERCEL_ENV && origin.protocol === "http:"
        && ["localhost", "127.0.0.1"].includes(origin.hostname))
      : origin.protocol === "http:"
        && ["localhost", "127.0.0.1"].includes(origin.hostname);

    if (
      !validOrigin
      || origin.username
      || origin.password
      || origin.pathname !== "/"
      || origin.search
      || origin.hash
    ) {
      throw new NeonWebProofConfigurationError();
    }
    return origin.origin;
  } catch (error) {
    if (error instanceof NeonWebProofConfigurationError) throw error;
    throw new NeonWebProofConfigurationError();
  }
}

export function isNeonWebCutoverEnabled(
  environment: NodeJS.ProcessEnv = process.env,
) {
  return (environment.TINDIO_AUTH_PROVIDER ?? "neon") === "neon"
    && (environment.TINDIO_AUTH_CUTOVER_MODE ?? "enabled") === "enabled";
}

export function isNeonAccountClaimEnabled(
  environment: NodeJS.ProcessEnv = process.env,
) {
  return environment.TINDIO_AUTH_CLAIM_MODE === "enabled"
    || isNeonWebCutoverEnabled(environment);
}

export function getNeonAccountClaimOrigin(
  environment: NodeJS.ProcessEnv = process.env,
) {
  const rawOrigin = environment.TINDIO_AUTH_ORIGIN?.trim();

  try {
    if (!rawOrigin) throw new NeonWebProofConfigurationError();
    const origin = new URL(rawOrigin);
    if (
      origin.protocol !== "https:"
      || origin.username
      || origin.password
      || origin.pathname !== "/"
      || origin.search
      || origin.hash
    ) {
      throw new NeonWebProofConfigurationError();
    }
    return origin.origin;
  } catch (error) {
    if (error instanceof NeonWebProofConfigurationError) throw error;
    throw new NeonWebProofConfigurationError();
  }
}

export function createNeonAccountClaimAuth(
  environment: NodeJS.ProcessEnv = process.env,
) {
  if (!isNeonAccountClaimEnabled(environment)) {
    throw new NeonWebProofConfigurationError();
  }

  const baseUrl = environment.NEON_AUTH_BASE_URL?.trim();
  const cookieSecret = environment.NEON_AUTH_COOKIE_SECRET?.trim();
  if (!baseUrl || !isManagedNeonAuthUrl(baseUrl) || !cookieSecret || cookieSecret.length < 32) {
    throw new NeonWebProofConfigurationError();
  }

  return createNeonAuth({
    baseUrl,
    cookies: {
      secret: cookieSecret,
      sameSite: "strict",
      sessionDataTtl: 1,
    },
    logLevel: "warn",
  });
}

export function createNeonWebProofAuth(
  environment: NodeJS.ProcessEnv = process.env,
) {
  const configuration = getNeonWebProofConfiguration(environment);

  return createNeonAuth({
    baseUrl: configuration.baseUrl,
    cookies: {
      secret: configuration.cookieSecret,
      sameSite: "strict",
      sessionDataTtl: configuration.sessionDataTtl,
    },
    logLevel: "warn",
  });
}
