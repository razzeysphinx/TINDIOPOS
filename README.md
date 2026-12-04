# TINDIO

TINDIO is a multi-store point-of-sale and business-management platform with a
Next.js Web Back Office/POS and a native Expo/React Native Android POS.

## Architecture

The approved modernization target is one monorepo with independently deployable
Web, Mobile, and Backend applications, Neon Auth, and the existing canonical
Neon PostgreSQL database. Web, Backend and Mobile authentication use Neon Auth.
Application queries use the Neon Data API client.
See the [current master phase and remaining scope](docs/repository/MASTER_DIRECTIVE_STATUS.md),
[detailed system audit](docs/repository/SYSTEM_AUDIT_HANDOVER.md),
[historical architecture audit](docs/architecture/TINDIO_CURRENT_ARCHITECTURE_AUDIT.md)
and [migration ADR](docs/architecture/ADR-0001-neon-only-auth-and-backend-boundary.md).

- `src/` — Next.js 16 App Router application, web POS, Back Office, API routes,
  authentication boundaries, and business services.
- `apps/backend/` — independently deployable API with authenticated account and
  POS operations. Web account API forwarding uses `TINDIO_STATION_BACKEND_URL`.
- `apps/mobile/` — Android-first Expo SDK 57 cashier application with local
  SQLite, durable transaction custody, offline cash sales, and synchronization.
- `apps/store-hub/` — retained Store Hub transport. It is deliberately deferred
  from the v1 release and is not a certified merchant feature.
- `packages/contracts/` — platform-neutral versioned contract foundation. The
  existing POS contract remains a compatibility facade during incremental extraction.
- `database/` — canonical business schema. `database/baseline/` holds the immutable
  baseline, followed by ordered forward migrations and provider adapters.
- `database/tests/` — PostgreSQL business-integrity fixtures and pgTAP checks.
- `archive/database/` — historical Supabase migration chain retained for audit
  and recovery integrity; never use it as the normal production install path.

Neon PostgreSQL database `tindio_r6_recovery` on branch `main`
(`br-lucky-sunset-b553a678`) is the shared application and hosted-test target.
Do not create isolated Neon test branches. The source transfer has been verified;
deployed consumers and retirement are tracked in the
[consolidation record](docs/repository/MAIN_DATABASE_CONSOLIDATION.md).
Historical `neondb` is reference-only. Main migrations through 0088 have been
applied with preservation checks. Existing deployed Web code was rebuilt with
main endpoints; pending workspace code was not uploaded. Earlier owner sign-in
evidence predates this cutover. Main account sign-in, authenticated workflow
verification and independent Backend deployment remain pending.
Current evidence and release blockers are maintained in the
system audit checkpoint linked above.
Browser and mobile clients reach business data through authenticated application/API
boundaries; they do not replace server-side authorization or database rules.

## Mobile operating model

The native POS is local-first. Product/reference snapshots are stored in SQLite,
and accepted offline work is held in a durable outbox with stable device and
transaction identity until the server reconciles it. The supported v1 offline
payment scope is cash only on a prepared, authorized terminal. Card/electronic
payments, unsupported carts, and expired authorization fail closed. Store Hub,
external scanners, printers, cash drawers, customer displays, and payment
terminals remain deferred or unsupported unless their specific evidence gate is
completed.

## Local setup

Requirements: Node.js 22, pnpm 10, and
Android tooling only when building or running the native app.

Use the existing shared main database. Do not create another test database or
run a baseline installer over main's preserved data.

```powershell
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
# Configure Neon Auth and Data API values in .env.local.
pnpm dev
```

Set main's Neon Auth and Data API configuration from `.env.example`.
Never put database passwords, device secrets and signing
material, or release credentials in the repository or any `NEXT_PUBLIC_*` /
`EXPO_PUBLIC_*` secret position.

For mobile setup, builds, physical-device testing, and release inputs, see
[apps/mobile/README.md](apps/mobile/README.md).

## Quality and certification

```powershell
pnpm typecheck
pnpm mobile:typecheck
pnpm lint
pnpm build
pnpm certify:static
pnpm mobile:export:android
```

The following local-fixture checks describe retained historical tooling. They
are not current run instructions under the one-database policy. Their installers
must not be redirected to main. Reconcile this tooling and the baseline CI
workflow with the shared-main policy before final database/CI acceptance; no
discarded gate is being counted as passed.

