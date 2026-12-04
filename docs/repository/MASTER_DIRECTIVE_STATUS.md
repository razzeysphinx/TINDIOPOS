# Master directive: current phase and acceptance

Updated 2026-12-04 (Asia/Shanghai). This is the authoritative progress index for
the fourteen main phases plus conditional Phase 1B. The original pasted master
directive remains the requirements authority. The nine work packages are task
groups beneath these phases, not another phase sequence.

## Where we are now

**One shared database: consolidation complete:** default main
(br-lucky-sunset-b553a678) is now the only Neon branch. All 133 application tables,
original profiles and four Auth users/credential records were preserved. Main is
through migration 0088. Local Web/Mobile/test settings and the existing deployed
Web code now use main. Nine non-main branches were deleted after verified
source/latest-test encrypted archives. Earlier isolated-test and retained-branch
instructions are superseded; do not create another test database. Seven focused
target tests, ten Mobile release-input checks, scoped lint and bounded public
cutover checks passed. No full suite was repeated. See
[consolidation record](MAIN_DATABASE_CONSOLIDATION.md) for actual results,
failures and remaining original-account, identity and legacy-CI acceptance gaps.

The owner then explicitly authorized deletion of both other Neon projects:
temporary Phase E Auth proof and old Preproduction. Both were deleted and fresh
inventory confirmed only the retained project remains, now named `TINDIO POS`,
with default `main`.

**Current: Phase 2 — Neon database audit and verification.**

Latest result: [the native account runner passed live verification on main](NATIVE_ACCOUNT_RUNNER_VERIFICATION.md)
using a dedicated restricted login and two genuine synthetic Auth accounts.
Profile/business provisioning, three fresh/reused connection pairs, concurrent
tenant denial, forged-token rejection before checkout and commit/rollback checks
passed. The new invoker-only initializer avoids granting the protected Auth
schema, and execution uses the existing canonical application role. Twelve runner
tests, Backend compilation, scoped lint and four environment/target checks passed.
Signup was restored to its original disabled state. The runner is now wired into
the local Web account/sign-in transport. The production build and real browser
sign-in for both synthetic accounts passed, with each business visible only to
its own account. Actual HTTP account review passed; forged JWT signatures and
spoofed organization headers were rejected. See
[application integration](NATIVE_ACCOUNT_APPLICATION_ACCEPTANCE.md).
Original-account acceptance and the managed Data API issue remain open.

First-time browser business setup now passed with one newly approved synthetic
Auth account, including membership persistence after reload. The owner approved
the brief signup window and signup was immediately restored to disabled.
Workspace entry now passed for both the existing synthetic owner and the newly
onboarded account after correcting observed database checkout timeouts and a
redundant navigation refresh. The bounded local account integration is accepted. New
integration code is not deployed. Phase 2 remains open for the other affected
Data API consumers, original-account access and remaining recovery acceptance.
The browser sign-in timeout is intermittent: a focused follow-up stalled
once, then reached the workspace on its second instrumented attempt. Its cause
remains unresolved; a local service-worker certificate error also occurred on
the successful attempt and does not establish causality. No original-account
sign-in or reliability acceptance was obtained. See the
[browser follow-up](SIGN_IN_TIMEOUT_DIAGNOSTIC.md) and
[identity diagnostic](NEON_IDENTITY_DIAGNOSTIC.md).

Independent Phase 7 / Package 4 work addressed the confirmed service-worker
registration rejection while the identity correction remains blocked. The
component now handles failure with a fixed diagnostic warning; four focused
checks, scoped lint and Web type checking passed. This does not establish offline
availability or resolve sign-in. See the browser follow-up's bounded Web fix.

