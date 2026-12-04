# Repository Scripts

Scripts are operational interfaces, certification inputs, and historical
recovery tools—not disposable files merely because a package alias does not
reference them.

The former `certify:phase-e:supabase-rollback` package command is retired after
the Neon-only runtime migration. `phase-e-supabase-rollback-proof.mjs` and its
recorded evidence remain historical material, not a supported current rollback
operation. The Phase E closure check preserves those records without requiring
the retired command or reinstalling a Supabase SDK.

The `profile:phase-05:neon` and `profile:phase-05:purchasing` aliases are also
retired. Their scripts retain obsolete Supabase authentication setup; the
purchasing harness was already classified as infrastructure-defective in its
historical Phase 05 record. Keep those files as references, not current performance
evidence. Representative current profiling remains an open Package 7 task.

The three stable Phase 04 API/core/final harnesses now share
`lib/neon-certification-auth.mjs`, using the installed Neon Auth SDK. Configure
`NEON_AUTH_BASE_URL`, `TINDIO_AUTH_ORIGIN`, and the existing disposable
`TINDIO_PHASE_04_TEST_EMAIL`/`TINDIO_PHASE_04_TEST_PASSWORD`; Data API and deployment
settings retain their existing names. Supabase URL/key configuration is no longer
used by these harnesses. The upstream SDK's `SupabaseAuthAdapter` name describes
its compatibility API, not a Supabase provider connection.

`pnpm test:phase-04-neon-auth` validates this boundary with mocked HTTP and the
real SDK. It does not execute the hosted load campaign, authorize production
traffic, or certify the deployment. The known identity-initialization blocker
remains open; an older bounded identity-mapping retry in the final harness must
not be treated as its resolution.

The former `test:phase-04-supabase-jwks` alias is retired and is no longer a manual
current-certification prerequisite. Its historical script is preserved. Current
Neon authentication and verifier checks own the active endpoint/signature rules;
source-account backup and recovery acceptance remain separate Package 2 work.

## Current layout

- `database/` — canonical installer implementation.
- `lib/` — shared script helpers.
- `recovery/` — protected recovery phases and evidence tooling.
- root `mobile-*`, `inventory-*`, `phase-*`, provider, certification, and
  operations scripts — stable paths referenced by the package
  catalogue, workflows, documentation, phase contracts, and other scripts.

## Naming convention for new scripts

Prefer `<domain>-<behavior>-check.mjs` for deterministic source checks,
`<domain>-<behavior>-certification.mjs` for runtime certification, and
`apply-<domain>-<operation>.mjs` only for explicit state-changing operations.
Put new shared helpers in `lib/` and canonical installer work in `database/`.

Static repository certification consolidates the shared `backend:test` prerequisite
for the 49 architecture checks that use the same backend-suite-plus-Node-test form.
The suite runs once, followed by each dependent check. A failed prerequisite blocks
those checks and fails certification. Commands with lifecycle hooks or a different
shape retain normal package execution. Standalone package commands are unchanged.
The `test:mobile-runtime` entry runs all `apps/mobile/test/*.test.mjs` runtime
tests once in the same catalogue; native hardware remains outside those harnesses.

Do not mass-move existing root scripts for aesthetics. A move requires a proven
reference graph and atomic updates to package scripts, workflows, phase
contracts, documentation, tests, and script-to-script paths. The singular
`inventory-count-stocktake-check.mjs` and plural
`inventory-counts-stocktake-check.mjs` are not duplicates: one protects earlier
batch/import behavior and the other protects the later canonical lifecycle.
