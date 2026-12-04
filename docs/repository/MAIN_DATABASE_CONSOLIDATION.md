# One shared main database

Recorded 2026-12-04 (Asia/Shanghai). Current status: data and connection cutover
verified in the scopes below; all nine non-main branches have been deleted.
Fresh provider inventory confirms exactly one branch: default `main`.

The owner subsequently explicitly requested deletion of the other two projects.
`billowing-night-36088699` (temporary Phase E Auth proof) and
`noisy-violet-27747237` (old Preproduction) were deleted. Fresh project inventory
confirmed only `divine-sound-41148108` remains. Local active connection hosts were
checked against main before deletion, and the stale `.neon` branch selector was
corrected to `main`. These were separate project deletions, beyond the earlier
nine-branch retirement. Results: `.audit/obsolete-project-retirement-evidence.json`.

The owner explicitly selected the existing branch named `main`, requested one
database only, authorized testing there and directed retirement of other branches.
This supersedes the earlier isolated-test policy and retained-checkpoint deferral.
Do not create new isolated test branches.

## Active target

| Item | Value |
| --- | --- |
| Project | `divine-sound-41148108` |
| Display name | `TINDIO POS` (renamed from TINDIO R6 RECOVERY on 2026-12-04) |
| Branch | `main`, `br-lucky-sunset-b553a678`, now default |
| Database | `tindio_r6_recovery` |
| Direct host | `ep-autumn-grass-b5cnwmz5.c-7.us-east-2.aws.neon.tech` |
| Auth | `https://ep-autumn-grass-b5cnwmz5.neonauth.c-7.us-east-2.aws.neon.tech/tindio_r6_recovery/auth` |
| Data API | `https://ep-autumn-grass-b5cnwmz5.apirest.c-7.us-east-2.aws.neon.tech/tindio_r6_recovery/rest/v1` |

`main` initially had no application or managed Auth tables. It was provisioned
with managed Auth, Data API and the required extensions/application roles. The
Data API's blanket default grants were not enabled. Application table/function
owners and ACLs were restored from the source, followed by the existing application
role memberships. Provider-owned `cloud_admin` default privileges were excluded;
the target's managed Auth schema and endpoint configuration were retained.

## Preserved data and migrations

Source `br-snowy-heart-b5nf6q3n` was exported read-only into an encrypted archive
covering all 142 public/private/managed-Auth tables. Archive listing/coverage,
checksum and DPAPI encryption/decryption round-trip passed. The archive is
`.audit/main-consolidation-source-20261204.dpapi`, SHA-256
`774a8293794cf530fc50e49fe6c383b7290a252f70faf145cb94ee3de62eb054`.
Archive payload SHA-256:
`93b9f21d05467ed963c3f563d6b4e2262f2645c580e405180546aa1ee32c1623`.
This backup requires the current Windows user's DPAPI key; it is not off-site
or independently portable recovery.

All 133 application tables were restored atomically, including eleven sequence
set-value statements, and every row-count/row-fingerprint matched before commit.
A separate source-head read-only check confirmed all 133 still matched the archive
before the local connection switch. This preserved two business profiles and
1,115 sales.

The managed Auth user, account, organization, member and invitation tables were
copied in dependency order and compared exactly in one transaction. Four users
and four credential records were preserved; the other three tables were empty.
Original IDs and password records were unchanged. Source social/email/plugin/
webhook configuration was retained while target endpoint identity, trusted
origins and password policy remained target-specific. Target signing keys were
retained; old sessions and verification challenges were not imported. Users
must establish new sessions. Original-password and Google sign-in acceptance
remain unverified.

Reviewed migrations `0084`–`0088`, already required by the current workspace,
were then applied on `main` in one transaction. All original application rows
and fields compared unchanged across 133 tables, normalizing the intended
refund quantity widening. New loyalty-refund columns were separately checked
for their documented zero/NULL defaults. Migration file hashes and results are
in `.audit/main-reviewed-corrections-evidence.json`.

## Connection cutover and focused checks

