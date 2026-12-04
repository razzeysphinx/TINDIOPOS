# TINDIO system audit checkpoint

Audit started 2026-12-02. Latest reconciliation 2026-12-04 (Asia/Shanghai).
Status **INCOMPLETE - Phase 11 acceptance is open. Phase 12 preparation is partial.**

Execution follows the owner's [fourteen-phase status index](MASTER_DIRECTIVE_STATUS.md).
**Current phase: 2 — Neon database verification; identity correction open.**
Latest Phase 2 result: the [dedicated native runner](NATIVE_ACCOUNT_RUNNER_VERIFICATION.md)
passed real main-database account isolation, fresh/reused/concurrent connection,
token-denial and commit/rollback checks. Two synthetic accounts/businesses were
created; original account passwords and business records were untouched. Signup
was restored. Subsequent [local application integration](NATIVE_ACCOUNT_APPLICATION_ACCEPTANCE.md)
passed production compilation, two real browser account sign-ins, business
separation, HTTP account review and forged-token/spoofed-header rejection.
First-time browser business setup and membership persistence passed after the
owner approved one synthetic account. Signup was immediately restored to disabled.
Workspace entry passed for both the existing synthetic owner and newly onboarded
account following a connection-queue correction. Bounded local account-flow
acceptance is complete.
The new code is not deployed. Data API and original-account acceptance remain open.
Latest owner direction and completed consolidation: exactly one Neon branch
remains, default `main`. All 133 application tables and original account records
were preserved, main is through migration 0088, local configurations were switched,
and the existing deployed Web code was rebuilt with main endpoints. Nine non-main
branches were deleted after verified encrypted archives of the source/latest-test
state. This supersedes earlier retained-branch and isolated-test instructions.
See [main consolidation](MAIN_DATABASE_CONSOLIDATION.md) for failures, checks and
limits. Identity reliability, original-account sign-in and final acceptance remain open.
The [nine package records](WORK_PACKAGES.md) are subordinate task/evidence groups.
Scoped cleanup and repository performance work are preserved; their remaining
integrated acceptance is explicit. Reuse passing evidence unless a relevant
change, new failure or unresolved concern justifies rerunning it.

## Historical master directive checkpoint

Latest browser continuation: [focused sign-in follow-up](SIGN_IN_TIMEOUT_DIAGNOSTIC.md)
observed one stalled synthetic-owner attempt and one successful workspace
navigation. A local service-worker certificate exception was captured on the
successful attempt, so it does not establish the stall's cause. No product fix,
original-account acceptance or identity-blocker resolution is claimed.

Latest account continuation: [both original account mappings](MIGRATED_ACCOUNT_VERIFICATION.md)
passed read-only production checks for their original profiles, unique Neon
identity links, credential-record presence and valid current role/store references.
Email verification is not required by the current password policy. Passwords and
accounts were not changed; actual UI sign-in remains unverified. The documented
available-preload-libraries API does not offer pg_session_jwt, so it did not supply
an identity correction. No provider configuration or application behavior changed.

Latest Phase 2 continuation: [hosted fork verification](HOSTED_RECOVERY_EVIDENCE.md)
passed across 142 tables, 11 sequences and eleven catalog groups. The owner
explicitly approved retiring the encrypted-backed migration-replay branch;
the replacement has a distinct password and expires 2026-12-05 at 13:32:30
Asia/Shanghai. Production and retained branches were unchanged. This supersedes
earlier quota-blocked status only; managed identity/account sign-in, actual
production recovery/cutover and portable/off-site policy are not certified.

Current Phase 2 continuation: the retained encrypted two-user/two-identity export
passed a lossless local archive round-trip with exact field/password preservation,
duplicate/orphan controls and post-rollback equality. See
[account recovery evidence](ACCOUNT_RECOVERY_EVIDENCE.md). This supersedes only
the earlier decryption-only archive status, not the unresolved operational Auth,
migrated-account sign-in, full business-database or portable recovery gates.
No hosted writes occurred. The task-owned temporary container was stopped.

The subsequent [business-data restore rehearsal](BUSINESS_DATA_RESTORE_EVIDENCE.md)
restored the approved isolated branch into a local canonical schema and reconciled
133 tables, 11 sequences, 419 foreign keys, financial totals and inventory math.
The original import's verifier failures and later successful reconciliation are
distinguished in that record. Hosted/platform/Auth and off-site recovery remain
open; no production data was mutated and the temporary target was stopped.

The following table is a retained earlier checkpoint for the user's pasted master
directive: fourteen main phases plus conditional Phase 1B. Current status is in
[MASTER_DIRECTIVE_STATUS.md](MASTER_DIRECTIVE_STATUS.md), which supersedes this
table and later checkpoint summaries wherever they disagree.
No whole phase is accepted as complete from an inventory, a build, mocked checks or
implemented test tooling alone. Evidence recorded in earlier sessions is identified
as recorded evidence; this reconciliation did not rerun production database queries.

| Phase | Status | Established evidence | Remaining exit condition |
| --- | --- | --- | --- |
| 1 — Workspace discovery | PARTIAL | Architecture maps and file inventories exist. Current Git inventory finds 2,521 present tracked/nonignored paths. | Reconcile inventory to the final tree and map semantic review coverage across applications, scripts, configuration and documentation. A path count does not establish full review. |
| 1B — Conditional Loyverse benchmarking | TRIGGERED / FOCUSED RESEARCH RECORDED | Weighted-refund behavior was checked against official Loyverse documentation after the workflow trace found a gap. References and scope are recorded in `POS_WORKFLOW_AUDIT.md`. | Resolve the weighted-refund gap and apply the directive's research triggers to other uncertain POS behaviors. No broad feature-parity claim is made. |
| 2 — Neon database audit | PARTIAL | Recorded catalog checks, reconciliation of 1,115 completed sales and preservation checks passed. Migrations 0060–0083 were applied to canonical production in one transaction with before/after fingerprints preserved. | Complete hosted privilege/release checks and a recovery rehearsal. All 80 SQL files, strict function lint, catalog checks and reviewed generated-type stability passed locally through 0087. Clean PostgreSQL 18 installation, all ten business concurrency runners and five refund races passed. Recovery branch creation is recorded; restoration remains untested. |
| 3 — Eliminate Supabase | RUNTIME MIGRATED / ACCEPTANCE OPEN | Web, Backend and Mobile runtime integrations moved to Neon. Direct SDK dependencies and the top-level provider directory were removed. The 79 SQL tests and historical archive were preserved. | Classify remaining active legacy scripts/configuration/documentation and upstream Supabase-named OSS packages. Verify both migrated accounts and required workflows on the current release, and rehearse backup recovery. External project deletion is a separate operation. |
| 4 — Single source of truth | PARTIAL | Shared contracts, database clients and Backend authentication boundaries were consolidated. | Finish the ownership/duplicate review for money, inventory, authorization and offline replay across Web, Backend and Mobile. Document each remaining compatibility boundary and its consumer. |
| 5 — Cleanup | PARTIAL | Provider adapters and unused infrastructure were removed. Local audit, generated output and 70 scratch files are excluded from source control. | Finish reference-backed cleanup of remaining obsolete scripts, imports and dependencies. Preserve existing user work, financial custody, fixtures and immutable history. |
| 6 — Folder organization | PARTIAL | Canonical database/provider/test boundaries and application/shared-contract ownership exist. Framework-discovered paths were preserved. | Reconcile folder ownership documentation and remaining exceptions against the final source tree. Verify consumers before further moves. |
| 7 — Web functional audit | PARTIAL | Recorded production build and public route checks passed. An earlier owner dashboard session was verified. The current inventory browser suite passed all 20 scenarios on the approved isolated Neon branch, with no retries or skipped cases. | Extend the established inventory/sign-in proof to remaining applicable browser flows and close screen/control coverage gaps. The Phase 14 suite excludes onboarding UI and newer account/station feature flags. |
| 8 — Mobile functional audit | PARTIAL | Provider removal, typechecking and focused custody/replay checks are recorded. Earlier broader automated checks and Android export passed. | Verify current release startup/session, sale/payment/refund, synchronization, failure recovery and accessibility. Close applicable physical-device/scanner/printer gates against the agreed release scope. Deferred Store Hub capability is not certified as shipped. |
| 9 — Backend, security and integrity | PARTIAL / OWNER DEFERRAL | Recorded financial/tenant checks passed. Six compute-backed database branches, including production, received distinct rotated credentials. | Confirm Backend deployment/forwarding configuration, current authenticated API workflows and remaining advisories. Three retained branches remain unchanged at the owner's instruction; that deferral does not establish full credential containment. |
| 10 — Performance | OPEN | Repeated Backend validation was consolidated. Earlier J1 source-count guards failed; live latency/capacity was not established. | Repair measurement coverage after provider-file moves, investigate the guard discrepancy without inflating thresholds, and measure representative search/checkout/sync/report paths on an isolated target. |
| 11 — Consolidated testing | EXECUTION PARTIAL / ACCEPTANCE OPEN | PostgreSQL pgTAP/catalog/function lint, catalog type generation, all ten concurrency runners and the isolated Neon/HTTPS browser runner are implemented. Clean local installation, all ten business concurrency runners, overlapping refund scenarios, isolated refund SQL proofs, 81 SQL files (1,760 assertions), strict function lint, catalog checks, reviewed type regeneration and the twenty-case inventory browser suite passed. | Complete broader financial browser/device workflows after the isolated 0088 receipt fix and passing cash-refund/replay browser proof, including the directive's cross-platform sale-to-shift-close acceptance path. Full current certification is not green. |
| 12 — GitHub and production readiness | PARTIAL / RELEASE BLOCKED | Source changes were inventoried and grouped. Whitespace and bounded artifact/secret checks passed at recorded checkpoints. The Web deployment is recorded separately from Git history. | Review the integrated diff and remaining advisories, bind checks/builds/CI to an exact candidate, reconcile setup/deployment docs and prepare local commits. No push is authorized by this checklist. |
| 13 — Independent reaudit | NOT STARTED | Earlier scoped reviews are recorded. | Independently review the final integrated candidate against every directive acceptance condition after implementation and consolidated verification. Earlier subset reviews do not close this phase. |
| 14 — Final handover | CHECKPOINT ONLY | This document records findings, changes and limitations. | Deliver the required A–O report sections with the final change inventory, exact candidate, validation results, unresolved risks and separate GitHub/production readiness decisions after Phase 13. |

### Current blockers and decisions

| ID | Classification | Evidence and required resolution |
| --- | --- | --- |
| G1 | Local database gates passed | Clean PostgreSQL 18 installation through 0088, 81 SQL files (1,760 assertions), strict function lint (614 function/relation contexts, zero errors/unchecked contexts, 126 retained warnings), catalog checks and type stability passed. The guard transition passed 54 behavior assertions before/after, 133 table fingerprint checks, security/trigger metadata checks and rollback restoration. Affected refund, purchasing and direct/request transfer concurrency checks passed. 0087 was also applied to the owner-approved isolated Neon branch with 133 application table fingerprints, 11 binding metadata records and guard security preserved. The separate post-commit inspection passed; production release, recovery and cross-platform acceptance remain separate gates. |
| G2 | Browser inventory gate passed / wider acceptance open | Owner-approved test branch br-bitter-unit-b5bnei6m has migrations 0083-0088, the canonical Neon identity adapter, signup and local test origin. Production build and all twenty Chromium scenarios passed in one run without retries or skips; twenty same-run evidence records were materialized (run 51501368-8aaa-4d9a-8ec0-44ff721005e8). The twenty-case inventory run did not reproduce earlier intermittent identity failures. A later fresh-account loyalty setup did reproduce 42501 missing identity claims before any sale; A later diagnostic reproduced cold native identity-context loss in three of three sessions and missing profiles in three of twelve HTTP reads; see `NEON_IDENTITY_DIAGNOSTIC.md`. 0088 fixed the confirmed receipt attribution permission defect on the isolated branch. A focused cash refund/quote/exact replay browser test passed; receipt and payout checks preserved internal ledger privacy. The synthetic shift closed through the POS UI, and separate persisted-close/report verification passed (4,000 cash sales, 4,000 cash refunds, zero expected/count/difference). Points-only and mixed weighted loyalty refund UI scenarios subsequently passed, including exact replay and single point restoration. Full cross-platform financial and physical-device acceptance is separate. |
| G3 | Resolved locally / release binding remains open | First canonical catalog type refresh was reviewed and adopted; it adds three station tables, 62 RPCs and missing operator/refund evidence fields without removing schema entity names. SQL NULL parameter semantics and named/positional/defaulted argument safety are compiler-tested. Web, contracts, Backend and Mobile typechecks and identical regeneration passed. This does not deploy migrations 0084-0086 to production or certify a committed release candidate. |
| G4 | Collector repaired / historical comparison open | The collector now measures present tracked and nonignored untracked source, excluding deleted paths. Regression, reproducibility, targeted lint and scoped diff checks passed; independent review found no blocker. The focused gate remains 3 passed / 1 failed: current query callsites 439 exceed historical 401; source count is also 820 versus 666. Historical artifacts were preserved. These source counters do not establish runtime latency. |
| G5 | Deployment + workflow verification | No independent Backend deployment target or station backend URL was established in the inspected Web deployment settings. Bind the intended target and verify authenticated forwarding and financial workflows before release. |
| G6 | Owner-deferred security | Credential containment on the three retained no-compute branches is explicitly deferred. Keep them unchanged. Record a containment decision before any later reactivation or use. |
| G7 | Recovery + account verification | The encrypted two-account source backup was decrypted and checked locally, but restoration was not rehearsed. Current-release account access, source retirement acceptance and recovery evidence remain open. Keep backups and the source project preserved. |
| G8 | Product acceptance | The 20 inventory-oriented browser cases do not cover the full mandatory cross-platform chain. Web inventory creation and sale-time stock paths, cash refund/replay, and synthetic UI shift close/report now have evidence. Points-only and mixed weighted loyalty refund UI flows also passed. The focused local Mobile offline/close-safety set passed 36 checks; it does not establish integrated device acceptance. Mobile synchronization, custody-aware offline recovery, physical-device behavior and the complete cross-platform chain still require integrated proof. |
| G9 | Release evidence | Applicable physical Mobile/accessibility/hardware evidence, exact signed candidate/CI evidence and the final independent audit remain incomplete. Historical readiness JSON and manual PASS rows must not be treated as acceptance of this working tree. |
| G10 | Financial correctness / release proof | Migrations 0084-0086 passed isolated monetary proofs and five real overlapping refund cases, then were applied only to the owner-approved isolated browser branch with original financial fields preserved. Production remains unchanged. 0087 resolves the local trigger lint gate and was applied only to the approved isolated Neon branch with row/trigger/security preservation. The separate post-commit inspection passed. Live receipt/refund verification then found a distinct invoker/private-helper permission defect; 0088 was applied to that same isolated branch with all 133 application table fingerprints and existing security preserved; the cash refund UI and exact replay proof passed. The synthetic UI shift close and persisted report reconcile to zero cash difference. Loyalty-funded UI restoration and exact replay passed for points-only and mixed weighted sales. Mobile/offline workflow and release acceptance remain open; see `POS_WORKFLOW_AUDIT.md`. |

