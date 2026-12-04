# Isolated native account transaction runner

Historical first implementation batch below. The owner subsequently selected
shared main only and authorized the dedicated-role live verification, which
[passed](../../repository/NATIVE_ACCOUNT_RUNNER_VERIFICATION.md). Current scope
is application transport integration; do not create another database or branch.

Scope approved by the owner's continuation of the
[feasibility report](../../repository/NEON_IDENTITY_NATIVE_ALTERNATIVE.md).
Remain in Phase 2 / Package 1. No application wiring, deployment, hosted role
changes or production queries are part of this batch.

1. Add `apps/backend/test/account-transaction.test.mjs`: exercise the actual
   compiled runner with a controlled connection and verifier. Require token
   verification before checkout, parameter-bound claims, role enforcement,
   two-account reuse, rollback, cleanup-failure discard and no retries.
2. Add `apps/backend/src/database/account-transaction.ts`: reuse the existing
   `AuthTokenVerifier` contract and `pg` connection types. Initialize on the same
   connection before claims, begin a transaction, bind verified claims locally,
   enter the fixed restricted role, execute server-owned work, and commit or roll
   back. Confirm clean identity before returning a client to its pool. Preserve
   the original failure and discard uncertain connections. Reject missing or
   expired identity before executing work, including expiry during pool waits.
3. Run the focused test before and after implementation, compile/typecheck the
   Backend, lint changed files, and run the adjacent existing Auth verifier tests.
   Do not run financial, recovery, Mobile, browser or full Backend suites.
4. Record precise limits in the feasibility report and master index. This mocked
   connection proof cannot replace dedicated-role, real concurrent two-account
   native verification or an integrated application acceptance run.

Review focus: stale claims on checkout; rejected/expired token before business
execution; restored role after commit/rollback; rollback/commit uncertainty;
accidental public route, owner credential or application integration.
