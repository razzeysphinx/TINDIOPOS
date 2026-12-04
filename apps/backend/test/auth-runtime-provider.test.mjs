import assert from "node:assert/strict";
import test from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

const environment = {
  TINDIO_AUTH_PROVIDER: "neon", TINDIO_AUTH_CUTOVER_MODE: "enabled",
  NEON_AUTH_BASE_URL: "https://ep-mutations.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth",
  NEON_AUTH_JWKS_URL: "https://ep-mutations.neonauth.c-7.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json",
  NEON_DATA_API_URL: "https://data.example.test/rest/v1",
};
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: "legacy-user", role: "authenticated", exp: 4_000_000_000 })}.c2lnbmF0dXJl`;
const { publicKey, privateKey } = await generateKeyPair("EdDSA");
const key = { ...await exportJWK(publicKey), kid: "runtime-fixture", alg: "EdDSA", use: "sig" };
const neonToken = await new SignJWT({ role: "authenticated" })
  .setProtectedHeader({ alg: "EdDSA", kid: key.kid }).setSubject("neon-user")
  .setIssuer(new URL(environment.NEON_AUTH_BASE_URL).origin).setExpirationTime("1h").sign(privateKey);

for (const name of [
  "access-policy", "approval-control", "attendance-mutation", "checkout", "customer-creation",
  "customer-display", "device-sync", "favorite-tile", "offline-checkout", "open-ticket-cancel",
  "open-ticket-merge", "open-ticket-move-lines", "open-ticket-save", "open-ticket-split",
  "receipt-administration", "refund", "sale-exchange", "shift-control", "stock-operations",
  "sync-push", "transfer-receipt",
]) {
  test(`${name} runtime honors the configured auth provider`, async t => {
    const originalFetch = globalThis.fetch;
    t.after(() => { globalThis.fetch = originalFetch; });
    globalThis.fetch = async url => {
      assert.equal(String(url), environment.NEON_AUTH_JWKS_URL);
      return Response.json({ keys: [key] });
    };
    const runtimeModule = await import(`../dist/src/pos/${name}-runtime.js`);
    const factoryNames = Object.keys(runtimeModule).filter(key => key.startsWith("create"));
    assert.equal(factoryNames.length, 1);
    const factory = runtimeModule[factoryNames[0]];
    const requests = [];
    const fetchImpl = async request => {
      requests.push(new Request(request));
      return Response.json({ id: "legacy-user", aud: "authenticated" });
    };
    const create = selected => name === "access-policy"
      ? factory(selected, fetchImpl)
      : factory({ environment: selected, fetchImpl });
    const rejected = await create(environment).verifyClaims(token);
    assert.equal(rejected.data, null);
    assert.ok(rejected.error);
    assert.equal(requests.length, 0);

    const acceptedNeon = await create(environment).verifyClaims(neonToken);
    assert.equal(acceptedNeon.error, null);
    assert.equal(acceptedNeon.data.claims.sub, "neon-user");
    assert.equal(requests.length, 0);

    assert.throws(() => create({ ...environment, TINDIO_AUTH_PROVIDER: "supabase" }), /Only Neon/);
    assert.equal(requests.length, 0);
  });
}