### Next actions in order

1. **Next substantive audit task:** Package 7 source/query growth and representative performance measurement. Package 3 scoped cleanup/ownership review is complete; integrated candidate/diff review remains Package 8 and final independent audit remains Package 9. The G4 collector crash is repaired. Identity investigation reproduced cold-session claims loss and intermittent HTTP profile loss; a supported provider initialization correction remains open. The focused Mobile offline replay/close-safety set passed 36 checks on 2026-12-04; integrated native/device replay and custody-aware close remain unverified. Loyalty-funded point restoration through the UI now has passing points-only and mixed weighted evidence. The cash refund/replay and synthetic UI shift-close/report proofs passed; G10 remains open for the remaining cross-platform scope. The twenty-case inventory browser gate passed; its same-run evidence is recorded in `POS_WORKFLOW_AUDIT.md`. Simultaneous refund requests passed on a
   clean local installation. Migrations 0084-0086 are applied on the approved test
   branch only; 0087 is now applied to that same named branch with preservation verified inside the transaction. Production is unchanged. The first
   source trace and mandatory-scenario map are now in `POS_WORKFLOW_AUDIT.md`.
   Its fractional-quantity validation defect is fixed in source. Complete the
   remaining mapped workflow review and trigger Phase 1B research when needed.
2. Finish the remaining Phase 3–6 ownership/reference cleanup and resolve G4's
   measurement failure. Establish actual behavior and scope before changing a
   baseline or deleting compatibility code. Avoid adding more generic test tooling
   unless a concrete acceptance gap requires it.
3. G1/G2 environments are prepared; finish their remaining acceptance scope alongside unblocked source review. Preserve the
   retained-branch instruction and existing merchant data. Environment blockers
   do not suspend other non-destructive audit work.
4. After affected implementation is ready, run one consolidated candidate-level
   check set. Rerun only affected checks after a defect or material change. A
   report must distinguish passed checks, blocked gates and unexecuted scenarios.
5. Complete Phase 12 candidate/diff review, then Phase 13 independent reaudit and
   Phase 14 final handover. Keep production changes and GitHub push subject to
   their existing authorization boundaries.

Source-control snapshot for this reconciliation: branch `TINDIO-PREPRODUCTION`,
HEAD `b35b1ae`, 841 pending paths and no staged files. Counts are a dated snapshot,
not a cleanliness or readiness score. No commit, push, deployment, database mutation
or broad test suite was performed for this reconciliation.

Supporting records: [source control review](SOURCE_CONTROL_REVIEW.md),
[credential containment](DATABASE_CREDENTIAL_CONTAINMENT.md),
[Mobile deferred evidence](../mobile-program/MOB_10_DEFERRED_EVIDENCE_REGISTER.md)
and the detailed continuation records below. Ignored `.audit/` artifacts are local
evidence and are not automatically available to someone cloning the repository.

## Executive assessment

These detailed checkpoints are ordered newest first. Older checkpoints preserve
what was known at that time. The current phase checklist above governs present
status when a later operation supersedes an earlier pending or blocked statement.

### Weighted returns and full-sale loyalty restoration: prepared

Candidates 0085/0086 extend 0084 through the shared contract, Web, Mobile, SQL
approval/writer/history and receipt/report readers. Fractional sale snapshots can
return their full remaining quantity without integer truncation. The owner's
selected loyalty policy requires a full original sale with no earlier refund:
restore exact original points and return only the original non-loyalty value.
Partial loyalty returns remain intentionally unsupported.

Restoration is an immutable points-ledger entry plus saved refund metadata, with
the existing earned-points reversal retained. Points-only returns need no payment
method/reference; ordinary zero-value returns use the same no-payment rule. Shift
payment reporting accounts for the restored loyalty value separately from the
single monetary payout. Original transaction history is not rewritten.

Nine pricing, four fractional and two loyalty scenarios passed in three rollback-
only isolated SQL probes, including public replay, partial-return rejection, stock,
changed program settings, inconsistent snapshots, both receipt read models and
closed-fixture report reconciliation. Four shared policy checks, 31 Backend checks,
five compatibility guards, Web/Mobile TypeScript, Backend build and targeted lint
passed. Scoped review findings were corrected. Full browser/device, concurrency
and system-wide acceptance remain open. See `POS_WORKFLOW_AUDIT.md` for policy,
evidence and migration rollback/release boundaries. Production and retained
branches were unchanged; 0084-0086 remain prepared and unapplied.

### Refund paid-value correction: prepared, not deployed

The existing isolated workflow branch reproduced a 112-minor-unit discounted sale
refunding 125. Advanced modifier checkout separately failed `sale_items_total_math`.
Candidate migration 0084 corrects the modifier unit-price snapshot and allocates
refunds from immutable line weights and the saved paid sale total, with cumulative
rounding, prior-refund accounting and a sale-level cap. Historical transactions
are preserved. Exact old replays remain valid; new loyalty-funded refunds are
explicitly blocked until points restoration exists.

Approval thresholds and the Web confirmation now use the same canonical quote.
The station preparation test requires approval for a taxed 140 refund above a
130 threshold. Public refund exact retries use their recorded payout while keeping
actor/payload binding and the existing authorization decisions. Web TypeScript
and targeted ESLint passed; browser interaction remains unexecuted. Apply the
schema before releasing the Web quote consumer. Older amount previews are not
certified by the SQL fix.

The candidate and eight monetary scenarios passed inside a rollback-only Neon
transaction, with replay/conflict, payment equality, stock restoration and loyalty
rejection assertions. Financial, inventory, refund, loyalty and schema/function
fingerprints matched afterward. Isolated sequence reservations may advance.
`POS_WORKFLOW_AUDIT.md` records scope, evidence and rollout/rollback boundaries.
Production and the retained branches were unchanged. G10 stays open for weighted
returns, loyalty restoration, concurrent-request proof and release approval.
Scoped independent review found no remaining blocker in this candidate after
approval, Web quote and public-replay corrections. This does not close Phase 13's
independent review of the final integrated system.

### Core POS workflow trace and quantity repair

`POS_WORKFLOW_AUDIT.md` maps all seventeen mandatory Phase 11 scenarios to their
owning entry points and distinguishes mapped/source-reviewed boundaries from live
acceptance. The trace reproduced a precision defect that rejected valid quantities
such as `1.001` in checkout, ticket save/split/move and Mobile entry. Those paths
now share `isPosQuantity` with station checkout. Existing bounds and Mobile
rounding/whole-only rules remain intact; rounded zero is rejected.

Six focused quantity/editor checks and 29 Backend checkout/refund/shift compatibility
checks passed. Backend build, Web/Mobile TypeScript and targeted ESLint passed.
No existing transaction data or SQL routine was changed.

The trace also found release-blocking refund gaps: base-price-only valuation can
diverge from an advanced sale's actual modifier/discount/tax/loyalty amounts, and
integer-only refund quantities cannot fully return fractional sales. Official
Loyverse weighted-sale/refund documentation was reviewed under conditional Phase 1B
and linked in the workflow report. These SQL/business gaps remain open as G10;
successful compatibility tests do not exercise or clear them. Production was not
modified. The next workflow task is isolated refund reproduction and correction.

### Browser integration continuation

The Phase 14 runner no longer starts or configures the retired provider stack.
Runner and Node fixtures now share an isolated Neon target preflight. It checks
branch ownership, rejects default/protected/root branches and the explicitly
retained/canonical/recovery branch IDs, matches Auth/Data API endpoints to the
chosen branch, and requires existing password signup plus OTP configuration.
The preflight uses management reads only; it does not provision branches, change
Auth settings or activate retained computes.

The runner overrides inherited production Auth/JWKS/Data API targets, clears
direct database/backend credentials, generates a per-run cookie secret and runs
the production Web build behind a test-only HTTPS listener on `127.0.0.1:3100`.
TLS key/certificate files must already be supplied. This avoids changing the
application's secure-cookie/origin policies and does not install a CA or disable
global TLS checks. Only the test browser context and its readiness probe accept
the local test certificate. Browser contexts now explicitly carry their base URL.

Fixture business creation now occurs through isolated Neon RPCs before browser
sign-in. The current sign-in completion route intentionally refuses users without
employee membership, so the retired sign-in-before-onboarding setup could not work.
The 20 business scenarios remain intact. Onboarding UI, newer account/station flags
and independent Backend delivery are not established by this suite. New users,
profiles, businesses and their synthetic records remain on the explicit test branch.
The password field is selected by its label, and failure teardown tolerates an
uncreated context.

Each browser evidence record now carries the run ID. Materialization requires
exactly 20 unique expected IDs from that same run, rejects stale/partial/duplicate
records before writing, and records the run ID in the handover. The runner resets
the current evidence file and only materializes it after Playwright exits cleanly.
The existing manual handover was not upgraded or rewritten during this continuation.

Seven focused target/evidence tests passed, including production-target override,
protected branch rejection and actual temporary-file checks proving rejected
evidence leaves the report unchanged. TypeScript and ESLint passed. Playwright
discovery with synthetic configuration collected exactly 20 tests without executing
fixtures or contacting Neon. A real runner attempt stopped at the missing
`TINDIO_E2E_NEON_PROJECT_ID` prerequisite. No live browser, signup, checkout or
merchant mutation result is claimed. Evidence is under ignored `.audit/browser-*`.
The final focused contract/target/evidence check set passed all 18 checks; syntax,
ESLint and whitespace checks passed. All nine required browser process variables
are currently unset, including the isolated target identifiers, API key and TLS
file paths. No secret values were printed during that prerequisite inventory.

The full certification runner now includes this prepared browser gate after its
local database checks. Local PostgreSQL remains the SQL certification fixture;
managed Auth/Data API browser checks require a separate explicitly isolated Neon
branch. The baseline CI job does not implicitly receive or exercise that hosted
target. Actual database certification, the initial type refresh/review, configured
TLS/Chromium/Neon CLI prerequisites and execution of the 20 browser scenarios remain
open. No production or retained branch changes were made.

