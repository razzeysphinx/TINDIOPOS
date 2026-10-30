import assert from "node:assert/strict";
import { test } from "node:test";

import { issueOperatorGrant, verifyOperatorGrant } from "../dist/src/pos/station-grant.js";

const key = "ab".repeat(32);
const otherKey = "cd".repeat(32);
const nowMs = 1_780_000_000_000;
const grant = {
  sessionId: "55555555-5555-4555-8555-555555555555",
  organizationId: "11111111-1111-4111-8111-111111111111",
  storeId: "22222222-2222-4222-8222-222222222222",
  registerId: "33333333-3333-4333-8333-333333333333",
  deviceId: "44444444-4444-4444-8444-444444444444",
  kind: "INDIVIDUAL_OPERATOR",
  employeeId: "77777777-7777-4777-8777-777777777777",
  policyId: "66666666-6666-4666-8666-666666666666",
  policyVersion: 2, permissionVersion: 3,
  expiresAtMs: nowMs + 5 * 60_000, onlineOnly: true,
};

test("signed operator grant round trips with exact station and actor scope", async () => {
  const token = await issueOperatorGrant(grant, key, nowMs);
  assert.deepEqual(await verifyOperatorGrant(token, key, nowMs), grant);
  assert.equal(await verifyOperatorGrant(token, otherKey, nowMs), null);
  assert.equal(await verifyOperatorGrant(token, key, grant.expiresAtMs), null);
  const parts = token.split(".");
  parts[1] = `${parts[1].slice(0, 10)}X${parts[1].slice(11)}`;
  assert.equal(await verifyOperatorGrant(parts.join("."), key, nowMs), null);
});

test("issuance rejects unsafe lifetime, actor mismatch and short signing key", async () => {
  await assert.rejects(issueOperatorGrant({ ...grant, expiresAtMs: nowMs + 16 * 60_000 }, key, nowMs));
  await assert.rejects(issueOperatorGrant({ ...grant, employeeId: null }, key, nowMs));
  await assert.rejects(issueOperatorGrant(grant, "abc", nowMs));
});
