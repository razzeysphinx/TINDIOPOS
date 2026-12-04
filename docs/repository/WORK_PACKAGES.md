# Supporting work records: nine packages

Updated 2026-12-04 (Asia/Shanghai). The owner's authoritative progress checklist
is [the original fourteen master phases](MASTER_DIRECTIVE_STATUS.md).
**Current master phase: 2 — Neon database verification; identity correction open.**
These nine packages retain task/evidence records beneath those phases. They are
not phase numbers, and no additional top-level package is to be created for a
newly discovered defect. Completed later work remains preserved.

Reuse still-current passing evidence. Rerun a check only after a relevant change,
new failure or unresolved concern, and record that reason. A package is complete
only when its acceptance conditions have evidence, not when its tooling exists.

| # | Work package | Current status | Remaining exit condition |
| --- | --- | --- | --- |
| 1 | Neon identity reliability | Native runner verified on main / application integration open | Dedicated-role fresh/reused/concurrent account isolation and native onboarding passed. Next: application transport integration, changed-path acceptance and original-account access. [Live proof and limits](NATIVE_ACCOUNT_RUNNER_VERIFICATION.md); [original Data API failure](NEON_IDENTITY_DIAGNOSTIC.md). |
| 2 | Database/account recovery proof | Open / local restore, hosted fork and account mappings verified | Recovery evidence passed in its recorded scope; both original account/profile mappings and current role/store references verified read-only. Actual account sign-in/authorization, production recovery/cutover and portable/off-site policy remain unverified. See [account mapping](MIGRATED_ACCOUNT_VERIFICATION.md), [local restore](BUSINESS_DATA_RESTORE_EVIDENCE.md) and [hosted scope](HOSTED_RECOVERY_EVIDENCE.md). |
| 3 | Code consolidation and cleanup | **CLEANUP REVIEW COMPLETE** | Scoped dependency, critical ownership, compatibility and obsolete-provider tooling review completed with relevant checks. Full candidate/diff acceptance remains Package 8; independent final review remains Package 9. |
| 4 | Remaining Web workflows | Open | Complete applicable onboarding, account/station and remaining screen/control acceptance. Reuse passing inventory, cash/loyalty refund and shift-close evidence unless affected. |
| 5 | Integrated Mobile testing | Open / device evidence unavailable | Current native offline sale, reconnect, server ACK and custody-aware close; applicable accessibility/hardware scope. Reuse the 36 passing local checks unless affected. |
| 6 | Backend/security readiness | Open | Managed Web proof URL validation gap fixed with a runtime regression. Establish deployment/forwarding target, authenticated APIs and remaining dependency/security findings. All nine non-main branches, including the previously retained three, are retired under the latest owner direction. |
| 7 | Performance verification | **Repository work complete / external acceptance open** | Search/cart/local sync, checkout/report workloads measured; demonstrated Web/Mobile costs fixed. Physical-device and deployed workload acceptance, reliable identity and historical growth-guard disposition remain explicit dependencies. See [review](PACKAGE_7_PERFORMANCE_REVIEW.md). |
| 8 | GitHub/release candidate preparation | Partial / release blocked | Review integrated pending changes, reconcile setup/deployment docs, prepare exact candidate and consolidated checks. Push/deployment are separate authorized actions. |
| 9 | Independent final audit and handover | Pending | Review the final candidate against the directive, then deliver the complete handover and separate readiness decisions. |

Phase 2 hosted continuation: quota was resolved by explicitly approved retirement
of the encrypted-backed migration-replay branch. The temporary recovery branch
was created and all 142 table fingerprints, 11 sequences and eleven catalog groups
matched. It expires 2026-12-05 at 13:32:30 Asia/Shanghai. No production cutover or
Auth sign-in is certified. See [verified scope](HOSTED_RECOVERY_EVIDENCE.md);
the [earlier drill plan](HOSTED_RECOVERY_PLAN.md) retains preparation/failure history.

Latest independent Package 4 fix: service-worker registration rejection is now
handled with a fixed diagnostic warning. Four component checks, focused lint and
Web type checking passed. This does not resolve the intermittent sign-in stall
or Package 1 identity blocker. See [bounded Web fix](SIGN_IN_TIMEOUT_DIAGNOSTIC.md).

Latest main-only consolidation: data/account preservation and local/deployed
connection cutover passed; exactly one Neon branch remains. Nine non-main
branches were retired. This supersedes earlier isolation/retention instructions.
[Recorded scope and remaining acceptance](MAIN_DATABASE_CONSOLIDATION.md).

## Package 3: completed cleanup batch

- Removed the unused root direct dependency `@neon/env`; explicit scans of source,
  tooling and configuration found only its manifest reference. `neon.ts` imports
  `@neon/config/v1`, which remains, and `hello.ts` has no dependency on it.