The shared preflight follows the documented branch-level
[Neon Auth management API](https://neon.com/docs/auth/guides/manage-auth-api).

### All ten concurrency runners ported

The remaining five concurrency runners now use guarded local PostgreSQL:
inventory reconciliation, direct transfers, request transfers, replenishment
settings and composite production. Together with the prior batch, all ten business
runners are explicitly scheduled by `scripts/database/run-concurrency.mjs`. None
of those ten scripts retains the retired SDK, provider status commands, Docker
container discovery or stale Auth-administration bindings.

The remaining direct table operations were translated into bound SQL executed
through the same authenticated, transaction-local identity wrapper as RPC calls.
These operations create destination stores, look up the fixture employee, assign
store access, insert component recipes and attempt forbidden legacy threshold
writes. Single-row fixture queries validate cardinality before commit. Worker
queries reject additional statements and transaction-control commands.
Privileged replenishment setup remains a separate fixture-only path guarded by
the disposable database restriction. Its disable/update/enable trigger sequence
is transactional, so any failure restores both data and trigger state.

Asynchronous evidence reads were propagated through the transfer/reconciliation
helper call chains. A syntax-tree comparison confirmed preservation of the five
business statement sets after accounting for awaited reads, the explicit table
fixture translations and the evidence-context rename. Table-query equivalence
was reviewed separately; the comparison does not prove database execution.
Comparison evidence is under ignored `.audit/concurrency-final-*` artifacts.

The real-database regression now also exercises direct authenticated queries,
RLS denial of an inserted row owned by another actor, query recovery after denial,
and rollback of an intentionally failed privileged fixture update with its trigger
restored. These regression cases are implemented but have not run against a
database on this workstation.

Twenty-three focused checks passed, including parameter binding/query restrictions,
reconciliation arithmetic, runtime policy and complete concurrency-runner coverage.
ESLint and syntax checks passed, including validation that awaited evidence calls
are inside asynchronous functions. The full database batch still stops at the
missing `TINDIO_LOCAL_DATABASE_URL` prerequisite. No business concurrency, stock,
RLS or reconciliation runtime result is claimed. Production was untouched.

Concurrency source portability is complete for these ten runners. Live database
validation, the initial generated-type refresh/review and browser integration remain
open. Earlier sections describing five concurrency runners as unmigrated are
historical checkpoints superseded by this continuation.

### Local PostgreSQL concurrency continuation

Five of ten legacy concurrency runners have been migrated: inventory adjustments,
inventory counts, product units, purchase-order receipts and supplier returns.
Their runtime no longer imports the retired provider SDK or calls provider status,
Docker or container psql. A before/after syntax-tree comparison confirmed all
business scenario statements are preserved after accounting for awaited evidence
reads. Local migration copies and comparison results remain under ignored
`.audit/concurrency-migration-*` evidence.

The shared local harness validates every connection with the existing disposable
loopback guard. It creates a synthetic local identity with the fixture Auth trigger
and a matching Neon identity link. This is an injected database identity fixture,
not managed Auth coverage. Two independent workers execute each application RPC
in a separate transaction with the authenticated role and transaction-local claims.
Calls on each worker are serialized; the workers can run concurrently. RPC values
are bound parameters, JSON values are explicitly serialized, default arguments are
preserved and ambiguous named signatures fail. An independent evidence connection
uses read-only transactions. Worker transactions have statement/lock timeouts, and
connections close on success or failure.

The real-database harness regression holds an advisory lock and requires both
workers to be observed waiting on it before release. It then checks separate
backend PIDs, the authenticated role, one persisted effect, JSON payload fidelity,
RLS rejection of another actor and recovery after the failed transaction. Its own
temporary function/table are removed afterwards. Synthetic identities and business
fixture records are committed only in the disposable local database; the canonical
local installer provides the explicit reset path. These runners do not operate
inside one rollback-only transaction because separate sessions must see committed
fixture setup and competing business effects.

`pnpm test:db:concurrency` now runs this regression and the five business scenarios
in CI and database certification. The command is excluded from unattended static
execution. Three parameter-binding tests plus ten repository/J4 CI checks passed;
ESLint and syntax checks for ten touched runner/helper files passed. A fresh batch
attempt stopped at the unset `TINDIO_LOCAL_DATABASE_URL` prerequisite. No real
concurrency, RLS, stock or reconciliation pass is claimed without that database
execution. Production was untouched.

Five runners remain to migrate: inventory reconciliation, direct transfers,
request transfers, replenishment settings and composite production. They remain
explicit blockers along with browser integration and the pending live validation
of the local PostgreSQL certification fixture. The generated-type initial refresh
also still requires execution and review.

### PostgreSQL generated-type continuation

The blocked type-generator stub has been replaced with a provider-independent
catalog reader and TypeScript renderer. The generator uses the existing guarded
loopback/disposable PostgreSQL connection and a read-only repeatable-read
transaction. It selects schema metadata without reading application table contents
or calling application routines. It preserves the `Database`, `TableRow`, `Tables`,
`TablesInsert`, `TablesUpdate`, `Enums`, `CompositeTypes` and `Constants` exports.
Only schema-independent helper aliases are reused from the previous type file;
table, relationship and RPC definitions come from the catalog.

The renderer covers nullability, defaults, generated/identity columns, foreign-key
tuples, enum labels, domains, arrays, composite fields, RPC argument defaults,
overloads, TABLE outputs and scalar OUT/INOUT returns. Unsupported types or unnamed
RPC arguments stop generation before writing. PostgreSQL internal name and
argument-mode arrays are explicitly cast to text arrays because the installed
driver otherwise returns those catalog array types as strings.

Generation validates TypeScript syntax and replaces the destination atomically.
The refresh script now uses the canonical `src/lib/database/database.types.ts`
path and guarded local target. Generation/validation failures restore the previous
file. The stability command reuses the existing byte-restoration contract and
restores the previous file on success, drift or generation failure. Both database
certification and CI now invoke catalog integration and type-stability checks;
catalog integration is kept out of unattended static test execution.

Twenty-one focused checks passed, including compile-time assertions for row and
write types, RPC overloads and return shapes, deterministic regeneration, unknown
type rejection, refresh safety, CI policy and byte restoration. ESLint and Node
syntax checks passed. Live catalog integration and stability probes both stopped
at the missing `TINDIO_LOCAL_DATABASE_URL` prerequisite. A before/after SHA-256
comparison confirmed the application type file remained unchanged.

The new generator has not yet produced a reviewed canonical-schema refresh. Its
first output necessarily changes formatting and can reveal real schema drift.
CI must not accept that output automatically or represent the type gate as passing
before the initial refresh is reviewed. Actual catalog SQL execution and complete
application compatibility with regenerated canonical types remain unverified.
Evidence is retained locally under ignored `.audit/generated-types-*` files.
No production database operation was performed during this continuation.

### PostgreSQL function lint continuation

The function-body lint runner is now implemented using active `plpgsql_check`
inspection of application PL/pgSQL routines in `public` and `private`. Trigger
functions are checked for every distinct relation/transition-table context;
unattached trigger functions are reported as unchecked and block the gate.
Extension-owned routines are excluded. Diagnostics are retained, warnings remain
visible, and errors block certification. Dynamic SQL and runtime behavior still
require separate tests. The runner uses the existing loopback/disposable-database
guard, checks extension availability, and rolls back extension installation.

An actual PostgreSQL regression fixture covers a valid function, an invalid body,
one trigger bound to compatible and incompatible tables, and an unattached trigger.
It rolls back all fixture changes. Both the baseline CI workflow and the database
certification command now invoke this fixture and the lint runner. The new package
test is classified as database integration so static certification does not run it
without the local fixture.

Implementation is not live validation. This workstation has no available Docker or
PostgreSQL CLI, and `TINDIO_LOCAL_DATABASE_URL` is unset. The regression command
therefore fails at the disposable-target prerequisite before any database connection.
No lint result against the canonical schema is claimed. CI/database execution of
this gate remains pending, alongside generated types, concurrency and browser
certification. No production connection or modification was made by this work.
Node syntax checks passed for all three new modules and the certification runner.
ESLint passed for the new modules. All ten focused repository/J4 CI contract tests
passed after requiring the function-lint steps and extension package in CI.

### Source control checkpoint

The 2026-12-03 source control review found 874 pending paths and no staged files.
The audit-start snapshot already had 397 pending paths. Existing station/mobile
work and subsequent Neon retirement changes therefore require integrated review.
Seventy local SQL/proof scratch files under `work/` are now ignored and preserved
on disk. All 79 moved SQL tests match HEAD after line-ending normalization; the
historical archive remains clean. `SOURCE_CONTROL_REVIEW.md` records the review
groups, limited secret-scan scope and remaining master-directive gates. No commit
or push was performed during this checkpoint. Five canonical-install checks and
ten repository/J4 CI checks passed. Two obsolete workflow assertions were
reconciled with the PostgreSQL baseline scope and explicit full-certification
blocker. Full application certification remains incomplete.

### Neon-only Web deployment

The owner instructed proceeding with application deployment after approving the
database migration. The Web release was built with Vercel production settings and
staged using `--skip-domain`. The cloud build completed successfully. Upload dry-run
review excluded local environment files, private key patterns, audit/work artifacts,
agent configuration, recovery evidence and generated Mobile bundles through the
updated `.vercelignore`.

The staged URL was protected by Vercel authentication. Direct requests therefore
returned protection redirects. The authenticated Vercel CLI verified application
responses without changing protection settings: login and recovery HTTP 200,
unauthenticated Back Office HTTP 307 to login, token endpoint HTTP 401, and malformed
customer-display capability HTTP 404 with no-store caching.

Deployment `dpl_A633mfeFb1fJfXXkVjNcycYJxrtG`,
`https://tindiopos-7km582o79-razzeysphinx.vercel.app`, was then promoted successfully.
Inspection confirms `https://tindiopos.vercel.app` serves that READY production
deployment. All five route checks passed again on the public domain. The previous
deployment `dpl_EBs1oeava5aqnPB6uMYrARrHgCyC` remains a rollback reference. Older Web
source may be incompatible with the new schema behavior; review before rollback.

This verifies build/deployment and public routing. Signed-in dashboard, merchant
checkout and end-to-end transaction reconciliation on this release remain unverified.
No synthetic production sale was performed. No independent Backend deployment target
or `TINDIO_STATION_BACKEND_URL` was present in the inspected Vercel production
variable inventory. Backend source builds and isolated API tests remain local evidence.
The existing two obsolete public provider variables remain in Vercel configuration,
but the new Web source does not read or require them. Cloud configuration cleanup is
separate from workspace runtime removal.

Evidence is retained under ignored `.audit/neon-retirement-*` release artifacts.
Earlier references below to Web deployment being pending are historical records.

### Approved production migration result

On 2026-12-03 the owner approved migration application conditional on the batch being
nonredundant. Fresh catalog comparison confirmed missing functions throughout the
pending set. Body comparisons confirmed required changes in the existing manager-PIN
and checkout routines; production identity provisioning still wrote the retired
provider link. Some intermediate function definitions repeat across ordered migrations,
but the complete batch supplies missing objects and required final behavior.

All 24 migrations 0060–0083 were applied to canonical production
`br-snowy-heart-b5nf6q3n` in one committed transaction. Reviewed checksums matched.
Counts and content fingerprints for sales, payments, inventory movements, profiles
and identity links matched before commit. The completed result is retained in ignored
`.audit/retirement-promotion-result.json`, with prior routine definitions separately
captured in `.audit/retirement-pre-promotion-functions.json`.

A fresh independent database connection confirmed 1,115 sales, 1,115 payments,
1,120 inventory movements, two profiles and four identity links. Invalid indexes,
unvalidated constraints and public tables without RLS all remain zero. The new
station workspace and Neon identity-provisioning repair are installed.
The pre-migration recovery branch remains ready without compute.

Earlier sections describing production application as pending are historical
preparation records superseded by this result. Application deployment and full live
browser checkout remain pending. No test sale was executed against production.

### Production migration preparation

Recovery branch `pre-neon-retirement-20261203` (`br-bold-block-b5m7yff2`) is ready
under project `divine-sound-41148108`, copied from canonical
`br-snowy-heart-b5nf6q3n` at parent LSN `0/73A66D0`. It has zero compute endpoints.
Its creation and ready state are verified. Restoring from it has not been rehearsed.
The three previously deferred retained branches remain unchanged.

The migration package contains 24 ordered files, 0060–0083. Review separated
installation statements from DELETE/UPDATE statements inside runtime routine bodies.
The outer changes add credential/policy columns, constraints, indexes, tables and
routine definitions. The dynamic blocks in 0077 and 0078 tighten routine privileges.
This review does not replace complete runtime coverage of the changed routines.

`scripts/database/promote-neon-retirement.mjs` defaults to a read-only preflight.
It checks the canonical direct endpoint, database and role, records normalized
migration checksums, rejects a known partially applied workspace migration, and
records counts plus fingerprints for sales, payments, inventory movements, profiles
and identity links. The completed preflight passed with 1,115 sales, 1,115 payments,
1,120 inventory movements, two profiles and four identity links.

Application mode requires explicit canonical branch, recovery branch and migration
range authorization variables, plus `--apply`. It verifies reviewed migration
checksums, captures previous routine definitions in ignored local evidence, and
applies the batch in one PostgreSQL transaction with a five-second lock timeout.
Counts, fingerprints, index validity and constraint validation must pass before
commit. Failure before commit rolls the transaction back. Migration 0060 has no
outer transaction wrapper; the runner explicitly accommodates it.

Production application remains pending owner approval. This runner has passed
syntax, ESLint and live read-only preflight. Its production application path has
not been executed. A post-commit operational rollback would first stop affected
writes and return to the previous application deployment. Restoring the recovery
branch requires deliberate reconciliation of any records written after its snapshot.
Do not reset production to the snapshot or discard later merchant transactions.
Routine-definition and ACL restoration must be reviewed before execution; this
checkpoint does not claim a tested automated post-commit rollback.

Approval scope is applying migrations 0060–0083 to canonical production, followed
by read-only preservation checks. Application deployment, external Supabase project
deletion and changes to the three deferred branches are separate actions.

### Live isolated account and checkout verification

The current Neon-only client passed real managed password sign-in (HTTP 200),
Backend EdDSA JWT verification, Data API profile resolution and sign-out on
`br-holy-hill-b5u3geqe`. Public signup remained disabled. Auth fixtures were inserted
directly on that isolated branch using generated credentials that were never printed.
This establishes sign-in behavior, not public signup or email-delivery verification.

The first live profile probe exposed a real database defect. The existing
`ensure_current_identity_profile` function still wrote a `supabase` identity link,
while Neon identity lookup selected a `neon` link. Migration
`0083_neon_identity_profile_provisioning.sql` corrects that function. It preserves
existing Neon mappings, creates canonical UUID profiles independently of Auth subject
format, binds the profile email to verified request claims and serializes provisioning
per identity. The migration was applied only on the isolated replay branch.

The final real-session check verified that repeated provisioning returns the same
profile, mismatched email is denied, and a user without membership receives
`NO_ACTIVE_EMPLOYEE`. A native SQL fixture approach failed because of Auth-schema
permissions and was removed. Those assertions were instead exercised through the
real signed session. Four synthetic Auth accounts and their profile fixtures remain
on the isolated branch across the attempts; two earlier fixtures retain the old
incorrect provider link as reproduction evidence. No merchant records were changed.
The successful probes signed out. Failed attempts may retain temporary Auth sessions
until their configured expiry.

The two existing station workspace/support probes also passed again on the separate
workflow branch, each rolled back with sales/payment/inventory fingerprints unchanged.
They exercise database business operations; a full HTTP/browser checkout using the
new clients remains unverified. Evidence is in ignored
`.audit/neon-retirement-live-access.json` and `.audit/isolated-workflow-verification.json`.

Production has not received migration 0083 or the pending 0060–0082 set. Production
promotion requires a fresh recovery point, migration review and explicit approval.

### Supabase runtime retirement checkpoint

The active Web, Backend and Mobile applications now use Neon Auth and the official
Neon PostgREST client. Direct Supabase SDK dependencies, Web cookie/client adapters,
Mobile adapter and active provider URL/key requirements were removed. Web data modules
moved from `src/lib/supabase/` to `src/lib/database/`; public application configuration
now lives in `src/lib/public-env.ts`. The top-level `supabase/` directory was deleted
after its 79 SQL tests were moved byte-preserving to `database/tests/`.

Customer displays now poll a token-scoped, no-cache canonical state endpoint once
per second after each completed request, with timeouts and unmount cancellation.
The existing POS database update remains the publishing path. This replaces the
former Supabase broadcast transport and adds bounded polling traffic per open display.

Backend build and 29 focused checks, Mobile typechecking and nine focused checks,
Web typechecking and the Web production build passed. Eight focused Web provider,
anonymous-query and polling checks passed. SQL archive integrity checks passed.
The full suite was intentionally not rerun for this retirement batch.

Ignored local environments were switched to Neon. A missing local cookie-signing
secret was generated into `.env.local`. Mobile retains its opaque legacy session key
for custody-aware upgrade inspection, without loading a legacy provider.
The source account backup and immutable historical migration archive remain preserved.
Upstream Neon packages still depend on Supabase-named open-source query/auth packages.
Those transitive packages do not configure or connect this application to a Supabase
service. Legacy terminology and historical audit documents remain in the repository.

Production deployment and live Neon account/checkout verification remain pending.
The external Supabase project was not deleted. Its encrypted two-account backup is
retained under ignored `.audit/`, with matching metadata and checksum evidence.
Production migrations 0060–0082 remain a separate open release requirement.

Local SQL tooling now requires disposable loopback PostgreSQL with pgTAP. Runtime SQL
verification is blocked on unavailable local PostgreSQL. Full certification explicitly
reports unfinished generated-type, function-lint, concurrency and browser portability
gates. Some historical certification scripts still assert retired architecture and
must be reconciled before the full static catalogue can be claimed passing.
Neon E2E fixture code now provisions real isolated accounts and canonical profile IDs,
but its browser scenarios require an explicitly configured non-production branch.

A fresh independent review was requested for this retirement batch but could not run
because the reviewer hit its usage limit. Earlier independent reviews apply to the
preceding authentication repairs, not to this entire retirement batch.

### Credential containment checkpoint

Six branches with compute endpoints have been rotated, including production.
Fresh read-only verification confirmed six distinct passwords, both local database
URLs matching the canonical credential, and a successful canonical connection with
1,115 sales. No credential values were printed or written into audit evidence.
The three retained branches without computes remain deferred by the owner's explicit
instruction on 2026-12-03. Their old credentials remain a containment risk.
The exact targets and remaining verification limits are recorded in the
[credential containment plan](DATABASE_CREDENTIAL_CONTAINMENT.md).
The previously inspected Vercel production variable inventory contained no direct
database URL. External consumers remain unverified.

### Authentication boundary continuation

The Web server database factory previously fell through to the Supabase cookie
client when Neon was selected but its session token was absent. It now rejects that
request before creating a legacy client. Valid Neon tokens still reach the token
database factory with their request options, and explicit Supabase configuration
retains its cookie client during the remaining migration. The new behavioral
regression reproduced both the fallback and premature legacy environment access
before the repair. Caller tracing identified public customer-display and receipt
pages that require anonymous access. Independent review found two additional public
callers, Smart Menu and loyalty QR verification. All four now explicitly use the existing
token database client with a null account token. An SDK-level transport check confirms
that its RPC reaches Neon without cookies, an API key or an Authorization header.
Protected callers continue to require their Neon session. Rendered menu and loyalty
route regressions failed before their caller fixes and passed afterward. The focused
anonymous/provider/rendered-route run passed seven checks. Focused ESLint passed, and Web
typechecking passed. The test is included in the automatic certification catalogue.
Production deployment and a signed-in runtime retest remain pending.
The token database factory still uses the Supabase SDK
and environment adapter, so this repair does not complete provider retirement.

### Fresh database verification

Read-only production checks confirmed 1,115 sales, zero invalid indexes, zero
unvalidated constraints and zero public tables without RLS. Comparing the existing
migration-object inventory with the live catalog found 85 expected function names
absent from production. All 182 expected function names exist on the isolated
migration replay branch. Name presence alone does not prove signature or definition
equivalence, privileges or full migration completeness.

Both existing UPX station workspace and station support SQL probes passed on the
separate isolated workflow branch. Each transaction was rolled back, and before/after
fingerprints for sales, payments and inventory movements matched. The first attempt
targeted the migration replay branch and failed with `Missing isolated cash method`.
Read-only checks confirmed that branch lacked the hard-coded fixture organization,
store and employees. The workflow branch contained them. No production writes were
performed. Evidence is retained in `.audit/isolated-workflow-verification.json`.
Canonical baseline/archive checks also passed all five tests.

### Fractional customer-display quantities

The public receipt page and shared display-update contract rejected fractional
quantities despite the existing configured/weighted checkout support. A rendered
receipt regression reproduced the failure at quantity 1.5. A Backend request
regression reproduced HTTP 400 for positive fractional quantities. Both validators
now accept positive quantities. The shared contract retains its 10,000 upper bound,
and zero and negative quantities remain rejected. The existing compatibility test
now checks a negative quantity in place of its former fractional rejection, with
positive fractional coverage in the owning Backend handler test. No financial
calculation or database schema was changed. Loyverse research was unnecessary for
this internal inconsistency with the supported checkout model.
Both Backend customer-display suites passed all 18 checks after the shared-contract
change. Web, contracts, Backend and Mobile workspace typechecks passed. The final
menu and loyalty import changes are covered by rendered-route tests and final build
verification. A full Backend run earlier in this continuation passed 963 tests and
the affected customer-display suites were rerun after the fractional change.

### Refreshed dependency and application checks

The owner authorized sending dependency names and versions to the npm advisory
registry after automatic approval review initially blocked that metadata transfer.
The fresh `pnpm audit --prod --json` result reports zero critical, one high,
12 moderate and four low advisories. Existing workspace overrides already resolve
the earlier critical packages. This continuation did not introduce those overrides.
The remaining high advisory targets Zod 3.25.76 through Neon Auth UI, Triplit,
Expo SQLite and the Expo CLI. Its consuming packages require compatibility review
before a major-version override. The existing Zod 4 override does not cover it.
[Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)

Fresh `pnpm backend:test` passed its build and 963 tests. The complete Mobile runtime
test command passed 343 tests. These automated results leave physical-device,
hardware and production account-lifecycle verification open. The dependency audit
exits nonzero while advisories remain. Earlier larger advisory counts below are
historical evidence.

### Backend mutation authentication consolidation

Twenty-one POS mutation runtimes still constructed Supabase-only token verifiers
even when Neon authentication was configured. Several HTTP adapters also projected
only the former three provider variables, discarding Neon issuer, JWKS and cutover
configuration. A customer-display runtime regression reproduced acceptance through
the legacy verifier under Neon configuration.

The runtimes now use `createBackendClaimsVerifier` in the existing Backend Auth
provider module. The POS read runtime shares that same result adapter. Eighteen HTTP
adapters now retain server provider configuration; three already passed the complete
server environment. Database RPC names, parameters and device headers are preserved.
The shared verifier continues to validate JWT signatures, issuer, algorithm and role
through the existing Neon implementation. Explicit Supabase mode retains its current
verifier during the unfinished account migration.

Twenty-one runtime behavior checks cover provider selection, and the shared adapter
test covers verified Neon identity and invalid-role rejection. The consolidated
Backend build and all 987 tests pass. All 252 affected architecture checks pass after
their former direct-Supabase and inline-verifier assertions were updated to reference
the shared owner. Backend lint has zero errors and three existing warnings.
This is local evidence. Live Neon mutation lifecycles remain unverified.

Independent review found no regression in that batch and identified an existing
Neon key-server outage classification defect. HTTP failure, invalid JSON and malformed
JWKS responses had been classified as invalid account tokens. Signed-token regressions
reproduced the error. Those key-provider errors now remain provider-unavailable, while
invalid claims and legacy tokens remain rejected. All 21 mutation runtime tests also
verify real EdDSA JWT signatures against a mocked key endpoint, in addition to legacy
rejection under Neon and preserved explicit Supabase behavior. The focused Auth run
passes 26 tests. Independent review reran those 26 checks and found no actionable
issue. The final consolidated Backend build and all 988 tests pass.

The owner confirmed a signed-in Supabase administrator browser is available, but both
browser and desktop Computer Use paths failed with `native pipe is unavailable`.
Reconnection or a secure source export is needed for source backup and identity
verification. No source Supabase changes were attempted.

### Latest implementation and consolidated evidence

The broader audit continued under the original phases. Offline replay previously
accepted configured checkout versions 2–4 although its SQL mapping forwards only
product, variant and quantity. Its shared request contract now rejects those carts
before any database call, preserving ordinary fixed-price offline cash replay.
The regression failed before the change and the five replay boundary tests pass.
No persisted transaction records or schemas were rewritten.

Static certification previously ran the complete Backend suite through 49 identical
prerequisites. It now runs that shared prerequisite once and retains every dependent
check, ordering and fail-closed behavior. Standalone package commands are unchanged.
The catalogue now also includes all 41 Mobile runtime test files, which were absent
from the main certification command. Historical schema checks now require the
version-17 foundation and continuous ordered migrations through the declared current
version, rather than incorrectly prohibiting forward migrations to version 21.

The first consolidated run passed 265/283 automated package commands, including
963 Backend tests and 340 Mobile runtime tests. It exposed 18 failing commands.
Sixteen were traced to stale schema versions, old source ownership or retired inline
checks. Their contracts were preserved against the current owning modules and
functions, with additional real discount/tax and receipt-history behavior checks.
A combined affected run passes 111/111 tests. Independent review ran 79 targeted
checks successfully and found no actionable defect in this batch. SQL text checks
and migration numbering checks are not substitutes for database runtime execution.

The remaining two failed catalogue commands share the J1 performance gate. Current
tracked source has 433 query callsites versus 401 at the historical baseline, 175
client factory callsites versus 174, and 742 runtime source files versus 666. The
thresholds remain intact. These counts are not latency or capacity measurements,
and the baseline mismatch must not be presented as either a proven runtime slowdown
or a passing performance certification. The complete catalogue has not been claimed
green after the targeted repairs.

Fresh Web, Backend and Mobile typechecks pass. Web production build and Android
export pass. Root lint passes with zero errors and 24 warnings. Lint and Web
typechecking explicitly exclude generated `.audit` and `.tmp` snapshots. Git
whitespace verification passes with CRLF-aware checks. No deployment of these broad
audit changes or production database mutation was performed.

Read-only canonical reconciliation covers 1,115 completed sales. It found zero
sale/payment mismatches after accounting for loyalty, orphan/cross-tenant payments,
refund quantity overruns, orphan/cross-tenant refund lines, invalid cash change or
stock-delta arithmetic. Invalid indexes, unvalidated constraints and public tables
without RLS remain zero. Seven legacy single-column foreign-key relationships rely
on RPC ownership checks; their child tables grant authenticated users no direct
INSERT/UPDATE, and the related scope-consistency queries found zero mismatches.
Additional composite keys were not added without assessing relationship inference
and index implications. This reconciliation does not certify every business flow.

All 27 source URL-pattern matches were classified as test fixtures or the placeholder
example environment URL, including the explicit `ep-test` and `ep-fixture` hosts.
The limited Git-history signature scan returned no matches. This is a bounded scan,
not a comprehensive secret-detection guarantee. The separate session-output credential
incident remains unresolved and is not cleared by those results.

Evidence is retained in ignored `.audit/master-*`, `.audit/certification-consolidation-*`
and `.audit/mobile-schema-evolution-tests.log` artifacts.

### Authenticated dashboard integration evidence

The isolated replay branch now has a reproduction through genuine managed Neon Auth
JWTs and the actual Data API. In an initial 16-request capture, eight operations
requests failed with SQLSTATE 42501. Boolean diagnostics evaluated inside the
rejecting SQL execution showed no request claims, subject, profile or permission,
while the request role was authenticated. Other requests with the same original JWT
succeeded. No claims or tokens were logged.

A completed run used the actual `loadBusinessContext`, token database client,
report/dashboard readers and their bounded retry. Sixteen concurrent reader batches
completed all 64 operations. Sixteen positive snapshot requests initially lost
identity and recovered on their single retry. Two cross-business attempts remained
denied; each was still rejected after the bounded retry. This establishes the
mitigation in the isolated environment, not a permanent provider correction, an
outer Next.js cookie-flow proof or large-scale capacity certification.

Fixture setup used native SQL on the isolated branch; this is not a claim of tested
public account onboarding. Four new synthetic Auth accounts and their own fixture
businesses remain across the two probe attempts. Both attempts restored original
SQL definitions and Auth settings; restoration checks passed, public signup and
localhost access remain disabled, and sales stayed at 1,115. Production was not
modified. Sanitized evidence is in `.audit/dashboard-authenticated-runtime-summary.json`
and `.audit/dashboard-runtime-initial-capture.json`.

The focused retry release is READY at
`https://tindiopos-x46ipi6fq-razzeysphinx.vercel.app`
(`dpl_EBs1oeava5aqnPB6uMYrARrHgCyC`), built with production settings and
`--skip-domain`. Its eight focused tests and cloud production build pass. Staged
checks return HTTP 200 for login and HTTP 307 for an unauthenticated dashboard.
Relative to the currently live source package, only the dashboard/report snapshot
readers, the new retry helper and its regression test changed. Broad audit changes
were not bundled. Independent review supports releasing this mitigation with the
documented limits. The owner explicitly approved promotion and it succeeded.
Inspection of `tindiopos.vercel.app` confirms this READY deployment is live. Public
checks return HTTP 200 for login and HTTP 307 to `/login` for an unauthenticated
dashboard request. The affected owner subsequently confirmed `Dashboard loads
successfully` after refreshing the live application. The reported dashboard failure
is therefore resolved for that tested production session. The retry remains a bounded
mitigation and does not establish provider-wide reliability or user capacity. No
database mutation or Git push accompanied the promotion.

### Current status against the original master directive

The authoritative checklist is now [Master directive progress](#master-directive-progress)
at the top of this document. The earlier table was superseded because later
implementation, migration and deployment evidence changed its conclusions.

## Historical continuation notes

The following dated continuation notes preserve earlier investigation states.
The executive assessment above records the current credential and dashboard status.

### Dashboard follow-up and credential incident

Historical checkpoint: the successful latest release and owner verification above
supersede the dashboard status in this and subsequent dated investigation sections.

The owner confirmed the promoted release still displays the error. A fresh request
on the new deployment failed with `Unable to load dashboard operations: Dashboard
access is required.` The earlier report-reader patch did not resolve the dashboard.
An isolated six-connection, read-only native probe used synthetic non-member claims
and rolled back every transaction. All three cold nested-helper calls lost claims;
all three directly initialized controls preserved them. Unknown identities remained
denied in every case. This does not establish the exact state of the failing HTTP
execution or prove an HTTP retry will reach an initialized backend.

A local bounded read retry has 25 passing focused checks and independent review,
but it remains an undeployed mitigation, not a provider correction or a proven
dashboard fix. Its source is `src/features/reports/read-rpc.ts`.

During the native probe, a parser error printed a database connection credential
into session output and an ignored local error log. The log was scrubbed/replaced;
session output cannot be erased. An in-memory comparison confirmed password reuse
between the isolated role and canonical production role. No credential value is
recorded here. Password rotation and dependent-configuration updates were proposed,
but the owner has not approved them. No passwords have been rotated. The exposure
remains an explicit security blocker and must not be presented as contained.

Current-source credential-pattern scanning reports 27 matches limited to connection
URL patterns in tests and an example environment file; classification remains under
review. A limited Git-history scan for Neon password, private-key and selected provider
token signatures returned no matching paths. Pattern absence is not proof of no
secrets and does not negate the separate session-output exposure. Evidence is stored
only in ignored `.audit/` files, without printing matched values.

### Focused dashboard release live, signed-in retest pending

Following the owner's request to proceed with a focused release, an isolated source
package was built from the current production deployment's recorded revision
`6dd9da4f147c95e293e48bdcfdb34feb3a70b7e0`. It contains only the three dashboard/report
reader changes, their regression test and test command, and the Next.js / Next ESLint
security update from 16.3.1 to 16.4.5 with its resolved lockfile. The source manifest
confirms all other baseline files are unchanged. The upload manifest contains only
example environment files and excludes local environment files and audit backups.

Vercel deployment `dpl_DCZ59zBJ14NpeofgK3XHoUFD7tks` at
`https://tindiopos-57vwzkd4b-razzeysphinx.vercel.app` is READY in the production
environment, created with `--skip-domain`. The isolated source passes the 21 focused
checks. Vercel's cloud production build, including TypeScript, passed. Authenticated
Vercel transport checks return HTTP 200 for the login form and HTTP 307 for an
unauthenticated Back Office request. These checks do not validate the owner's session.

Automatic approval review initially rejected `vercel promote` pending explicit
production approval. The owner then explicitly approved promotion, and it succeeded.
A fresh inspection of `tindiopos.vercel.app` confirms it serves READY deployment
`dpl_DCZ59zBJ14NpeofgK3XHoUFD7tks`. Live checks return HTTP 200 for login and password
recovery and HTTP 307 to `/login` for an unauthenticated Back Office request. The
owner's authenticated dashboard retest is still required before claiming resolution.
No Git push, database change or production environment-setting update was performed.
Evidence is stored in ignored
`.audit/dashboard-release-*` and `.audit/dashboard-staged-*` artifacts. Previous
deployment `dpl_GHFxtj1xnqBhkJxX78m6cWEbg826` remains available for recovery.

### Dashboard error investigation and focused patch

The owner confirmed password reset and sign-in, then supplied a screenshot of the
Back Office shell with an error boundary. Application business access is therefore
not yet verified. Vercel runtime logs identify the failing dashboard request as
`Unable to load reporting data: Reporting access is required.` A read-only canonical
query confirms the affected account has `dashboard.view`, `reports.view` and
`stores.manage` grants. No grants or production records were changed.

The three dashboard/report data modules independently created cookie clients after
DAL authentication. Fresh token retrieval can return null and fall back to a legacy
cookie client, even though the DAL already holds a verified Neon JWT. The readers now
use the existing `createBusinessContextClient(context)` helper to preserve that JWT.
The same change covers reports and report exports through their shared readers.
SQL authorization and assigned-store restrictions remain in place.

A behavioral regression simulates a fresh client without reporting access and
exercises the actual readers and context-client helper. Three tests failed before
the patch and all four passed afterward. The focused combined suite passes 21/21,
Web typechecking, targeted lint and production build pass. An independent reviewer
found no actionable issue. The simulation does not prove the live request encountered
the fallback, so resolution still requires deployment and an affected-session retest.
Evidence is in ignored `.audit/dashboard-context-*.log` files.

Production deployment `dpl_GHFxtj1xnqBhkJxX78m6cWEbg826` was created through the CLI
and records source revision `6dd9da4f147c95e293e48bdcfdb34feb3a70b7e0`. Inspection of
that revision confirms the fresh-client reporting path. No deployment, push or
production environment update was performed during this investigation. The large
pending workspace diff must not be bundled into a dashboard release without review.

### Existing-account reset confirmation

The owner authorized one password-reset email for the existing account, the provider
accepted the request, and the owner subsequently reported completion. A read-only
canonical Auth query confirmed the credential record was updated at
2026-12-02T13:39:14.909Z and retains a password. The password itself was not retrieved.
Email verification remains false under the current verification-disabled policy.
The owner subsequently confirmed sign-in; the dashboard failure described above means
business access verification remains incomplete.

The linked Vercel project inventory contains production Auth provider and cutover
settings. A read-only `vercel env run` check confirms the published client provider
is `neon`, the client cutover setting is `enabled`, and the business database provider
is `neon`. Vercel refuses to pull five production Secret values, including server
provider settings. Their empty local CLI output is not evidence of empty deployed
values. No Vercel configuration or deployment was changed. The local `.env.local`
still leaves Auth provider/cutover unset and therefore selects Supabase by default.

### Recovery response and deployment configuration fixes

The password-recovery action previously ignored an error returned by Neon's SDK and
claimed a reset link was sent. A behavioral regression reproduced that false success.
The action now returns a generic retry message for provider rejection or thrown
transport/configuration failures, retaining account-existence privacy. Its successful
acknowledgement remains conditional on the provider accepting the request.

`neon.ts` previously required Supabase configuration even for an explicitly activated
Neon Auth deployment. Its Data API authority now selects Neon only when both
`TINDIO_AUTH_PROVIDER=neon` and `TINDIO_AUTH_CUTOVER_MODE=enabled` are set. Default and
unactivated configurations retain external Supabase JWKS. Behavioral import tests
verify all three states. The historical E1 assertion that prohibited any Neon branch
was updated to check explicit activation gates, with its external-auth checks retained.
No infrastructure apply or environment cutover was executed.

New checks are registered as `test:password-recovery-action` and `test:neon-config-auth`.
The focused authentication/configuration suites pass 26/26 checks, Web typechecking
and targeted lint pass, and the production build succeeds. An independent reviewer
also ran the four new behavioral tests successfully and found no concrete regression.

A scan of 128 production server NFT traces found zero paths containing Zod 3. This
narrows the observed deployment exposure of the remaining transitive advisory, but
does not clear the advisory or establish every possible runtime dependency path.
Read-only requests confirmed the deployed `/login`, `/forgot-password` and
`/reset-password` pages respond successfully. No password-reset request was sent
during those checks. A later explicit authorization covered one real-account reset
email, whose completion is recorded above. No additional email is authorized.

### Live authentication and dependency verification update

On the isolated replay branch, the existing E4 browser harness passed synthetic
signup/session establishment, HTTP-only cookies, navigation persistence, bad-password
rejection, valid-password acceptance, logout and revoked-cookie replay rejection.
The E6 browser harness passed email verification, forced session-cache refresh,
password reset, old-password rejection, new-password acceptance and logout. The
Mobile adapter harness passed live password sign-in, JWT issuance, persisted-cookie
session restoration, coalesced refresh and sign-out while preserving the test storage
and custody fixtures. Its storage/custody assertions use in-memory fixtures; this is
separate from physical-device SQLite and secure-storage certification.

Two defects were fixed after observed failures. Signup proof status now uses the
issued token to identify session establishment. An unverified flag can coexist with
a valid session when provider verification is disabled. The E4 browser harness now
uses exact password labels so recovery fields cannot intercept the sign-in input.
Independent focused review found no confirmed defect in these changes.

The isolated branch's public signup and localhost permissions were restored to their
original disabled values. Canonical Auth remains signup-disabled and localhost-disabled.
Synthetic proof accounts from Web harnesses remain only on the isolated branch;
the Mobile harness removed its generated account. No existing user's password was
changed by these proofs.

One email-verification test request was explicitly authorized for an existing account.
The provider returned HTTP 200 and the user confirmed Inbox receipt. This proves
delivery for that request. Existing-user password access is still awaiting a direct
check or separately authorized recovery. No authentication cutover was performed.

Additional version-scoped transitive security patches retain the affected packages'
major versions, including Zod 4 consumers. The shadcn generator and QRCode TypeScript
declarations moved to development dependencies after checking runtime references.
The latest completed production audit reports zero critical, one high, 12 moderate
and four low advisories. The remaining high advisory affects Zod 3 in the transitive
Neon Auth UI/Triplit/Expo CLI graph. Forcing Zod 4 into Zod 3 consumers would require
separate compatibility evidence. Auth UI/API-key Better Call and development-tool
Zod peer warnings remain reported by pnpm.

After these changes, production build and all workspace typechecks passed, Backend
tests passed 962/962, Mobile plus selected Auth checks passed 346/346, and lint
completed with zero errors and 24 warnings. Detailed current logs are stored in
ignored `.audit/auth-security-*`, `.audit/auth-live-web-proof-verified.log`,
`.audit/auth-live-lifecycle-proof.log` and `.audit/auth-live-mobile-proof-verified.log`.
The Mobile proof was additionally executed with stdout/stderr captured separately,
confirming process exit code zero and JSON status PASS. Its Node module-type warning
is recorded separately in `.audit/auth-live-mobile-proof-stderr.log`.

### Isolated rehearsal and security update

The 2026-12-02 continuation created recovery branch `audit-recovery-20261202`
(`br-patient-sea-b5kr2cvr`) from the canonical branch, plus independent replay branch
`audit-migration-replay-20261202` (`br-holy-hill-b5u3geqe`). Migrations 0060–0082
all applied on the replay branch. Full-row fingerprints match the canonical branch
for 1,115 sales, 1,115 payments, 1,120 inventory movements, two profiles and four
identity links. Aggregate sale and payment totals both remain 111,500 minor units.
These checks cover those five relations and do not constitute a full-database restore drill.

Replay catalog checks found zero invalid indexes, unvalidated constraints, public
tables without RLS or security-definer functions without configured search paths.
The current canonical branch itself has not received these migrations.

The two existing station SQL probes require dedicated fixtures missing from the
canonical data copy. Their first executions stopped at the missing cash fixture.
A separate branch copied from the existing proof fixture branch,
`audit-workflow-probes-20261202` (`br-bitter-unit-b5bnei6m`), received migrations
0079–0082. Both workspace and support probes then passed inside rollback-protected
subtransactions. The discovery adapter was confirmed restored, the branch retained
1,115 sales/payments and zero outage permits. This proves the probe scenarios with
their documented discovery adapters, rather than live device authentication.

Targeted package overrides coordinate Better Auth, core, passkey and OAuth provider
at 1.7.12 and Better Call 1.4.4, and patch vulnerable proxy-addr, shell-quote and
cross-spawn versions. A subsequent permitted-range dependency refresh updated root
Zod to ^4.6.7. The latest production dependency audit reports zero critical,
32 high, 50 moderate and 14 low advisories. Remaining high advisories require further
transitive dependency compatibility work. A pre-existing Auth UI/API-key Better Call
peer mismatch remains reported by pnpm.

The live Neon Auth settings have public signup, Magic Link and email verification
disabled. Both existing users remain linked, but their direct sign-in/recovery
flows have not been exercised. The unverified email flags alone therefore do not
establish a sign-in failure.

The user approved the encrypted source Auth account backup after discussing its
purpose. The export completed at 2026-12-02T13:07:53Z and is saved as
`.audit/supabase-auth-accounts-20261202.dpapi`, encrypted with Windows current-user
DPAPI. Independent decryption verified two users, two identities, two confirmed
emails, two password hashes, zero duplicate user IDs and zero orphan identities.
Raw records and hashes were not printed. Git ignores the backup. The restricted
sandbox cannot access the creator's DPAPI keys; decryption succeeded when run under
the same Windows account outside that sandbox. Recovery on another machine needs
the account's encryption keys or a separately authorized portable recovery method.
This is an account-data backup with verified decryption, not a tested full Auth
database restore. Supabase remains available. Canonical migration and authentication
cutover remain pending. Non-sensitive backup metadata and the encrypted-file digest
are recorded in `.audit/auth-backup-evidence-20261202.json`.

Three new Neon branches remain in the project and may incur storage or compute
charges. The recovery branch was created without a compute endpoint. No source
branch was deleted or reset. Their identifiers and rehearsal evidence are in the
ignored `.audit/migration-rehearsal-20261202.json` file.

The repository contains a substantial working Web, Backend and Android implementation,
with extensive existing uncommitted changes. This audit inventoried 2,624 files and
21 generated or third-party directories. Text scanning and hashing establish inventory
coverage. They do not establish a semantic review of every file or interaction.

Safe repairs completed in this session include the account API build boundary, mobile
test dependency loaders, a Next.js security update, signing-file exclusions and lint
scope corrections. Production readiness and complete Supabase removal remain unproven.

## Historical baseline findings

The following sections preserve the initial audit baseline. Their provider,
migration, credential, deployment and verification statements are historical.
Use the current phase checklist above for present status and release decisions.

### Architecture and dependency map

```text
Next.js Web and Back Office (src/)
  -> authenticated server actions and Web API
  -> business services and Neon Data API
Expo Android POS (apps/mobile/)
  -> independent Backend API (apps/backend/)
  -> authenticated Data API or dedicated station PostgreSQL role
  -> canonical Neon PostgreSQL
Mobile SQLite and browser storage
  -> financial custody, reference caches and retry queues
  -> authoritative server reconciliation
Shared versioned contracts (packages/contracts/)
  -> Web, Backend and Mobile validation and operation identity
```

The stack includes Next.js 16.4.5, React 19, TypeScript, pnpm 10, Expo SDK 57,
React Native 0.86, PostgreSQL, Zod and Supabase client adapters. The Backend is an
independent Node application. Store Hub remains a deferred release capability.

Local configuration selects Neon business data and leaves the authentication provider
unset. The resolver therefore defaults to Supabase Auth. Existing Neon Auth integration
is gated by explicit provider and cutover configuration. The mobile release manifest
targets Neon Auth but records a blocked release. These configuration states need
deployment-specific verification.

### Neon database audit

Read-only inspection reached project `divine-sound-41148108`, canonical branch
`br-snowy-heart-b5nf6q3n`, database `tindio_r6_recovery`.

| Observation | Result |
|---|---|
| Tables across application and managed Auth schemas | 131 |
| Public tables | 104 |
| Public indexes | 428 |
| Public constraints | 1,893 |
| Public/private functions | 542 |
| Invalid indexes | 0 |
| Unvalidated constraints | 0 |
| Public tables without RLS | 0 |
| Security-definer functions missing a configured search path | 0 |
| Discoverable migration ledger | None found by migration/schema-version name search |

Object-name comparison against the 81 forward migration files found 85 distinct
function names absent from the canonical branch. Missing objects begin in migration
0060 and extend through 0082. The comparison also identified missing tables. It does
not verify function bodies, argument signatures, changed columns or complete schema parity.

The existing isolated branch `br-young-rain-b59t0hsa` contains more recent functions,
but seven outage-related function names from migrations 0079–0082 are absent there.
Neither branch can be treated as verified against the complete working tree.

No remote migration or business-data write was performed. No new backup or restore
was certified. Before application, create a current recoverable branch, replay the
pending migrations on an isolated target, compare signatures and definitions, and
run financial, inventory, concurrency and identity reconciliation. Rollback must
retain the original branch and existing financial custody. Current read-only catalog
checks provide no evidence of reconciled transaction totals or preserved account counts.

### Supabase retirement

#### Access and reconciliation update

The existing CLI login was successfully verified after the earlier browser failures.
Management API queries now reach `srusdyalbknfkxckfqqo` explicitly. The folder supplied
by the user contains local configuration and SQL test fixtures. Hosted identity
inspection was performed through the CLI account.

Source inspection found two Auth users and two identities, both users email-confirmed,
with no currently banned accounts, duplicate normalized emails, missing emails or
orphan identities. There are zero public tables, storage buckets and storage objects.

Fingerprint reconciliation found exactly one matching canonical Neon user and profile
for each source account, with both Supabase and Neon links pointing to the matching
profile. No orphan profile links were found. Both matching Neon users have
`emailVerified=false`, which differs from the source. The two additional Neon accounts
use the synthetic Auth proof suffix and have no identity links.

These checks establish identity linkage, not working account access, password
compatibility or full migration completeness. Password hashes were not retrieved.
No business rows or Auth accounts were changed. The CLI reports initialization of its
login role when querying, so these operations are not a guarantee of zero provider
administrative activity.

The backup API returned no listed backups and `pitr_enabled=false`. A recoverable
source backup remains unverified. Browser control is still unavailable, but the
previous administrator-access blocker is resolved through the CLI. Earlier blocker
statements below describe the initial checkpoint and are superseded by this update.
Local fingerprint and aggregate evidence is retained under ignored `.audit/`.

The configured project host matches the supplied dashboard project
`srusdyalbknfkxckfqqo`. Active responsibilities include Web cookie authentication,
Mobile session storage and refresh, Backend token verification, PostgREST-shaped
database clients, Data API request rewriting, local database certification and
external JWKS configuration in `neon.ts`.

Supabase packages remain active in Web, Backend and Mobile. Removing them before
replacing these paths would break existing behavior. The historical migration archive
is separately protected by a manifest and Git-tree integrity checks.

Both browser and native computer-use connections failed before opening the supplied
dashboard. Local configuration has no Supabase administrator key or source database
URL. Existing-account export, password/account migration, storage ownership and
cross-provider identity reconciliation therefore remain blocked. No account counts
or Supabase storage contents were verified.

An authorized administrator connection or identity export location is required.
Provider cutover must preserve profile links, employee permissions, historical sales
attribution and pending device custody. External project deletion requires separate
explicit authorization after migration verification.

### POS, Web and Mobile findings

The production build originally failed because the Web account API reexported Backend
source whose NodeNext `.js` imports Turbopack could not resolve. The Web endpoint now
forwards validated commands and bearer authority to the independent Backend through
the existing `TINDIO_STATION_BACKEND_URL` setting. It bounds request bodies, rejects
client-selected scope, disables redirects and caching, and applies a timeout.
Backend authentication and subject matching remain authoritative.

Deployment requires that origin and account onboarding enabled on both services.
Live deployment of this endpoint is **NOT VERIFIED**. The `.env.example` documents
the origin. Web Server Actions continue using their existing account service.

Two Mobile test files failed before assertions because their custom module loaders
could not resolve newly imported native outage dependencies. Native dependency stubs
were added to the existing harnesses. The legacy concurrency suite also needed the
new `useLayoutEffect` export in its React harness. Existing assertions remain intact.
The outage controller harness render method was renamed to comply with React lint rules.

The complete Mobile test run passed 340 checks. Android bundling succeeded. Physical
Android, reboot recovery, hardware-backed trusted time, iOS, printers, drawers,
payment terminals, live checkout and cross-device reconciliation remain **NOT VERIFIED**.
Existing release evidence explicitly leaves prepared-station offline acceptance gated.

The audit has not exercised every Web page, button, role, form or Mobile screen.
Backend automated tests protect many auth, checkout, refund, shift, station and
idempotency behaviors. Their success is separate from a live business-workflow test.

### Security and dependencies

Next.js and eslint-config-next were updated from 16.3.1 to 16.4.5. The publisher's
November security release identifies this version as a security fix. The subsequent
production dependency audit reported zero Next.js advisories. The lockfile was
regenerated and workspace links restored through a frozen-lockfile installation.
[Publisher security release](https://nextjs.org/blog/november-2026-security-release)

The initial registry audit reported 9 critical, 40 high, 62 moderate and 17 low
advisories. The latest completed audit reports 4 critical, 34 high, 50 moderate and
16 low advisories. Counts are advisory records from the workspace dependency graph,
including tooling and transitive packages. They do not prove application exploitability.

Remaining critical package names are `better-auth`, `proxy-addr`, `shell-quote` and
`cross-spawn`. A targeted transitive update did not clear these records. The current
Neon Auth SDK and its published successor both declare Better Auth 1.7.6, while the
reported fix starts at 1.7.7. A coordinated SDK/core/plugin update and authentication
lifecycle verification are still required. A package override was not imposed without
that compatibility evidence.
[Better Auth publisher advisory](https://github.com/better-auth/better-auth/security/advisories/GHSA-965c-763c-88jm)

Current tracked-file pattern scanning found two credential-shaped PostgreSQL URLs,
both verified as synthetic localhost test fixtures. No real credential was confirmed
by that scan. Available Git history returned no matching environment/private-key/
signing-file paths under the searched patterns. This is a limited pattern scan, and
a complete entropy and historical-blob secret audit remains **NOT VERIFIED**.

### Consolidation, cleanup and structure

The account HTTP boundary removes direct Web build coupling to Backend source.
Broad business-service consolidation and deletion remain pending identity and schema
verification. No existing source, historical migration, business feature or custody
record was deleted. Generated audit logs are stored in ignored `.audit/`.

Signing-file patterns were added to `.gitignore`. ESLint now excludes temporary SDK
tooling, Backend output and generated Mobile output. Its client import restrictions
recognize five additional files verified to begin with `"use server"`. The CommonJS
Expo plugin exception permits only its native Node and Expo config-plugin imports.

```text
src/                  Web, server actions, services and Web API
apps/backend/         Independently deployable API and backend tests
apps/mobile/          Expo app, SQLite, native modules and mobile tests
apps/store-hub/       Deferred local transport application
packages/contracts/   Shared platform-neutral contracts
database/             Immutable baseline, provider adapters, forward migrations
archive/database/     Historical recovery migration chain
supabase/             Active local provider infrastructure and database tests
scripts/              Certification, migration and operational tooling
tests/                Browser integration tests
public/               Web static assets
docs/                 Architecture, recovery, product and release evidence
.github/              Continuous integration workflows
work/                 Existing uncommitted implementation/rehearsal material
```

Root package/lock/workspace files, Next/TypeScript/PostCSS/ESLint configuration,
environment template and agent instructions remain required. `neon.ts` is active
infrastructure configuration and still requires Supabase external authentication.
Cosmetic folder moves would add risk before migration closure.

### Verification record

| Command or check | Status | Evidence |
|---|---|---|
| `pnpm workspace:typecheck` before changes | PASS | Web, contracts, Backend, Mobile |
| `pnpm backend:test` | PASS | 962 tests after security dependency update |
| Mobile full test command using `node --experimental-strip-types --test apps/mobile/test/*.test.mjs` | PASS | 340 after loader repairs and dependency restoration |
| `pnpm test:account-access-route` | PASS | Forwarding and fail-closed checks |
| Affected outage-controller and account-route tests | PASS | 6 checks after harness rename |
| `node --test scripts/database/canonical-install-check.mjs` | PASS | 5 baseline/archive integrity checks |
| `pnpm mobile:export:android` | PASS | Android bundle exported before dependency update |
| `pnpm build` with Next.js 16.4.5 | PASS | Production compile, typecheck and route generation |
| `pnpm workspace:typecheck` after dependency restoration | PASS | All four workspace checks |
| `pnpm lint` | PASS WITH WARNINGS | 0 errors, 24 unused-code warnings remain |
| `pnpm audit --prod --json` | FAIL | 4 critical and 34 high advisories remain |
| `pnpm certify:static` | NOT VERIFIED | Stopped before dependency mutation, no final result |
| Full database certification | NOT VERIFIED | Installer drops local schemas, existing local data not certified disposable |
| Live Neon schema/data equivalence | FAIL / NOT VERIFIED | Missing function names confirmed, full reconciliation pending |
| Live Supabase export/account migration | BLOCKED | Dashboard connections unavailable, no admin credentials/export |
| Physical device, payment and hardware evidence | NOT VERIFIED | Requires corresponding devices and runtime campaign |

Detailed local evidence is in ignored `.audit/`, including file inventory, initial
working-tree status, migration object comparison, catalog checks and command logs.
Temporary typecheck failure during dependency relinking was resolved with frozen
workspace installation and successful subsequent typechecking.

### Loyverse benchmarking

No Loyverse research was conducted in this checkpoint. The repaired defects involved
build boundaries, test loaders and dependency security. They did not require choosing
a POS calculation or operational rule. Financial and inventory workflow benchmarking
remains pending the corresponding live workflow review. No comparative product
superiority is claimed.

### Change inventory and release blockers

Created `scripts/account-access-route.test.mjs` and this report. Modified the account
API route, three existing Mobile tests, ESLint configuration, environment template,
Git ignore patterns, package manifest and lockfile. The original uncommitted work is
preserved. No remote migrations, deployments, commits or pushes were performed.

Release blockers include accessible identity export and backup evidence, complete
Supabase replacement, isolated replay and reconciliation of pending migrations,
remaining dependency advisories, live account/financial workflow verification and
the existing physical/release evidence gates. Full semantic and interaction review
of the entire repository remains unfinished.

Independent review found no confirmed defect in the account forwarding repair. Live
Backend deployment and its required forwarding/onboarding configuration remain unverified.

GitHub readiness is **NOT APPROVED**. Final Git status lists 402 changed/untracked
file entries. The working tree includes substantial pre-existing
tracked and untracked changes requiring ownership review. `git diff --check` also
reports existing whitespace issues outside this repair. Production readiness is
**NOT APPROVED**. A successful build does not resolve the listed blockers.

Suggested commit intent for the verified repair subset is
`fix: repair account API boundary and patch Next.js security vulnerabilities`.

### Loyalty refund UI acceptance and remaining Mobile gap - 2026-12-03

The focused production-build Chromium scenario passed on isolated branch `br-bitter-unit-b5bnei6m`: one test containing two financial cases, 43.6 seconds (47.3 seconds including runner), zero retries, skips or failures. The established synthetic owner was used with a new customer, products and register shift. Checkout setup used the authenticated public RPCs; refund selection, authoritative quote, review and confirmation ran through the real receipt UI.

- Points-only: original sale PHP1.00 funded by 100 points; full refund restored exactly 100 points, required no payout method and created zero refund payment rows.
- Mixed weighted: original sale PHP2.52 included a 1.5-unit fractional line, funded by 100 points plus PHP1.52 cash. Partial loyalty refund quoting was rejected with 23514. The full refund restored exactly 100 points and created one PHP1.52 payout.
- Both exact UI-request replays returned the same refund with `was_replayed=true`. Each refund retained exactly one restoration ledger entry and returned the customer to the original 1,000-point balance, including reversal of sale-earned points.

Evidence: `.audit/loyalty-browser-evidence.json`, `.audit/loyalty-probe-results.json` and the ignored focused probe. Earlier attempts stopped during setup: fresh-account provisioning returned 42501 missing identity claims; a test fixture attempted a direct protected payment-table upsert before being corrected to the existing public configuration RPC. No permission was widened. These setup failures are not counted as passing scenarios. The fresh-account identity defect remains open. The new synthetic loyalty shift remains open; the previously reconciled closed shift was not changed.

Sixteen focused Mobile checks also passed for SQLite custody, immutable checkout intent identity/payload, crash recovery, acknowledgment and queue preservation. These are local SQLite/model/source checks, not a physical Mobile or integrated offline session. No Android adb executable was found at the standard local SDK path. Phase 11 remains open for integrated Mobile/offline replay and custody-aware close, account provisioning reliability, applicable device/hardware evidence and the wider master-directive gates. Production, retained branches and Git staging remain unchanged.

### Focused Mobile offline replay and close-safety verification - 2026-12-04

Ran the existing six-file focused check set: four station offline selling/recovery/reconnect/replay suites plus the Mobile shift-finalization custody and server-lease contract suites. **36 tests passed; zero failed, cancelled or skipped.** Mobile typechecking passed. Mobile lint completed with zero errors and one existing unused `_info` warning in `production-error-boundary.tsx:37`.

The tests exercise production SQLite/storage and controller code where supported, with native authority, secure storage, network delivery or database adapters substituted by each suite. They verify atomic local acceptance and rollback, sale/receipt survival after reload, stable retry identity, ordered replay, permanent-denial review and transient-failure preservation, authority revocation without losing financial work, unknown/corrupt state denial, unresolved-money close blocking, full-checkpoint acknowledgment, and a durable finalization barrier. Server lease and screen ordering assertions are source-contract evidence; this run did not execute a hosted close RPC or one integrated physical-device chain.

Evidence: `.audit/mobile-phase11-offline-close.log`, `.audit/mobile-phase11-offline-close-evidence.json`, `.audit/mobile-phase11-typecheck.log` and `.audit/mobile-phase11-lint.log`. No product code, credentials, database schema or merchant data changed. Production and retained branches were untouched; nothing was staged or committed.

Phase 11 remains open. Current-release native startup/session, real disconnected sale and reconnect delivery, server acknowledgment and custody-aware close still need an integrated device session. Android adb was unavailable on PATH and at the previously inspected standard SDK path; no physical-device execution is claimed. Existing physical/hardware deferrals remain in `docs/mobile-program/MOB_10_DEFERRED_EVIDENCE_REGISTER.md`. The next unblocked investigation is intermittent fresh-account identity claims; the device gate stays open while that investigation proceeds.

### Identity failure reproduced and isolated - 2026-12-04

The identity investigation reproduced a repeatable cold-connection failure on the approved isolated branch. In three fresh native read-only sessions, transaction-local synthetic claims were present before `private.current_identity_subject()`, the helper returned NULL, and claims were empty afterward. The same connections resolved the subject in the next transaction. Three fresh control sessions calling `auth.user_id()` directly first preserved claims and returned the expected nested subject. Every native probe rolled back; no schema or identity mapping changed.

An independent raw HTTP check used the established synthetic owner's same sign-in token for twelve read-only `current_profile_id` RPCs: nine resolved a profile; three returned HTTP 200 without one. The Bearer token was attached to every request. This proves the symptom also affects established accounts, beyond first-time provisioning. The HTTP failures are consistent with the native initialization defect, but claims were not inspected inside those particular HTTP executions.

The installed extension is `pg_session_jwt` 0.5.0; no newer version is listed. Shared/session preload omit it, and the current role lacks SET privilege for both settings. No supported customer-side correction has been established. Existing guards, RLS, hardened function search paths and mutation retry behavior remain unchanged. Details, upstream issue references and the correction acceptance conditions are in [the identity diagnostic](NEON_IDENTITY_DIAGNOSTIC.md). No external message was sent.

G2/G7/G10 and Phase 11 remain open pending a supported initialization correction and a fresh/concurrent identity verification with tenant-denial controls. Do not repeat warm workflow suites as proof that this defect is fixed. Next unblocked repository task: resolve G4's deleted-path performance collector failure; physical Mobile acceptance remains independently open. Production and retained branches were untouched.

### Performance collector repair and historical drift - 2026-12-04

Reproduced G4's ENOENT against the deleted indexed path `apps/backend/src/database/neon-data-api-fetch.ts`. The collector previously enumerated only Git's index. It now uses present tracked plus nonignored untracked files, removes deleted/non-file entries and resolves filesystem paths without interpreting spaces or hash characters as URLs. Existing runtime directory patterns and metric formulas are preserved. An optional repository root allows a disposable Git fixture without changing the user's index.

The regression failed before the repair and passed afterward. Its fixture covers present tracked source, a tracked deletion, an untracked source filename containing spaces/#, and ignored source. The complete focused gate reports **3 passed / 1 failed**: enumeration, repeatability and the deferred-production evidence guard pass; the historical comparison fails. Targeted ESLint and scoped `git diff --check` passed. Independent review found no blocker. Only the collector and its focused test changed in product tooling.

| Source metric | Historical J1 | Current working tree |
| --- | ---: | ---: |
| Runtime source files | 666 | 820 |
| Query callsites | 401 | 439 |
| Explicit parallel groups | 55 | 59 |
| Client factories | 174 | 118 |

Current source bytes: Web 3,505,931; Backend 713,289; Mobile 910,813. The historical artifact describes tracked source; the repaired collector includes current nonignored untracked source. The expanded tree and scope must be reconciled before adopting a replacement baseline. No baseline or guard was relaxed. These are lexical source counters, not latency, query-plan or throughput measurements.

Evidence: `.audit/performance-before.log`, `.audit/performance-after-tests.log`, `.audit/performance-current.json` and `.audit/performance-comparison.json`. G4's collector crash is fixed; the historical guard and live performance evidence remain open. The next repository task is to classify the source/query growth and inspect actual expensive paths before changing a performance budget. Identity initialization and physical Mobile gates remain open. No production traffic, database mutation, staging or commit occurred.

### Nine-package execution: Package 3 cleanup batch - 2026-12-04

The owner requires the nine remaining work packages and reuse of still-relevant passing evidence. [WORK_PACKAGES.md](WORK_PACKAGES.md) now records all nine statuses and remaining conditions. Package 3 is active; no package was marked complete by this batch.

Removed the unconsumed root direct dependency `@neon/env`, regenerated the lockfile offline with lifecycle scripts disabled, removed the retired-provider lint ignore, and reconciled current Backend/database-test/provider directory ownership. The older cleanup completion report is explicitly historical. No application behavior, financial custody, compatibility contract or immutable evidence was removed.

Present-source reference inspection found no direct Supabase SDK runtime imports, seven legacy/recovery SDK-importing scripts, and no byte-identical groups in the scanned runtime/shared source roots. The legacy scripts and obsolete phase assertions still have package/history consumers: they remain visible for the next Package 3 certification-boundary reconciliation. Counts of provider-name matches are not treated as live connections or proof of dead code.

Three relevant structure/document checks passed, offline frozen-lock validation passed, and targeted lint/scoped whitespace checks passed. The offline lock generation retained existing peer/deprecation warnings; dependency security closure is not claimed. No full application/database/browser/Mobile suite was rerun. Evidence: `.audit/package3-reference-inventory.json`, `.audit/package3-structure-check.log`, `.audit/package3-lockfile.log` and `.audit/package3-frozen-lock-check.log`. Production, retained branches, Git staging and commits were unchanged.

### Package 3: legacy certification inventory and evidence protection - 2026-12-04

Reproduced two current I1 failures: the classifier omitted the canonical database client path, and the inventory required deleted Supabase client files. The helper now lists existing Neon/database/Mobile boundaries and the real archived migration location. Its check verifies present boundaries and no direct Supabase SDK dependencies in workspace manifests, while preserving the historical H5/I1 NO-GO records. No historical JSON was rewritten and no decommission permission was inferred.

The plan-only removal helper previously protected retired directory locations but omitted current archive/recovery/evidence roots. Protection now includes those roots, exact directory targets, parent directories and normalized aliases. Review identified dot-segment, Windows case and trailing-slash variants; relevant regressions failed before each correction and passed afterward. Absolute/outside-root requests are denied. The helper still performs no deletion. Independent final review found no remaining scoped blocker.

Retired the active `certify:phase-e:supabase-rollback` package alias after tracing its only other direct consumer to the Phase E closure check. That check now requires the command to be absent and retains historical proof/custody assertions. The original harness, recorded evidence, adversarial checks and protected recovery tooling remain present. `scripts/README.md` records the retired operating path.

Relevant verification is preserved across affected runs: I1 inventory **3 passed**, I4 historical archive **2 passed**, Phase E closure **3 passed**, and final I3 planner **4 passed**. These are twelve distinct check cases, not twelve new live workflows or a single full-suite certification. I3 was rerun only after review-driven planner changes; other unchanged passing results were reused. Logs: `.audit/package3-i1-i3-after.log`, `.audit/package3-legacy-after.log`, `.audit/package3-i3-final.log` and the targeted before-fix regression logs. Targeted lint and scoped whitespace checks cover the changed scripts.

Package 3 remains active. Remaining work includes E/F provider-contract assumptions, Phase 04/05 hosted harness consumers and semantic ownership review. No application behavior, cloud state, merchant data, Git staging or commits changed. No browser, full database, Backend or Mobile suite was repeated.

### Package 3 E/F reconciliation and Package 6 URL guard - 2026-12-04

The six-file E3/E4/E5/Mobile/F3/activation checkpoint reproduced **13 failures out of 26 cases**, caused by obsolete Supabase defaults, deleted clients and retired verifier wiring. The current checks now require Neon-only runtime selection, deny legacy/unknown providers, exercise the actual Backend verifier configuration guard, retain issuer/EdDSA/role checks, preserve Mobile local-proof versus production activation controls, verify token-scoped database access and retain custody separation. Historical evidence JSON remains untouched. Legacy session vocabulary is preserved as compatibility data; it is not restored as a runtime provider.

The revised run had **26 passed / 1 failed**, including one added regression requirement. That remaining failure exposed a real security configuration gap: `getNeonWebProofConfiguration` accepted a non-Neon URL after URL validation had moved out of provider selection. An isolated test then called the actual configuration function with only server-only/SDK construction imports substituted; an arbitrary HTTPS host did not throw. No SDK or network request was made. Under Package 6, added one existing-validator condition, `!isManagedNeonAuthUrl(baseUrl)`, before returning configuration. The complete affected E4 set then passed **4/4**; other unchanged passing cases were reused. The installed Next authentication guide was read before this application-code edit. This guard repair does not resolve the separate cold-session identity defect.

A follow-up reference scan found two more active checks reading deleted client paths. The two E1 current-wiring cases and the Android secure-storage/HTTPS case failed before adjustment and passed **3/3** afterward. They now reference canonical Neon clients and the Mobile auth adapter while retaining session, secure-storage, HTTPS and privileged-secret exclusions. No script still references either deleted client path. The rest of the Android release suite was not run because it was unchanged.

Removed the unused `profile:phase-05:neon` and `profile:phase-05:purchasing` aliases after checking their consumers. Original scripts and historical profiling records remain; the purchasing harness was already classified as infrastructure-defective. Package 7 still requires current representative performance measurements. Phase 04 certification aliases remain because current contract and protected R9 recovery checks consume them; reconcile those callers and hosted authentication together before retiring or replacing their commands.

Evidence: `.audit/package3-ef-before.log`, `.audit/package3-ef-after.log`, `.audit/package6-web-config-reproduction.log`, `.audit/package6-web-config-after.log`, `.audit/package3-provider-paths-before.log` and `.audit/package3-provider-paths-after.log`. Targeted ESLint and scoped whitespace checks passed. No full Web build, browser, Backend, Mobile or database suite was repeated, and no historical PASS artifact was rewritten. Package 3 and Package 6 remain open. Production, retained branches, Git staging and commits were unchanged.

Scoped review found no blocker in the six E3/E4/E5/Mobile/F3/activation checks or the managed Web URL guard. The later E1 and Android test-path updates were outside that independent review; their focused regressions and targeted lint passed. Final integrated independent audit remains Package 9.

### Package 3: Phase 04 authentication boundary migrated - 2026-12-04

Traced the three Phase 04 API/core/final harnesses and their package, current-contract and R9 recovery callers. The harnesses were still importing the removed Supabase SDK exclusively for authentication. Ported that boundary to `scripts/lib/neon-certification-auth.mjs`, using the installed Neon Auth SDK with a per-client cookie jar and supported request/response hooks. The upstream `SupabaseAuthAdapter` name describes the SDK's compatibility API; no Supabase SDK was added.

The shared factory requires a credential-free managed HTTPS `NEON_AUTH_BASE_URL` and a credential-free HTTPS or loopback `TINDIO_AUTH_ORIGIN`. Invalid configuration fails before requests with a sanitized error. The factory configures a ten-second timeout, no fetch retries and redirect denial. Harness credentials retain the existing `TINDIO_PHASE_04_TEST_EMAIL` and `TINDIO_PHASE_04_TEST_PASSWORD` names. Old Supabase URL/publishable-key inputs were removed. Stable package aliases, API request assertions and protected recovery files remain unchanged.

Added the package check `test:phase-04-neon-auth`. The three focused checks passed: harness boundary/wiring, unsafe configuration rejection, and installed-SDK authentication with fully mocked HTTP proving Origin/cookie propagation, session token shape, sign-out and a separate client's empty starting cookie jar. The initial source regression reproduced the old SDK dependency. The mock was corrected to the installed SDK's documented-in-code `set-auth-jwt` session response behavior; no product workaround was added for the fixture. The later stable-alias assertion was rerun alone after package wiring changed, reusing the unchanged passing auth cases. All three harness syntax checks, targeted ESLint and scoped whitespace checks passed.

Evidence: `.audit/package3-phase04-auth-after.log`, `scripts/phase-04-neon-auth-check.mjs` and the targeted command results. This does not establish a live Neon sign-in, deployed API success, 500-request campaign, production certification, database preservation run or resolution of cold identity initialization. No hosted harness, merchant write or cloud operation was executed. The final harness's existing bounded IDENTITY_UNMAPPED retry was preserved; it is not treated as an identity correction.

Package 3 remains open for classification of historical/provider-specific certification tooling and semantic ownership review. Package 1's reproduced identity defect remains unresolved. No dependency installation, historical evidence rewrite, production change, staging or commit occurred.

Scoped review found no blocker in the shared Neon authentication helper, its focused checks or the three harness ports. Review confirmed the API campaigns/assertions were preserved; no review-time network or hosted certification was run.

### Package 3: legacy catalogue and shared money ownership - 2026-12-04

Retired the active Supabase JWKS package alias and removed its manual-certification classification, updating both current consumers together. Preserved the historical script and all archived evidence. The linked Phase 04 contract check also reproduced an absent legacy transport-file read. It now checks the canonical token-scoped Neon client, managed Auth configuration and current mapped-identity login completion, preserving header safety, failed-login cleanup, historical migration assertions and pinned Phase 02/03 records. The focused retirement case passed and the current contract set passed **8/8**; no hosted JWKS or production request ran.

Traced money, refund/cart, inventory, permission and replay/custody ownership. Found two equivalent money-input implementations, in Web catalog helpers and shared checkout. Extracted the existing conversion into `packages/contracts/src/money.ts`, reexported it through the existing Web facade, and imported it from shared checkout. Caller validation, two-decimal conversion, formatting and RPC shapes are unchanged. Seven amount vectors passed through the Web facade and shared checkout payment/tender mapping both before and after extraction. Because the shared export reaches Web, contracts, Backend and Mobile, one relevant workspace typecheck ran and all four passed. Targeted lint/scoped whitespace checks and independent bounded review passed. This was a behavior-preserving extraction, not a change to money rounding or currency policy.

The remaining certification-reader scan produced a bounded queue: **17 current Backend architecture readers** reference the same removed adapter; one additional canonical-installer reference is a verified expected-absence guard and needs no repair. No broad Backend suite was run to rediscover these source-level findings. Their exact callers and preservation requirements are now listed in [WORK_PACKAGES.md](WORK_PACKAGES.md). Reconcile those 17 readers together next within Package 3. The heuristic scan is not a complete graph or proof of all semantic correctness.

A provisioning wrapper with no current runtime callers still has a protected R8 recovery reader and was preserved. Mobile SQLite versus Web IndexedDB custody implementations and UI versus SQL permission checks have different lifecycle/trust owners; they were not merged by name alone. Package 3 remains active, and all other package blockers remain in place. No database schema, merchant state, historical artifact, production branch, Git staging or commit changed.

Evidence: `.audit/package3-money-before.log`, `.audit/package3-money-after.log`, `.audit/package3-shared-money-types.log`, `.audit/package3-jwks-before.log`, `.audit/package3-jwks-after.log`, `.audit/package3-current-neon-contract.log` and `.audit/package3-certification-reference-queue.json`.

### Package 3: Backend obsolete-adapter checks reconciled as a batch - 2026-12-04

Executed the bounded 17-reader source-check batch directly, avoiding its package commands that repeat `backend:test`. Baseline: **85 cases, 67 passed / 18 failed**. Sixteen files had one obsolete adapter case; bootstrap had two. Replaced deleted-file reads and old factory/API-key-strip expectations with the actual Neon client/token-forwarding boundary. Bootstrap now checks configured managed Auth/JWKS inputs and actual issuer/EdDSA verification. Domain operation, permission, device-header, replay, ordering, response and proxy controls were retained.

The revised 17-file batch passed **85/85**. A TypeScript AST comparison verified all 85 case names stayed identical, exactly 18 obsolete transport case bodies changed, and the other 67 bodies were unchanged. Independent scoped review found no blocker. The follow-up constant-path scan found zero remaining absent-file readers in that queue other than the canonical installer's deliberately checked absence of `supabase/migrations`.

A positive-factory-assertion scan then found **12 related cases** outside the missing-file queue. Ran those 12 cases by anchored name filters: **0 passed / 12 failed before**, then **12 passed / zero failed after** replacing only the obsolete assertion with actual constructor, caller-token and SDK/API-key exclusion checks. The earlier 85-case result was reused, not rerun. Negative retired-factory exclusions in compatibility-oracle checks remain because they enforce transport independence. Review found no blocker in the additional 12-case changes.

Targeted lint and scoped whitespace checks passed for each changed scope. No application code, dependencies, database schema, merchant data, production configuration, staging or commits changed. These are architecture/source-contract checks, not full Backend behavioral or hosted certification. Package 3 remains active for remaining catalogue/dependency foundation and compatibility-ownership closure.

Evidence: `.audit/package3-reader-originals.json`, `.audit/package3-readers-before.log`, `.audit/package3-readers-after.log`, `.audit/package3-readers-preservation.json`, `.audit/package3-certification-reference-queue.before17.json`, `.audit/package3-certification-reference-queue.json`, `.audit/package3-remaining-factory-originals.json` and the corresponding focused test/lint/whitespace logs. The live identity-initialization defect and physical/integrated device gates remain open in their existing work packages.

### Package 3 cleanup review closed; Package 7 next - 2026-12-04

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

## Package 7 update - 2026-12-04

Source growth and a bounded read-only performance sample are recorded in
[Package 7 performance review](PACKAGE_7_PERFORMANCE_REVIEW.md). The inventory
content failure remains visible; initial operational-probe validator failures
are distinguished from application failures. The page now reuses operational
cash values: the focused 40-open-shift harness drops from 80 summary requests
to 40 while preserving blind-null values, permissions, scope and errors.
Seven focused cases, adjacent shift/navigation checks, targeted lint and Web
typechecking passed. Per-visible-shift requests still remain. Package 7 and
Phase 11 acceptance remain open; representative POS workload evidence is next.
Existing unaffected evidence was reused; no full suite or build was repeated.


## Package 7 repository closure - 2026-12-04

[Performance review](PACKAGE_7_PERFORMANCE_REVIEW.md) records actual search,
cart, local queue/delta, canonical checkout and report measurements. Fixed
duplicate shift requests, redundant terminal snapshot/recent reads, unbounded
coordinator queue decoding and missing selective local product lookup.
Focused tests, Web/Mobile typechecks, lint and one fresh Web build passed.
Login browser sample loaded in 544 ms, but sign-in did not complete; no
authenticated browser performance pass is claimed. No retry or full suite ran.
Repository work is complete; full Package 7 acceptance stays open for device,
deployed load, identity and historical guard evidence. Independent review of
the final batch was unavailable due to agent usage limits; final review remains
Package 9. No deployment, staging or commit occurred.

