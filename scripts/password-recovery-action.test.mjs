import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith("/password-recovery-actions.ts")) {
      const stubs = {
        "next/navigation": "export const redirect = path => { throw new Error(path); };",
        "@/lib/auth/neon-web-proof": `
          export const isNeonAccountClaimEnabled = () => globalThis.recoveryTest.enabled;
          export const getNeonAccountClaimOrigin = () => 'https://tindio.example';
          export const createNeonAccountClaimAuth = () => ({
            requestPasswordReset: input => globalThis.recoveryTest.request(input),
          });`,
      };
      if (stubs[specifier]) return {
        shortCircuit: true,
        url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`,
      };
    }
    return nextResolve(specifier, context);
  },
});
const { requestPasswordRecoveryAction } = await import("../src/features/auth/password-recovery-actions.ts");
hooks.deregister();

test("recovery reports provider and transport failures without claiming delivery", async () => {
  const form = new FormData();
  form.set("email", "owner@example.com");
  for (const request of [
    async () => ({ error: { message: "private provider detail" } }),
    async () => { throw new Error("private network detail"); },
  ]) {
    globalThis.recoveryTest = { enabled: true, request };
    const result = await requestPasswordRecoveryAction(null, form);
    assert.equal(result.ok, false);
    assert.doesNotMatch(result.message, /has been sent|private/);
  }
});

test("recovery validates input and preserves the generic acknowledgement", async () => {
  let calls = 0;
  globalThis.recoveryTest = { enabled: true, request: async input => {
    calls++;
    assert.equal(input.email, "owner@example.com");
    assert.equal(input.redirectTo, "https://tindio.example/reset-password");
    return { error: null };
  } };
  const form = new FormData();
  form.set("email", " OWNER@example.com ");
  assert.equal((await requestPasswordRecoveryAction(null, form)).ok, true);
  form.set("email", "invalid");
  assert.equal((await requestPasswordRecoveryAction(null, form)).ok, false);
  globalThis.recoveryTest.enabled = false;
  form.set("email", "owner@example.com");
  assert.equal((await requestPasswordRecoveryAction(null, form)).ok, false);
  assert.equal(calls, 1);
});