Updated ignored `.env.local`, `.env.phase-05b.local` and Mobile `.env.local`;
corrected the mixed local Auth/database endpoints. Cookie secrets and unrelated
configuration were preserved. Updated Mobile's blocked production-release
manifest to the main Auth endpoint without changing its release status.

The shared hosted-test target guard accepts only this project/main/database and
checks the branch name/default/protection and branch-specific Auth/Data API.
Old application/test/recovery targets are rejected. Password-signup fixtures
still stop when signup is disabled; no policy check was bypassed.
Seven focused target tests and scoped ESLint passed. Ten adjacent Mobile release
input checks passed after its endpoint change.

Vercel's saved credential initially returned HTTP 403. The supported cached CLI
refreshed it successfully. Only the four Neon endpoint settings were changed;
cookie secrets were untouched. Rebuilt the exact already-deployed code from
`dpl_A633mfeFb1fJfXXkVjNcycYJxrtG`, without uploading the dirty workspace.
New deployment `dpl_HmWDwNkxDXAWuXCnWmjgJmLgcVTK` reached READY and became the
production target at `https://tindiopos.vercel.app`.

One post-cutover read-only check returned HTTP 200 for `/`, `/login`,
`/forgot-password` and `/pos`; `/back-office` redirected to `/login`.
Main JWKS returned HTTP 200 with keys. An anonymous profile read returned HTTP
401 and exposed no profile. This proves those bounded availability/denial checks,
not successful original-account sign-in, all permissions or Phase 2 completion.
The main Data API schema cache was refreshed after installation/migrations.

## Failures retained and retirement boundary

The first atomic import rolled back because the selection omitted the private
schema prerequisite. A diagnostic retry was rejected by automatic approval review
before the cause was established. Read-only archive rendering demonstrated the
omission, and the selection was corrected. The corrected command later hit its
eight-minute limit; its surviving container was identified by exact command and
workspace mounts, stopped, and zero application tables/restore sessions confirmed.
The replacement importer rendered schema/data from the same archive, batched DDL
and inserted typed data in a single transaction with all table fingerprints
verified before commit. No new branch was used.

The first `0084`–`0088` preservation assertion omitted three newly added refund
columns from the old-row normalization and rolled back. Static migration inspection
identified that expected row-shape change; the corrected assertion compares every
original field and separately checks all new defaults. The successful result is
recorded separately from that failed assertion.

The latest audit/test branch was encrypted and its 142-table archive listing,
coverage and DPAPI round-trip verified before retirement. Its encrypted archive
is `.audit/test-branch-retirement-20261204.dpapi`, SHA-256
`b6103cb8c31e727051c34a03d9d0733cee55432034485590ddb15fd07ddf3c21`.
All nine non-main branches were then deleted in verified child-first order,
preserving `br-lucky-sunset-b553a678`. This includes the three previously deferred
checkpoints and the temporary recovery branch; it will not wait for expiry.
The owner's latest one-database instruction superseded the earlier keep request.
Fresh inventory confirmed exactly one branch. A post-retirement query confirmed
main still has two profiles, 1,115 sales, four Auth users/accounts and migration
0088's receipt-scope helper. Deletion results are retained in
`.audit/main-branch-retirement-evidence.json`.
Older checkpoints are no longer online; no claim is made that each historical
branch has its own full archive. Current application data is preserved on main
and in the source archive.
Historical deployment URLs contain old endpoint snapshots and are not current
rollback targets without rebuilding their configuration for main.

Phase 2's identity initialization failure remains open. The native transaction
runner remains unwired and must next be verified against the shared main under
a dedicated restricted role. Existing local-fixture SQL/CI tooling remains a
separate acceptance gap: do not invoke installers against main or trigger a
disposable database workflow under the new one-database policy. Its safe migration
to the agreed testing policy must be reconciled before final CI acceptance.

No full recovery, financial, Mobile or browser suite was repeated for this
consolidation. No Git commit/push or pending-workspace code deployment occurred.