Correction-options review confirmed no newer offered extension and no current
role privilege to enable shared/session preloading. The owner-authorized
[sanitized provider follow-up](https://github.com/neondatabase/neon/issues/12988#issuecomment-7401661322)
was posted and its body verified on 2026-12-04 at 12:48 Asia/Shanghai.
The [initial native feasibility experiment](NEON_IDENTITY_NATIVE_ALTERNATIVE.md)
has now progressed to the dedicated-role live proof linked above. It supplies
an application-side correction path; it does not fix the managed Data API.
Provider follow-up remains pending, while the next implementation task is native
transport integration and application acceptance. Phase 2 remains open.
[Local submission record](NEON_IDENTITY_SUPPORT_DRAFT.md).

Independent work within Phase 2: the retained two-user/two-identity encrypted
export passed a lossless local archive round-trip with password fields and
relationship constraints preserved. This is not operational Auth recovery or
current Neon account sign-in. See [account recovery evidence](ACCOUNT_RECOVERY_EVIDENCE.md).
The isolated branch's business data was also restored into a matching local
canonical schema: 133 table fingerprints, 11 sequences and 419 foreign keys
reconciled. See [business-data restore evidence](BUSINESS_DATA_RESTORE_EVIDENCE.md).
These bounded results do not certify hosted/full-platform recovery. Account
access, hosted roles/identity/PITR and durable portable/off-site recovery remain
open. The latest provider-comment check found no reply; no identity tests were
repeated.

[Hosted recovery verification passed](HOSTED_RECOVERY_EVIDENCE.md). Following
explicit deletion approval, only migration-replay branch `br-holy-hill-b5u3geqe`
was retired after its encrypted 142-table archive checks. Recovery branch
`br-sweet-queen-b5xlphgo` was created from `br-bitter-unit-b5bnei6m`, with 0.25 CU,
the fixed five-minute Free-plan suspension policy and automatic expiry on
2026-12-05 at 13:32:30 Asia/Shanghai. It has a distinct database password.
All 142 table fingerprints, 11 sequences and eleven catalog groups matched in
read-only comparison. Initial quota/setting failures remain in the record.
This proves source-head branch preservation, not production rewind/cutover,
off-site recovery or working Auth sign-in. At that earlier checkpoint, production and retained branches were unchanged.
The source and recovery branches have since been retired under the main-only
policy above. Identity correction and current account access remain open.

[Original-account mapping verification](MIGRATED_ACCOUNT_VERIFICATION.md) passed
for both exported users in a read-only production transaction: original profiles,
single Neon identities/links/password records and valid current business/role/store
references. No wrong-profile links or current bans were found. Password sign-in
is enabled and email verification is not required; unverified email flags alone
are not a failure. No account/password/policy data changed. Actual account sign-in
and account-level authorization, plus identity initialization, remain open.

The documented project preload-library capability was also checked read-only:
pg_session_jwt is absent from the available list. No unsupported setting was
submitted and no identity tests were repeated during that capability review.
A managed Data API correction remains unconfirmed. The native alternative is now
integrated into local account and business-context requests, with bounded browser
acceptance above. Other feature transports remain outside that integration.
SQL/catalog mapping results alone do not close runtime acceptance.

Next exit condition: resolve identity for the remaining affected consumers, then
complete original-account access and remaining restoration acceptance. Reuse
the accepted native account isolation and browser onboarding evidence. Account
recovery/restore proof remains under
Phases 2–3. No later phase will be described as fully accepted while its required
identity, recovery or cross-platform evidence is missing.

Later cleanup and performance work was completed independently. Preserve that
work and its evidence; do not restart it. Phase 1's final-tree inventory
reconciliation remains a prerequisite to final acceptance, not a new workspace crawl.

## The fourteen phases

| Phase | Recorded work | Current acceptance / remaining condition |
| --- | --- | --- |
| 1 — Workspace discovery | Inventories, architecture/dependency maps and workflow traces | Partial: reconcile semantic coverage with the final candidate; path counts alone are insufficient. |
| 1B — Conditional Loyverse benchmarking | Focused refund and offline-behavior reference research | Conditional: research uncertain existing/agreed workflows only; preserve TINDIO identity and scope. |
| 2 — Neon audit and verification | Canonical schema/migrations, preservation, local SQL/function/type and concurrency evidence | **CURRENT / OPEN:** supported identity correction, hosted privilege/account checks and restoration rehearsal. |
| 3 — Supabase removal | Active Web/Backend/Mobile moved to Neon; direct SDK/local infrastructure removed; history retained | Runtime migrated; account/migration and recovery acceptance open. Preserve source project/backups until independently verified and deletion explicitly authorized. |
| 4 — Single source of truth | Shared contracts, money/quantity logic, database/auth boundaries and critical ownership reviewed | Scoped consolidation complete; integrated consistency review remains with the exact candidate. |
| 5 — Code cleanup | Agreed dependency/obsolete tooling/compatibility review complete | Scoped cleanup complete; final candidate must exclude accidental artifacts and preserve necessary safeguards/history. |
| 6 — Folder organization | Canonical source/database/provider/test boundaries and ownership documentation | Implemented boundaries retained; reconcile final-tree ownership and justified exceptions. No automatic framework relocation. |
| 7 — Web functional audit | Twenty inventory browser cases and focused cash/loyalty refund, replay and shift/report evidence | Partial: onboarding, account/station and remaining applicable controls; reliable sign-in prerequisite. |
| 8 — Mobile functional audit | Local custody/offline/queue safeguards, focused checks and recorded Android export | Partial: actual-device session, sale/payment, restart, offline/reconnect/ACK, safe close and applicable hardware/accessibility. |
| 9 — Backend/security/data integrity | Financial/authorization repairs, scoped checks, six branch credential rotations, managed-auth URL guard | Partial: deployment/forwarding target, authenticated APIs and remaining security findings. Earlier retained-branch deferral was superseded by the main-only retirement. |
| 10 — Performance | Repository workloads measured; shift requests, Web snapshot/recent reads, Mobile queue hydration and product lookup optimized | Repository work complete; browser/device/deployed workload acceptance, identity and historical growth guard remain open. See [performance review](PACKAGE_7_PERFORMANCE_REVIEW.md). |
| 11 — Consolidated testing | Recorded SQL/concurrency/browser and focused financial/local Mobile results | Partial: full mandatory cross-platform chain and one final candidate validation cycle; compilation alone is insufficient. |
| 12 — GitHub/production preparation | Pending-change inventory and bounded repository checks | Partial: integrated diff/lockfile/secret/docs review, exact candidate and matching build/CI evidence. No automatic commit/push/deployment. |
| 13 — Independent reaudit | Earlier scoped reviews only | Pending: independent review of the entire final candidate against the directive. Latest performance batch independent review unavailable due to agent usage limits. |
| 14 — Final handover | Checkpoint reports exist | Pending: complete required report and separate repository/production readiness decisions after final review. |

## Remaining execution sequence

The owner's nine remaining tasks are mapped here without creating new phases.

| Order | Remaining task | Master phase(s) |
| --- | --- | --- |
| 1 | Resolve identity, verify cold/concurrent identity, tenant denial and onboarding | 2; acceptance reused in 7–9 and 11 |
| 2 | Verify migrated accounts and rehearse restoration | 2–3 |
| 3 | Finish applicable Web workflow/control acceptance | 7 |
| 4 | Finish physical Mobile/offline/reconnect/ACK/close acceptance | 8 |
| 5 | Finish Backend forwarding, authenticated APIs and security decisions | 9 |
| 6 | Finish browser/device/deployed performance acceptance and guard disposition | 10 |
| 7 | Review exact candidate, final-tree inventory/ownership, lockfile, secrets and setup/deployment docs | 1, 4–6, 12 |
| 8 | Perform consolidated candidate validation and mandatory cross-platform chain | 11; evidence prepared under 12 |
| 9 | Independently audit, resolve findings and deliver final handover | 13–14 |

## Efficient execution rules

- Every progress update names the master phase, active task, established result
  and next exit condition. Package numbers are secondary references only.
- Batch related implementation before verification. Use focused proof for risky
  financial/security/migration changes; run consolidated gates once the candidate
  is assembled. No full suite after each minor edit.
- Reuse passing evidence unless relevant code/configuration/schema changes, a
  new failure or an unresolved concern justifies rerunning it. Record the reason.
- A result records target/candidate, scope, outcome and limitations. Local, mocked,
  browser, native-device and deployed results cannot substitute for one another.
- Mark status accurately: implemented, verified in stated scope, acceptance open,
  blocked by named dependency, or owner-deferred. Never convert a timeout, missing
  device, historical guard failure or incomplete review into a pass.
- A concrete external blocker stays attached to its phase. Continue only
  independent work under its existing phase label, with the reason recorded;
  do not silently advance or invent a workaround that weakens integrity.
- No security bypasses, arbitrary thresholds, disabled safeguards, blind write
  retries or scope expansion to make a result green. Preserve local durability,
  financial custody, data, backups and immutable migration history.
- Production, retained branches, external account/project deletion, messaging,
  commits, push and deployment retain their existing authorization boundaries.

## Evidence retained

- [Detailed checkpoint and historic records](SYSTEM_AUDIT_HANDOVER.md)
- [POS financial and cross-platform trace](POS_WORKFLOW_AUDIT.md)
- [Nine package records and scoped closure details](WORK_PACKAGES.md)
- [Identity diagnosis and correction acceptance](NEON_IDENTITY_DIAGNOSTIC.md)
- [Performance results, fixes and external evidence gaps](PACKAGE_7_PERFORMANCE_REVIEW.md)

This index supersedes earlier progress summaries where they disagree. Historical
evidence remains retained; reconciliation does not rerun tests or certify the
entire system. No whole-system readiness or completion percentage is claimed.
