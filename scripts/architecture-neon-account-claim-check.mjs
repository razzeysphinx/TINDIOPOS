import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Neon account claim remains gated and non-enumerating", async () => {
  const [actions, authForm, recovery, completion, tokenRoute, browserApi, serverClient, authConfiguration, readOnlyToken] = await Promise.all([
    read("src/features/auth/actions.ts"),
    read("src/features/auth/auth-form.tsx"),
    read("src/features/auth/password-recovery-actions.ts"),
    read("src/app/auth/neon/complete/route.ts"),
    read("src/app/api/auth/token/route.ts"),
    read("src/features/pos/pos-v2-browser-api.ts"),
    read("src/lib/supabase/server.ts"),
    read("src/lib/auth/neon-web-proof.ts"),
    read("src/lib/auth/neon-read-only-token.ts"),
  ]);

  assert.match(actions, /isNeonWebCutoverEnabled\(\)/);
  assert.match(actions, /\/auth\/neon\/complete\?next=/);
  assert.match(actions, /return \{ redirectTo: result\.redirectTo \}/);
  assert.match(authForm, /window\.location\.assign\(state\.redirectTo\)/);
  assert.doesNotMatch(actions, /auth\.token\(\)/);
  assert.match(completion, /await auth\.token\(\)/);
  assert.match(completion, /export async function GET\(request: NextRequest\)/);
  assert.match(completion, /"current_profile_id"/);
  assert.match(completion, /revokeIncompleteSession/);
  assert.match(completion, /status", "active"/);
  assert.match(recovery, /If this email has a TINDIO account/);
  assert.doesNotMatch(recovery, /user not found|email does not exist/i);
  assert.match(recovery, /getNeonAccountClaimOrigin\(\)/);
  assert.match(recovery, /isNeonAccountClaimEnabled\(\)/);
  assert.match(authConfiguration, /TINDIO_AUTH_CUTOVER_MODE === "enabled"/);
  assert.match(authConfiguration, /TINDIO_AUTH_CLAIM_MODE === "enabled"/);
  assert.match(authConfiguration, /origin\.protocol === "https:"/);
  assert.match(tokenRoute, /isNeonWebCutoverEnabled/);
  assert.match(tokenRoute, /private, no-store/);
  assert.match(browserApi, /fetch\("\/api\/auth\/token"/);
  assert.match(serverClient, /createPosV2DatabaseClient\(token, options\)/);
  assert.match(serverClient, /getNeonReadOnlyToken\(\)/);
  assert.match(readOnlyToken, /cookieStore\.has\(NEON_AUTH_SESSION_COOKIE\)/);
  assert.match(readOnlyToken, /cache: "no-store"/);
  assert.doesNotMatch(readOnlyToken, /cookieStore\.(set|delete)\(/);
  assert.match(completion, /stage: "employee" \| "profile" \| "token" \| "unexpected"/);
});

test("Neon account claim surfaces and sanitized inventory exist", async () => {
  const [forgotPage, resetPage, inventory] = await Promise.all([
    read("src/app/(auth)/forgot-password/page.tsx"),
    read("src/app/(auth)/reset-password/page.tsx"),
    read("docs/architecture/TINDIO_SUPABASE_FINAL_INVENTORY_20261125.md"),
  ]);

  assert.match(forgotPage, /PasswordRecoveryForm/);
  assert.match(resetPage, /token/);
  assert.match(inventory, /exactly two email\/password users/);
  assert.match(inventory, /zero buckets/);
  assert.match(inventory, /zero functions/);
  assert.doesNotMatch(inventory, /service_role|password\s*[:=]|@[^\s]+\.[a-z]{2,}/i);
});