- Regenerated the lockfile offline with scripts disabled. Frozen offline lockfile
  validation passed. Existing peer/deprecation warnings remain; no security-audit
  resolution is claimed from this dependency removal.
- Removed the retired `supabase/.temp` lint ignore and corrected two lint comments.
- Corrected current folder ownership for Backend, canonical SQL tests and the
  retired top-level provider directory. Marked the older cleanup audit explicitly
  historical, preserving its evidence.
- Three relevant checks passed: directory documentation, package script targets
  and Markdown links. Targeted ESLint and scoped whitespace checks passed. No
  application, database, Mobile or browser suite was repeated for this batch.

## Package 3: retained items and next boundary

The initial Package 3 inventory found zero direct Supabase SDK imports in Web,
Backend, Mobile or shared runtime source. Its seven SDK-importing scripts were
classified or migrated as follows:

| Script group | Treatment |
| --- | --- |
| `phase-04-neon-api-certification`, `phase-04-pos-v2-core-deployed-check`, `phase-04-v2-final-deployed-certification` | Authentication ported to the installed Neon SDK through one shared helper. Stable package/recovery callers and API assertions remain intact. Mocked-HTTP authentication checks passed; live hosted certification remains unexecuted. |
| `phase-05-neon-runtime-profile`, `phase-05-purchasing-runtime-check` | Both package aliases retired after consumer tracing. Historical files remain; current representative profiling belongs to Package 7. |
| `phase-e-supabase-rollback-proof` | Package alias retired; closure check now requires its absence while preserving the historical harness and evidence. Not a supported current rollback operation. |
| `recovery/r8/neon-recovery-r8-controlled-write-certify` | Preserve protected recovery tooling/history; not an active runtime dependency. |

Remaining obsolete source assumptions are tracked in the bounded reader queue
below. They remain visible as certification debt; no check was silently skipped. The current I1 inventory check now verifies existing
Neon boundaries and absence of direct Supabase SDK dependencies. Historical I1/H5
JSON decisions remain unchanged. The E3/E4/E5/Mobile/F3 and activation checks now
assert current Neon-only runtime selection while preserving managed-endpoint
validation, issuer/algorithm/role checks, custody separation and historical
evidence. The three Phase 04 harnesses now use one Neon authentication helper
without changing stable package/recovery callers. No current hosted or production
certification pass is claimed. Remaining Package 3 scope is certification-catalogue
classification of historical/provider-specific tooling and semantic ownership
review of money, inventory, permissions and offline replay boundaries.

The E1 current-wiring checks and the Android production secure-storage check now
reference the canonical Neon clients and Mobile auth adapter. Their historical
documents are preserved. No script still references either deleted client path
(`src/lib/supabase/client.ts` or `apps/mobile/src/lib/supabase.ts`). This is a
reference-scan result, not certification of the full package catalogue.

Reconciling endpoint guards exposed a real Package 6 defect: Web proof
configuration accepted an arbitrary HTTPS host because provider selection no
longer validated the URL. A direct configuration regression reproduced it without
calling the SDK or a network. The configuration now invokes the existing managed
Neon URL validator before returning the endpoint. Its four focused E4 checks
passed after the one-line fix. Other unchanged passing results were reused.

The plan-only removal gate now protects the actual archive, recovery and evidence
roots. It rejects aliases, Windows case/separator variants, parent folders,
trailing-slash ancestors and paths outside the repository. It does not execute
deletions or authorize external project retirement. Relevant inventory, historical
archive-hash and closure checks passed; the final planner set passed all four
checks after review identified and corrected path-alias edge cases. Previously
passing application and database suites were not rerun for this tooling change.

The scan found 103 runtime-source files and 207 script files containing a
case-insensitive Supabase marker. A marker can be a local variable, legacy
compatibility value, negative assertion or history; it is not proof of an active
provider connection. Broad renaming would create churn without removing a
dependency. Session compatibility, unresolved financial custody and immutable
history remain preserved.

No byte-identical source groups were found in the scanned Web, Backend/Mobile
`src` and shared-package roots. This does not establish absence of semantic
duplication or complete the ownership review. Local scan evidence:
`.audit/package3-reference-inventory.json`.

## Package 3: critical ownership decisions

This is a traced boundary review, not complete semantic review of every source file.

