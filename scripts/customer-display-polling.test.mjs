import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { z } from "zod";
import { customerDisplayStateSchema } from "@tindio/contracts/customer-display";

const source = ts.transpileModule(readFileSync(new URL("../src/app/customer-display/[token]/state/route.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const token = "a".repeat(43);
const state = { status: "idle", items: [], subtotalMinor: 0, discountMinor: 0, taxMinor: 0,
  totalMinor: 0, payments: [], customer: null, saleId: null, receiptNumber: null, changeMinor: 0,
  updatedAt: "2026-12-03T00:00:00.000Z" };
function load(result) {
  const calls = [], exports = {};
  const modules = {
    zod: { z },
    "@/features/customer-display/customer-display-types": { customerDisplayStateSchema },
    "@/features/customer-display/customer-display-token": {
      hashCustomerDisplayToken(value) { return createHash("sha256").update(value).digest("hex"); },
    },
    "@/lib/database/client": { createPosV2DatabaseClient(identity) {
      assert.equal(identity, null);
      return { async rpc(name, args) { calls.push({ name, args }); if (result instanceof Error) throw result; return result; } };
    } },
  };
  new Function("exports", "require", "Response", source)(exports, name => {
    assert.ok(name in modules, name); return modules[name];
  }, Response);
  return { calls, get: value => exports.GET(new Request("https://example.invalid"), { params: Promise.resolve({ token: value }) }) };
}
function privateResponse(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
}

test("display polling rejects malformed and revoked capabilities without leaking them", async () => {
  const invalid = load({ data: null, error: null });
  privateResponse(await invalid.get("bad"), 404);
  assert.equal(invalid.calls.length, 0);
  const revoked = load({ data: null, error: { code: "P0002", message: token } });
  const response = await revoked.get(token);
  privateResponse(response, 404);
  assert.equal((await response.text()).includes(token), false);
});

test("display polling hashes the capability and returns only validated canonical state", async () => {
  const h = load({ data: { current_state: state, access_token_hash: "private", realtime_topic: "private" }, error: null });
  const response = await h.get(token);
  privateResponse(response, 200);
  assert.deepEqual(await response.json(), state);
  assert.deepEqual(h.calls, [{ name: "get_customer_display_bootstrap", args: {
    target_access_token_hash: createHash("sha256").update(token).digest("hex"),
  } }]);
});

test("display polling fails closed on database errors, exceptions, and malformed stored states", async () => {
  for (const result of [{ data: null, error: { code: "08006", message: token } }, new Error(token),
    { data: { current_state: { ...state, totalMinor: -1 } }, error: null }]) {
    const response = await load(result).get(token);
    privateResponse(response, 503);
    assert.equal((await response.text()).includes(token), false);
  }
});
