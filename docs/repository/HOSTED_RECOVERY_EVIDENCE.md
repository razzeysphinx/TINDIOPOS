# Phase 2 hosted branch recovery verification

Recorded 2026-12-04 (Asia/Shanghai). **Approved hosted branch creation and
read-only preservation verification passed. Identity/account runtime acceptance
remains open.**

## Authorized changes

The owner explicitly authorized retirement of
`audit-migration-replay-20261202` (`br-holy-hill-b5u3geqe`) after its encrypted
142-table schema/data archive was saved and archive/decryption checks passed.
Immediately before deletion, the saved-file checksum, exact branch name/ID,
non-default/unprotected state and absence of child branches were verified.
Only that branch was deleted. Its encrypted archive and historical evidence remain.
Archive validation does not certify a restored working managed Auth service.

The owner-authorized replacement was created as:

| Setting | Verified value |
| --- | --- |
| Project | `divine-sound-41148108` |
| Source | `audit-workflow-probes-20261202`, `br-bitter-unit-b5bnei6m` |
| Recovery branch | `audit-hosted-recovery-20261204`, `br-sweet-queen-b5xlphgo` |
| Recovery compute | `ep-still-water-b5j56kn2` |
| Compute size | 0.25 CU minimum and maximum |
| Parent recovery LSN | `0/ABF36C0` |
| Parent timestamp | 2026-12-04 13:13:00 Asia/Shanghai |
| Created | 2026-12-04 13:32:32 Asia/Shanghai |
| Automatic expiry | **2026-12-05 13:32:30 Asia/Shanghai** |
| Default branch | False |
| Database role | `tindio_r6_recovery_owner`, fresh target-only password |

After quota was freed, an explicit 300-second suspension override was rejected
with HTTP 412 because the Free plan does not permit overriding that setting.
No target was created by that failed request. The successful request used
`suspend_timeout_seconds=0`, meaning provider default. The
[official scale-to-zero guide](https://neon.com/docs/introduction/scale-to-zero)
documents a fixed five-minute inactivity policy on Free plans. This retains the
approved five-minute behavior without a billing upgrade or project setting change.
This was a configuration correction, not a retry of a business mutation.

The target's role password was reset through the provider and confirmed different
from the source password in process. Neither password nor its hash was written
to the evidence. No application was repointed to the recovery endpoint.

## Read-only comparison results

Source and recovery used independent REPEATABLE READ READ ONLY transactions with
UTC formatting. Deterministic object ordering and catalog digests were compared.

| Object group | Source and recovery objects | Result |
| --- | ---: | --- |
| Tables, owners, ACLs and RLS flags | 142 | Matched |
| Columns, types, nullability and defaults | 1,522 | Matched |
| Table constraints and validation state | 2,380 | Matched |
| Index definitions and validity | 499 | Matched |
| Function bodies, owner, ACL and security settings | 643 | Matched |
| RLS policy expressions and role references | 149 | Matched |
| User trigger definitions and enabled state | 232 | Matched |
| Schema owners and ACLs | 3 | Matched |
| Role attributes/configuration, excluding passwords | 31 | Matched |
| Role memberships and options | 30 | Matched |
| Extension versions and schemas | 4 | Matched |
| All-row counts and fingerprints across business/managed-Auth tables | 142 tables | Matched |
| Sequence definitions, last values and is_called | 11 | Matched |

The table fingerprints include managed Auth data, application identity links and
business custody tables. Copying those records is not proof that login endpoints
and external integrations operate after recovery. The source snapshot's table
fingerprints were checked again within its transaction and remained equal.

Evidence: `.audit/hosted-recovery-verification.json` and
`.audit/verify-hosted-recovery.mjs`. Creation logs retain the initial quota and
suspend-setting failures separately from successful creation. The successful
comparison exited zero; no comparison category or table was silently excluded
to obtain that result. Database-role password inequality is an intentional
credential-isolation check rather than a catalog mismatch.

## Scope and remaining acceptance

This drill created a provider branch from the source head with a recorded parent
LSN/time. It did **not** rewind a damaged branch, restore an off-site archive,
restore production, test destructive corruption or switch application endpoints.
The local pg_dump/pg_restore rehearsal provides separate data-import evidence;
the hosted fork provides provider-side object/data preservation evidence. Their
results must not be described as a tested production PITR/cutover procedure.

Production, the workflow source, the three deferred branches and the preserved
pre-retirement checkpoint were unchanged. The only recovery-target mutation
after branch creation was its explicitly authorized database-password reset.
No synthetic transaction, schema/grant/policy modification, plan upgrade, full
test suite or application build was performed.

The temporary branch will expire automatically at the time above. The original
snapshot is older than that expiry and is not a long-term retention policy.
Phase 2 remains open for the supported identity correction and actual migrated
account access/onboarding. Portable/off-site backup policy and any production
recovery/cutover decisions remain explicitly unverified and separately scoped.
