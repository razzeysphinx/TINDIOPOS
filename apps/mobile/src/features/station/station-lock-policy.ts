export function stationLockReason(input: {
  nowMs: number;
  lastActivityMs: number;
  autoLockSeconds: number;
  grantExpiresAt: string;
}): "INACTIVITY" | "GRANT_EXPIRED" | null {
  const expiresAtMs = Date.parse(input.grantExpiresAt);
  if (!Number.isFinite(expiresAtMs) || input.nowMs >= expiresAtMs) return "GRANT_EXPIRED";
  if (input.nowMs - input.lastActivityMs >= input.autoLockSeconds * 1000) return "INACTIVITY";
  return null;
}
