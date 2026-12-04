# Phase 2 business-data restore rehearsal

Recorded 2026-12-04 (Asia/Shanghai). **Local business-data restore and
reconciliation verified; complete hosted/platform recovery acceptance is open.**

## Source, target and method

The source was the previously approved isolated branch
`audit-workflow-probes-20261202` (`br-bitter-unit-b5bnei6m`), database
`tindio_r6_recovery`. Production, recovery and retained branches were not used or
modified. Existing CLI credentials remained in process and were not printed.

The target was a new task-labeled PostgreSQL 18 container on loopback port 15434,
database `tindio_test_business_restore_20261204`. It used temporary RAM storage,
no host data mounts and generated local credentials. Its identity, label, port
and local TCP peer were validated before destructive local-only preparation.
The canonical schema through migration 0088 was installed there first. Every
business table and column definition matched the source inventory.

A native source transaction used REPEATABLE READ READ ONLY. Its exported snapshot
was supplied to pg_dump. A custom-format, data-only dump of the public/private
business schemas stayed in memory and was passed to pg_restore over stdin.
System CA trust and full hostname/certificate verification were enabled for the
source connection. Only the disposable target was emptied. Local import used
single-transaction/exit-on-error settings; triggers were disabled only during
that local restore. Owner and ACL restoration were deliberately excluded.

## Results and evidence boundary

| Check | Verified result |
| --- | --- |
| Business table and column inventories | Matched |
| Restored table row counts and all-row fingerprints | 133 tables matched |
| Sequence definition/state comparison | 11 matched |
| Foreign-key relationships checked | 419; zero orphan failures |
| Sales / receipts | 1,119 / 1,119 restored and matched |
| Payments / refunds | 1,120 / 5 restored and matched |
| Inventory movements | 1,139 restored and matched |
| Financial totals and inventory quantity | Matched; values retained only in ignored evidence |
| Movement quantity arithmetic | Zero errors |
| Source/hosted writes | Zero |
| Raw dump persisted to workspace | No |

The initial dump attempts stopped on missing container CA trust. The standard CA
package was installed only in that disposable container; certificate verification
was not disabled. The dump/import then completed, but strict post-restore array
comparison rejected database-dependent table-name ordering. A keyed diagnostic
found zero table or sequence differences. Deterministic table-key ordering fixed
that verifier error. Foreign-key verification also needed explicit text-array
casts for the Node driver's PostgreSQL name-array handling.

No second dump or restore was performed after successful import. The existing
restored target was reconciled against a fresh read-only source snapshot after
those verifier corrections. All-row/sequence equality and the 419 foreign-key
checks passed. The earlier failed post-restore attempt is retained as a failure,
not relabeled as a passing run. Original dump bytes/hash and import duration were
not retained; do not invent them or claim a measured recovery-time objective.

Ignored evidence and reproducible task tooling:

- `.audit/business-data-restore-evidence.json`
- `.audit/business-data-restore-comparison.json` (keyed diagnostic: zero differences)
- `.audit/business-data-restore-row-order-failure.json`
- `.audit/business-data-restore-summaries.json`
- `.audit/business-data-restore.mjs`
- `.audit/local-business-restore-environment.mjs`

The temporary container was stopped after evidence capture. Its original imported
rows and in-memory dump are not retained as a durable or off-site backup.

## Remaining Phase 2–3 acceptance

This is business-data recovery into a matching canonical local schema. It does
not certify a full-cluster backup, production restore, hosted PITR/branch cutover,
schema/role/ACL restoration, managed Auth, storage or runtime integrations. The
local identity adapter intentionally differs from managed Neon identity.

Remaining requirements:

1. Correct the managed identity blocker and verify actual migrated-account
   sign-in, business permissions and fresh onboarding.
2. Establish durable/portable/off-site business and identity backup retention
   and prove recovery without relying on this machine's DPAPI key material.
3. Rehearse the intended hosted recovery procedure on an explicitly authorized
   separate target, including provider roles/grants/RLS, identity links, sequences,
   financial/inventory reconciliation and unresolved transaction custody.
4. Validate affected application/integration behavior against that recovered
   candidate before any production recovery or source retirement decision.

The source project, original encrypted account export and retained branches
remain preserved. No identity campaign, financial transaction campaign, full
test suite, application build, commit, push or deployment was repeated here.