Local SQL checks require `TINDIO_LOCAL_DATABASE_URL` pointing to a disposable
loopback PostgreSQL database named `tindio_test_*` with pgTAP, pgcrypto, pg_trgm
and plpgsql_check extension packages available. After installing the disposable
fixture, `pnpm test:db:function-lint` checks the linter's regression fixtures and
`node scripts/database/lint-local.mjs` checks application PL/pgSQL functions.
These checks roll back their extension/fixture changes. Errors and trigger
functions without a relation context fail the gate; warnings remain visible.
Function lint does not certify dynamic SQL or runtime behavior.
`pnpm test:db:refund-concurrency` uses that same guarded local target to verify
overlapping refund retries, competing remaining quantities, conflicting payloads,
rollback recovery and points-only restoration. It observes two real waiting
database sessions and checks exact payment, stock and points effects.
Database types use PostgreSQL catalogs through the existing local driver.
`pnpm test:db:type-renderer` checks TypeScript compatibility without a database;
`pnpm test:db:type-catalog` checks catalog decoding against the local fixture.
`node scripts/database/verify-types.mjs` verifies regeneration and always restores
the existing file. To intentionally refresh it for review, run
`node scripts/recovery/refresh-local-database-types-contract.mjs` after installing
the canonical fixture. The first refresh changes generator formatting and may
expose schema drift; review that diff before accepting type stability. Unsupported
PostgreSQL types stop generation rather than producing loose fallback types.
`pnpm test:db:concurrency-binding` checks RPC parameter binding without a database.
`pnpm test:db:concurrency` runs the local session/RLS regression and all ten
business runners: adjustments, counts, product units, purchase receipts, supplier
returns, reconciliation, direct transfers, request transfers, replenishment
settings and composite production. It uses separate authenticated database sessions and commits
synthetic fixture data in the disposable database. Reinstall the local fixture
when a clean database is needed. Direct fixture table operations use the same
authenticated role. Privileged replenishment fixture setup runs in one transaction
so a failure restores both its data and trigger state. This batch covers database
operations; managed sign-in and HTTP transport require separate verification.
`pnpm test:phase-14-browser` builds the Web app and runs its 20 Phase 14 browser
scenarios through local HTTPS against the existing shared Neon main.
Export the `TINDIO_E2E_NEON_*` values, `NEON_API_KEY`, and local
`TINDIO_E2E_TLS_KEY` / `TINDIO_E2E_TLS_CERT` paths into the command's environment.
The runner selects its target from explicit process variables and overrides the
Web build's connection settings. The branch
must already have Auth, Data API, password signup and OTP verification configured,
the current application schema, and the Neon CLI available for fixture verification.
Install all canonical migrations and the Neon identity provider adapter first;
the fixture verifies that its provisioned profile resolves through the current
Neon identity link before creating a business. The suite stops at its first failure.
Provide a matching test certificate/key for `127.0.0.1`; no CA is installed and no
global TLS checks are disabled. Playwright Chromium must already be installed.
The preflight accepts only the configured project's default main with matching
Auth/Data API and rejects retired or protected targets. It does not create a branch.
Fixture accounts and businesses remain in main. Business setup
uses fixture RPCs before browser sign-in; onboarding UI and the newer station/account
feature flags are outside this Phase 14 suite. Evidence requires all 20 unique
results from the current run before it can update the browser handover.
The complete certification command still reports outstanding provider-portability
gates. Current focused PostgreSQL CI checks run separately from that full gate.
Static certification runs the shared backend suite once before its dependent
architecture checks and includes all Mobile runtime test files. Individual package
commands retain their standalone behavior.
Passing repository checks does not upgrade deferred physical Android, hardware,
accessibility, signing, Google Play, or real-store evidence.

## Documentation entry points

- [Master directive progress, blockers and next actions](docs/repository/SYSTEM_AUDIT_HANDOVER.md#master-directive-progress)
- [POS workflow trace and current refund blockers](docs/repository/POS_WORKFLOW_AUDIT.md)
- [Repository documentation index](docs/README.md)
- [Repository structure](docs/repository/REPOSITORY_STRUCTURE.md)
- [Canonical mobile/Neon source of truth](docs/TINDIO_MOBILE_NEON_SOURCE_OF_TRUTH.md)
- [Canonical recovery source of truth](docs/recovery/TINDIO_NEON_RECOVERY_SOURCE_OF_TRUTH.md)
- [Mobile program index](docs/mobile-program/README.md)
- [Database architecture](docs/architecture.md)
- [Recovery and governance](docs/backup-recovery-and-data-governance.md)

Release status is intentionally fail-closed: `apps/mobile/production-release.json`
remains the machine-readable production gate. Do not infer production approval
from a successful development build or static test run.
