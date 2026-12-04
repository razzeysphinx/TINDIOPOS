# Database credential containment plan

Latest 2026-12-04: the owner's one-database instruction superseded the retained
branch deferral. All nine non-main branches, including the three deferred
checkpoints, were deleted after the main cutover and the source/latest-test
encrypted archives were verified. Exactly one branch remains: `main`,
`br-lucky-sunset-b553a678`, which received a distinct password in the earlier
six-branch rotation. Local URLs now use that branch's credential. The old
three-branch exposure is no longer a live-branch containment deferral; historical
archives and credentials outside our visibility are separate scope. See
[consolidation and retirement](MAIN_DATABASE_CONSOLIDATION.md). The records below
retain their historical targets and results.

Update 2026-12-04: after explicit owner approval, the encrypted-backed audit
migration-replay branch `br-holy-hill-b5u3geqe` was retired. Replacement recovery
branch `br-sweet-queen-b5xlphgo` received a new database-owner password, confirmed
different from its source in process. This is not another production rotation.
The three deferred branches remain unchanged. See
[hosted recovery record](HOSTED_RECOVERY_EVIDENCE.md). Earlier branch counts and
the six-branch rotation record below describe their historical scope.

Prepared 2026-12-03. Status updated 2026-12-03. Six compute-backed branches rotated
including production. Three retained branches deferred by the owner's instruction.

A parser error exposed the password for `tindio_r6_recovery_owner` in session output.
Initial read-only, in-memory comparisons confirmed the same password on all nine branches
below in Neon project `divine-sound-41148108`. No credential values are recorded here.

| Branch | Name |
| --- | --- |
| `br-snowy-heart-b5nf6q3n` | r6-clean-canonical-20261002 (production) |
| `br-holy-hill-b5u3geqe` | audit-migration-replay-20261202 |
| `br-bitter-unit-b5bnei6m` | audit-workflow-probes-20261202 |
| `br-young-rain-b59t0hsa` | upx-owner-proof-20261129 |
| `br-patient-sea-b5kr2cvr` | audit-recovery-20261202 |
| `br-spring-truth-b5fuy541` | tso9-migration-replay-20261125 |
| `br-soft-pine-b5ut598c` | pre-tso9-canonical-0020-0058-20261125 |
| `br-lucky-sunset-b553a678` | main |
| `br-solitary-wind-b5dqy02i` | r6-partial-baseline-timeout-20261002 |

## Proposed action and impact

### Executed and deferred work

The six rotated branches are production, audit-migration-replay, audit-workflow-probes,
upx-owner-proof, tso9-migration-replay and main. A fresh comparison confirmed six
distinct current credentials. Both local database URLs match the production
credential, and a fresh canonical connection returned 1,115 sales.

The owner explicitly instructed that audit-recovery, pre-tso9-canonical and
r6-partial-baseline-timeout stay unchanged. No computes were created on these
branches during this continuation. Their credential containment remains deferred.
The current six credentials were compared with one another. A fresh comparison
against the original exposed value was unavailable in this continuation.

Sanitized evidence is retained in ignored `.audit/credential-containment-verification.json`.
The earlier `.audit/database-credential-rotation-status.json` contains false
comparison flags that are superseded by the successful fresh comparison.

### Original rotation procedure

Reset this role to a different generated password on each listed branch. Reset
non-production branches first and production last. Neon documents that the reset
disconnects compute sessions; requests may briefly fail during reconnection. Old
connection strings stop authenticating. Business records and user login passwords
are outside this action.

Update the canonical connection credentials in the existing local `.env.local`
variables `DATABASE_URL` and `DATABASE_URL_UNPOOLED`, preserving their hosts, database
names and options. Keep generated passwords within the executing process and their
intended configuration destinations; never print them or save plaintext audit copies.
The inspected Vercel production variable inventory contains no direct database URL.
This is not proof that no external consumer holds another copy. Any inaccessible
consumer using this role would need its configuration updated by its operator.

## Verification and failure handling

Compare the resulting passwords in memory to confirm the exposed value is no longer
assigned on any target and each branch has a distinct value. Test fresh canonical
and existing test-compute database connections without logging connection strings.
Check production Auth and Data API availability and public login/dashboard routing.
Do not create computes merely to test retained branches without one. Authenticated
owner dashboard verification is separate from anonymous routing checks.

Record completed branch IDs and configuration updates without secrets. On a partial
failure, stop and report the remaining targets; do not restore the exposed password.
No production migrations, branch deletion, provider retirement, deployment or Git
push is included in this authorization.

This contains a credential exposure. It does not establish performance capacity or
replace the separate dashboard mitigation and broader system audit.
