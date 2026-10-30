import { SignJWT, errors, jwtVerify } from "jose";

import type { VerifiedOperatorGrant } from "./station-principal.js";

const ISSUER = "tindio-pos-operator";
const AUDIENCE = "tindio-pos-v2";
const MAX_GRANT_SECONDS = 15 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function keyBytes(secret: string): Uint8Array {
  // A dedicated, random 256-bit key is required. No account or device secret
  // may be reused as the grant-signing key.
  if (!/^[0-9a-f]{64,}$/i.test(secret) || secret.length % 2 !== 0) throw new Error("Invalid operator grant signing key");
  return Uint8Array.from(Buffer.from(secret, "hex"));
}

export function operatorGrantKeyIsValid(secret: string | undefined): secret is string {
  return typeof secret === "string" && /^[0-9a-f]{64,}$/i.test(secret)
    && secret.length % 2 === 0;
}

function validGrant(value: VerifiedOperatorGrant): boolean {
  return [value.sessionId, value.organizationId, value.storeId, value.registerId,
    value.deviceId, value.policyId].every((id) => UUID.test(id))
    && (value.employeeId === null || UUID.test(value.employeeId))
    && (value.kind === "INDIVIDUAL_OPERATOR" ? value.employeeId !== null : value.kind === "SHARED_LOCATION_OPERATOR" && value.employeeId === null)
    && Number.isSafeInteger(value.policyVersion) && value.policyVersion > 0
    && Number.isSafeInteger(value.permissionVersion) && value.permissionVersion > 0
    && Number.isSafeInteger(value.expiresAtMs) && value.expiresAtMs % 1000 === 0
    && value.onlineOnly === true;
}

export async function issueOperatorGrant(grant: VerifiedOperatorGrant, signingKeyHex: string, nowMs = Date.now()): Promise<string> {
  if (!validGrant(grant) || !Number.isSafeInteger(nowMs)
    || grant.expiresAtMs <= nowMs || grant.expiresAtMs - nowMs > MAX_GRANT_SECONDS * 1000) {
    throw new Error("Invalid operator grant lifetime or claims");
  }
  const issuedAt = Math.floor(nowMs / 1000);
  const expiresAt = Math.floor(grant.expiresAtMs / 1000);
  return new SignJWT({
    org: grant.organizationId, store: grant.storeId, register: grant.registerId,
    device: grant.deviceId, kind: grant.kind, employee: grant.employeeId,
    policy: grant.policyId, policyVersion: grant.policyVersion,
    permissionVersion: grant.permissionVersion, onlineOnly: true,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(ISSUER).setAudience(AUDIENCE).setJti(grant.sessionId)
    .setIssuedAt(issuedAt).setExpirationTime(expiresAt)
    .sign(keyBytes(signingKeyHex));
}

export async function verifyOperatorGrant(token: string, signingKeyHex: string, nowMs = Date.now()): Promise<VerifiedOperatorGrant | null> {
  if (!token || token.length > 8192 || !Number.isSafeInteger(nowMs)) return null;
  try {
    const { payload, protectedHeader } = await jwtVerify(token, keyBytes(signingKeyHex), {
      issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"],
      clockTolerance: 0, currentDate: new Date(nowMs), requiredClaims: ["jti", "iat", "exp"],
    });
    if (protectedHeader.typ !== "JWT" || typeof payload.jti !== "string"
      || typeof payload.org !== "string" || typeof payload.store !== "string"
      || typeof payload.register !== "string" || typeof payload.device !== "string"
      || typeof payload.policy !== "string" || typeof payload.policyVersion !== "number"
      || typeof payload.permissionVersion !== "number" || typeof payload.onlineOnly !== "boolean"
      || typeof payload.kind !== "string"
      || (payload.employee !== null && typeof payload.employee !== "string")
      || typeof payload.exp !== "number" || !Number.isSafeInteger(payload.exp)
      || typeof payload.iat !== "number" || !Number.isSafeInteger(payload.iat)
      || payload.iat > Math.floor(nowMs / 1000)
      || payload.exp - payload.iat > MAX_GRANT_SECONDS) return null;
    const grant: VerifiedOperatorGrant = {
      sessionId: payload.jti, organizationId: payload.org, storeId: payload.store,
      registerId: payload.register, deviceId: payload.device,
      kind: payload.kind as VerifiedOperatorGrant["kind"],
      employeeId: typeof payload.employee === "string" ? payload.employee : null,
      policyId: payload.policy, policyVersion: payload.policyVersion,
      permissionVersion: payload.permissionVersion,
      expiresAtMs: payload.exp * 1000, onlineOnly: payload.onlineOnly as true,
    };
    return validGrant(grant) ? grant : null;
  } catch { return null; }
}

export async function operatorGrantFailureReason(
  token: string, signingKeyHex: string, nowMs = Date.now(),
): Promise<"GRANT_EXPIRED" | "GRANT_INVALID"> {
  if (!token || token.length > 8192 || !operatorGrantKeyIsValid(signingKeyHex)) return "GRANT_INVALID";
  try {
    await jwtVerify(token, keyBytes(signingKeyHex), {
      issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"],
      clockTolerance: 0, currentDate: new Date(nowMs),
    });
    return "GRANT_INVALID";
  } catch (error) {
    return error instanceof errors.JWTExpired ? "GRANT_EXPIRED" : "GRANT_INVALID";
  }
}
