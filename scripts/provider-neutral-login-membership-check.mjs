import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const hook = registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.endsWith("/auth/neon/complete/route.ts")) {
    const stubs = {
      "next/server": "export const NextResponse={redirect:url=>new Response(null,{status:307,headers:{location:url.href}})};",
      "@/lib/auth/neon-web-proof": "export const isNeonWebCutoverEnabled=()=>true;export function createNeonWebProofAuth(){return {token:async()=>({data:{token:'synthetic.jwt.token'}}),getSession:async()=>({data:{session:{token:'synthetic-session'}}}),revokeSession:async()=>{globalThis.loginMembershipProbe.revoked=true;},signOut:async()=>{globalThis.loginMembershipProbe.signedOut=true;}};}",
      "@/lib/database/client": "export function createPosV2DatabaseClient(){const state=globalThis.loginMembershipProbe;return {rpc:async name=>{state.rpc=name;return {data:state.profileId,error:null};},from:table=>{state.table=table;return {select(){return this;},eq(field,value){state.filters[field]=value;return this;},limit(){return this;},async maybeSingle(){return {data:state.employee,error:null};}};}};}",
    };
    if (stubs[specifier]) return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(stubs[specifier]) };
    if (specifier === "@/lib/auth/safe-redirect") return { shortCircuit: true, url: new URL("../src/lib/auth/safe-redirect.ts", import.meta.url).href };
  }
  return next(specifier, context);
} });
const { GET } = await import("../src/app/auth/neon/complete/route.ts");
hook.deregister();

async function complete({ profileId = "mapped-tindio-profile", employee = { id: "employee" }, onboarding = false } = {}) {
  const previous = process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED;
  const state = { profileId, employee, filters: {}, revoked: false, signedOut: false };
  globalThis.loginMembershipProbe = state;
  process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED = String(onboarding);
  try {
    const request = new Request("https://app.example/auth/neon/complete?next=/pos");
    request.nextUrl = new URL(request.url);
    const response = await GET(request);
    return { state, response, location: new URL(response.headers.get("location")) };
  } finally {
    if (previous === undefined) delete process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED;
    else process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED = previous;
    delete globalThis.loginMembershipProbe;
  }
}

test("login membership authorization uses the mapped TINDIO profile and active status", async () => {
  const { state, location } = await complete();
  assert.equal(state.rpc, "current_profile_id");
  assert.equal(state.table, "employees");
  assert.deepEqual(state.filters, { profile_id: "mapped-tindio-profile", status: "active" });
  assert.equal(location.pathname, "/pos");
  assert.equal(state.signedOut, false);
});

test("unmapped login is denied before membership lookup and the session is revoked", async () => {
  const { state, location } = await complete({ profileId: null });
  assert.equal(state.table, undefined);
  assert.equal(location.pathname, "/login");
  assert.equal(location.searchParams.get("session"), "failed");
  assert.equal(state.revoked, true);
  assert.equal(state.signedOut, true);
});

test("missing employee membership cannot enter POS while onboarding is disabled", async () => {
  const { state, location } = await complete({ employee: null });
  assert.equal(location.pathname, "/login");
  assert.equal(state.revoked, true);
  assert.equal(state.signedOut, true);
});

test("enabled onboarding routes a mapped identity without membership to account setup", async () => {
  const { state, location } = await complete({ employee: null, onboarding: true });
  assert.equal(location.pathname, "/account");
  assert.equal(state.signedOut, false);
});
