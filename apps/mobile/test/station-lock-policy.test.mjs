import assert from "node:assert/strict";
import test from "node:test";
import { stationLockReason } from "../src/features/station/station-lock-policy.ts";

const base = { nowMs: 120_000, lastActivityMs: 90_000, autoLockSeconds: 60,
  grantExpiresAt: new Date(300_000).toISOString() };

test("station remains unlocked before both deadlines", () => {
  assert.equal(stationLockReason(base), null);
});
test("station locks at the inactivity boundary", () => {
  assert.equal(stationLockReason({ ...base, nowMs: 150_000 }), "INACTIVITY");
});
test("station locks at grant expiry even after recent activity", () => {
  assert.equal(stationLockReason({ ...base, nowMs: 300_000, lastActivityMs: 299_000 }), "GRANT_EXPIRED");
});
test("invalid grant expiry fails closed", () => {
  assert.equal(stationLockReason({ ...base, grantExpiresAt: "bad" }), "GRANT_EXPIRED");
});