| Boundary | Shared or final owner | Platform adapters retained | Decision |
| --- | --- | --- | --- |
| Decimal money input | `packages/contracts/src/money.ts` | Web `catalog-money.ts` reexports the shared converter; shared checkout maps amounts through it | Removed the duplicate conversion without changing validation, two-decimal behavior or caller APIs. Formatting remains presentation-owned. |
| Cart and refund rules | Shared `cart.ts` / `refund.ts`; final posted amounts remain canonical SQL checkout/refund RPC decisions | Web POS/receipt controls and Mobile local cart/receipt controls | Keep local display/selection adapters; do not duplicate paid-value or loyalty-refund allocation in clients. |
| Inventory | Canonical SQL inventory/count/purchasing/transfer RPCs | Web inventory actions/read models and Backend POS transport | Retain scope-aware wrappers and read models; source tracing does not certify every inventory operation. |
| Authorization | Shared permission/request vocabulary plus SQL actor/RLS checks | Web business-context capability helpers and Backend verified-claims/API guards | Retain layered denial and legacy capability mappings. The known missing-claims defect remains Package 1. |
| Offline replay and custody | Shared checkout/sync contracts plus SQL device sequence/idempotency/custody enforcement | Mobile SQLite outbox/intents/coordinator and Web IndexedDB/account-transition storage | Storage and platform lifecycle implementations serve different owners; do not merge or delete them as name duplicates. Physical/integrated proof remains Package 5. |

The unused-at-runtime `src/lib/auth/identity-provisioning.ts` wrapper still has a
protected R8 recovery-script reader. It is preserved as compatibility tooling;
the SQL provisioning RPC is independently required by the synthetic fixture.
Removing the wrapper solely because current login does not call it would break
that recovery consumer.

The retired Supabase JWKS package alias and its manual-catalogue entry are removed.
The historical JWKS script remains present. Its source-account/recovery context is
not promoted to an active Neon release prerequisite or relabeled a current pass.

## Package 3: resolved stale-reader queue

A constant-path source scan found 18 readers of absent root-relative paths. One
is intentional: the canonical installer checks that `supabase/migrations` is
absent. The other 17 were current Backend architecture checks reading
`apps/backend/src/database/neon-data-api-fetch.ts`. All 17 now inspect the actual
token-scoped Neon clients, preserving their domain-specific assertions. The
complete 85-case batch passed. The scan does not cover computed paths, all
dependency edges or all obsolete assertions.

| Current package check | Reader |
| --- | --- |
| `test:architecture-backend-attendance-mutation` | `scripts/architecture-backend-attendance-mutation-ownership-check.mjs` |
| `test:architecture-backend-bootstrap` | `scripts/architecture-backend-bootstrap-compatibility-check.mjs` |
| `test:architecture-backend-checkout` | `scripts/architecture-backend-checkout-ownership-check.mjs` |
| `test:architecture-backend-customer-creation` | `scripts/architecture-backend-customer-creation-ownership-check.mjs` |
| `test:architecture-backend-customer-display` | `scripts/architecture-backend-customer-display-ownership-check.mjs` |
| `test:architecture-backend-favorite-tile` | `scripts/architecture-backend-favorite-tile-ownership-check.mjs` |
| `test:architecture-backend-offline-checkout` | `scripts/architecture-backend-offline-checkout-ownership-check.mjs` |
| `test:architecture-backend-open-ticket-cancel` | `scripts/architecture-backend-open-ticket-cancel-ownership-check.mjs` |
| `test:architecture-backend-open-ticket-merge` | `scripts/architecture-backend-open-ticket-merge-ownership-check.mjs` |
| `test:architecture-backend-open-ticket-move-lines` | `scripts/architecture-backend-open-ticket-move-lines-ownership-check.mjs` |
| `test:architecture-backend-open-ticket-save` | `scripts/architecture-backend-open-ticket-save-ownership-check.mjs` |
| `test:architecture-backend-open-ticket-split` | `scripts/architecture-backend-open-ticket-split-ownership-check.mjs` |
| `test:architecture-backend-receipt-administration` | `scripts/architecture-backend-receipt-administration-ownership-check.mjs` |
| `test:architecture-backend-refund` | `scripts/architecture-backend-refund-ownership-check.mjs` |
| `test:architecture-backend-sale-exchange` | `scripts/architecture-backend-sale-exchange-ownership-check.mjs` |
| `test:architecture-backend-sync-push` | `scripts/architecture-backend-sync-push-ownership-check.mjs` |
| `test:architecture-backend-transfer-receipt` | `scripts/architecture-backend-transfer-receipt-ownership-check.mjs` |

Resolved together: all 17 related readers. The final source scan found only
the canonical installer's intentional absence guard. Original queue evidence is
preserved in `.audit/package3-certification-reference-queue.before17.json`;
current queue evidence: `.audit/package3-certification-reference-queue.json`. Money
characterization passed before/after; all four workspace typechecks passed after
the shared export change. Targeted lint, current Neon contract checks (8), JWKS
retirement check (1), and scoped review passed. Application behavior campaigns
and database suites were reused because their implementation did not change.

## Package 3: completed Backend transport-check batch

- Original 17-file baseline: 85 cases, 67 passed and 18 failed. After reconciliation:
  **85 passed / zero failed**. AST comparison confirmed identical case names,
  18 changed obsolete transport cases and 67 unchanged case bodies.
- A related positive-assertion scan identified 12 more cases that mentioned the
  retired factory without reading its file. All 12 failed before correction and
  passed afterward. Only these 12 cases were run; the 85-case result was reused.
- Current requirements are actual `NeonPostgrestClient` construction, forwarding
  the caller token through `fetchWithToken`, configured claim verification and
  exclusion of SDK API keys/privileged credentials. Domain RPCs, device headers,
  permission, response, ordering, replay and proxy assertions remain present.
- Both scopes passed targeted lint, whitespace checks and independent review.
  No application, database or hosted code changed; no full Backend suite ran.
- No positive retired-factory assertions remain in the scanned Backend
  architecture checks. Negative exclusions in compatibility oracles remain:
  they deliberately forbid coupling those pure contracts to transport code.

The catalogue/dependency foundation review and remaining compatibility ownership
classification still need closure before marking Package 3 complete. This batch
does not certify deployment, live JWT-context propagation or runtime isolation.
Evidence: `.audit/package3-readers-before.log`, `.audit/package3-readers-after.log`,
`.audit/package3-readers-preservation.json`, and the
`.audit/package3-remaining-factory-*.log` files.

## Package 3 closure record � 2026-12-04

The agreed cleanup/ownership review is complete. This means the traced duplicate,
provider-tooling, direct dependency and compatibility decisions have been made;
it does not mean every script passed a fresh full catalogue run or that the
whole system is ready to release. Package 8 must review the integrated dirty
candidate/diff, and Package 9 must independently reaudit it.

Final current-boundary fixes: Backend foundation now requires the actual Neon SDK
manifest instead of the removed Supabase SDK. Login membership now executes the
actual completion handler with scoped mocked services, testing mapped profile
and active status, unmapped denial/revocation, missing-member denial and the
explicit onboarding exception. The changed foundation case plus four login
cases passed. No application login behavior was altered and the live
missing-claims issue is not resolved by these tests.

The dependency inventory covers 68 remaining direct dependency/dev-dependency
entries across all five workspace manifests: 47 have static code/config consumers,
six supply implicit compiler types, and fifteen have explicit retention decisions.
No entry remains unclassified in this bounded review.

| Retained category | Packages / evidence |
| --- | --- |
| Developer tooling | shadcn CLI for the existing component/tooling configuration |
| Framework dependencies and required peers | Expo Router/Expo dependencies on @expo/ui, expo-font, expo-glass-effect, expo-symbols, expo-linking and react-native-screens; inspected installed metadata |
| Existing native/navigation peer stack | react-native-gesture-handler, react-native-reanimated and its react-native-worklets peer retained; optional peer status alone does not justify changing the native stack |
| Web development renderer | react-dom and react-native-web support the declared expo start --web target; browser preview is not Android evidence |
| Recorded native baseline | expo-device and expo-image remain explicitly named in the preserved MOB-10 native baseline |
| Native configuration | expo-system-ui supports the app's userInterfaceStyle configuration; checked [Expo SDK57 SystemUI documentation](https://docs.expo.dev/versions/v57.0.0/sdk/system-ui/) |

Removed only expo-web-browser in this closure batch: no app/config, recorded native
baseline or declared framework consumer was found. Refreshed the lock offline
with lifecycle scripts disabled, then completed a frozen offline install using
the store directory already recorded in node_modules metadata. The initial
install refused to purge the mismatched store without a TTY; no purge was forced.
The removed direct module link is absent. A fresh Android bundle export to
ignored .audit/package3-mobile-export passed, as did Mobile typechecking and lint
(zero errors, one known unused _info warning). The export is not a physical
installation, native signed build or device-session certification.

Scoped review found no blocker in these changes. Pre-turn lockfile version
equality could not be independently verified against the large preexisting
working-tree diff; do not claim that equality. Frozen installation and the
current bundle prove consistency of the present candidate, while complete lock
and dependency diff review remains explicitly in Package 8.

All prior unchanged passing evidence was reused. No hosted campaign, database,
production branch, account source, financial custody, archive or Git history was
modified. Nothing was staged or committed. Remaining acceptance now proceeds in
the other eight work packages, with Package 7 next; Package 1's initialization
correction and Package 5's physical/integrated evidence remain open.

Evidence: .audit/package3-dependency-consumers.json,
.audit/package3-dependency-decisions.json,
.audit/package3-foundation-login-before.log,
.audit/package3-foundation-login-after.log,
.audit/package3-mobile-lock.log, .audit/package3-mobile-install.log,
.audit/package3-mobile-export.log, .audit/package3-mobile-final-types.log and
.audit/package3-mobile-final-lint.log.
