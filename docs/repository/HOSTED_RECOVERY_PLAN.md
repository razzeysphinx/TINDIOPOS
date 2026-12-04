# Phase 2 hosted recovery preflight and proposed drill

**Current result:** the owner later approved the named audit-branch retirement;
capacity was freed and the replacement branch passed its scoped comparison.
See [hosted recovery evidence](HOSTED_RECOVERY_EVIDENCE.md). The text below retains
the preflight, rejected requests, backup and approval boundary as historical
records; its earlier pending/blocked statements are superseded by that evidence.

Updated 2026-12-04. **Owner-authorized creation rejected by branch quota;
hosted drill not executed.**

The approved attempt to create `audit-hosted-recovery-20261204` from
`br-bitter-unit-b5bnei6m`, with 0.25 CU, 300-second auto-suspend and 24-hour expiry,
returned **HTTP 422: branches limit exceeded**. A fresh branch listing confirmed
ten branches and no target with that name. No compute/password change, reset,
deletion or billing change followed. The operation stopped as the approved plan
required. Evidence: `.audit/hosted-recovery-create-outcome.json` and
`.audit/hosted-recovery-create.log`.

This quota is a separate Phase 2 blocker from identity reliability. Resolving it
requires an owner decision that makes a branch slot available or permits a
different recovery environment. No specific branch deletion, existing-target
overwrite or paid plan change is authorized by the creation approval. Once the
capacity condition changes, resume the same scoped drill without repeating local
restore or application correctness campaigns.

## Established configuration

- Project: `divine-sound-41148108`, PostgreSQL 18, aws-us-east-2.
- Configured history retention: 21,600 seconds (six hours). This is the rolling
  point-in-time history window, not a statement that existing branches expire in
  six hours. [Official instant-restore documentation](https://neon.com/docs/postgres/backup-restore/branch-restore).
- Ten branches are listed; the project owner record reports a ten-branch limit.
  The authorized creation request confirmed the limit with HTTP 422.
  No branch has been deleted or reset to make room. Current official
  [Free plan description](https://neon.com/blog/neon-free-plan-1-gb-per-project)
  also lists ten branches per project and a six-hour restore window.
- `audit-recovery-20261202` (`br-patient-sea-b5kr2cvr`) remains present at its
  recorded parent point `2026-12-02T12:51:51Z`, with no compute endpoints. It is
  an older retained checkpoint, not verified recovery of the current candidate.
  Its persistence does not make it an independent off-site backup.
- The three owner-deferred branches and `pre-neon-retirement-20261203` remain
  unchanged. No compute was created for them and no credentials were reset.
- The existing migration replay branch has a 0.25-CU endpoint. It has not been
  designated as disposable for this drill; its existing data is not overwritten.

## Current approved isolated source inventory

Source: `audit-workflow-probes-20261202` (`br-bitter-unit-b5bnei6m`).

| Metadata check | Read-only result |
| --- | ---: |
| Public business tables | 104 |
| Public tables without RLS enabled | 0 |
| Business-schema policies | 149 |
| Invalid indexes | 0 |
| Unvalidated constraints | 0 |
| SECURITY DEFINER functions | 543 |
| Definers lacking any fixed search_path setting | 0 |
| Application identity links | 22 |
| Managed Auth schema | Present |

These are inventories, not proof that every policy, grant or search-path value
is correct. Managed Auth schema presence does not prove recovered sign-in.
Evidence: `.audit/hosted-recovery-preflight.json`.

## Concrete proposed target and scope

Subject to explicit owner authorization:

1. Attempt to create **`audit-hosted-recovery-20261204`** in this project from
   **`br-bitter-unit-b5bnei6m`** at a recorded recovery point inside the available
   history window. It must be non-default and separate from the source.
2. Use minimum 0.25-CU compute with a five-minute auto-suspend setting and a
   24-hour branch expiry, subject to provider support. Record settings and actual
   capacity response. This uses project storage/compute allowance and may incur
   charges if the plan permits billable overage. Do not upgrade the plan.
3. Give the recovered branch's `tindio_r6_recovery_owner` role a new generated
   password, retained only in process. No source/production/retained role changes.
4. Verify recovered schema/objects, owners/grants, RLS/policies, business table
   fingerprints, sequence states, identity-link/account counts and unresolved
   transaction-custody records against the captured source evidence. Use
   read-only transactions; no synthetic sales or schema changes are needed.
5. Record recovery point, timings, discrepancies and limitations. Managed Auth
   endpoint/session/redirect behavior and original identity initialization remain
   separate acceptance conditions; do not certify them from schema copying.

If branch capacity, credentials, expiry/settings or metadata preservation fail,
stop and report the exact blocker. **Do not delete/reset any existing branch,
change billing, extend retention, enable Auth/Data API, repoint an application or
perform production cutover automatically.** Existing local restore evidence is
reused; no repeat of the 81-file SQL campaign or browser inventory suite.

The provider restore mechanism can itself create additional backup branches;
[its documented branch/storage impact](https://neon.com/docs/postgres/backup-restore/branch-restore#billing-considerations)
must be accounted for before choosing a reset of an existing branch. Resetting
an existing target is not assumed to solve the branch-capacity constraint.

## Durable/off-site recovery gap

### Capacity remedy prepared — migration replay branch

Retirement candidate: **`audit-migration-replay-20261202`
(`br-holy-hill-b5u3geqe`)**, a non-default, non-protected audit branch. It is not
one of the three owner-deferred branches or the preserved pre-retirement branch.
Current workspace references to its ID/name/endpoint were found only in audit
records, not application/deployment source configuration. An instantaneous SQL
session inventory found zero other client sessions; this cannot rule out external
or future clients. Its data is not empty: 1,115 sales, 1,115 payments, ten profiles
and twelve application identity links were observed.

Before proposing deletion, a read-only consistent snapshot was captured with
schema/data/ACLs for `public`, `private` and `neon_auth`, plus branch metadata,
password-free role attributes and all-table fingerprints. The custom PostgreSQL
archive contains table-data entries for all **142 expected tables** (133 business
and nine managed-Auth tables). Its archive TOC was parsed successfully; source
fingerprints remained equal within the source snapshot. The envelope was
encrypted with Windows current-user DPAPI and the saved file was decrypted and
compared byte-for-byte by digest, without writing plaintext archive files.

- Encrypted file: `.audit/migration-replay-retirement-20261204.dpapi`
- Evidence: `.audit/migration-replay-retirement-backup-evidence.json`
- Archive bytes: 4,106,699
- Archive SHA-256: `7ba402608b2d4d4c513a4e93c7d373c6e0712e0cb6d6780057b06c35cf3d319f`
- Encrypted-file SHA-256: `55251881f86691379d2a7d384f3c054f9d579de1c2c59b165074da13a348c640`

The first capture attempt failed archive validation and was not saved as a usable
backup. The corrected capture used deterministic fingerprint ordering and
explicit 142-table coverage checks. Its successful archive/decryption evidence
does not retroactively turn the failed attempt into a pass.

**Limits:** this archive has not been restored as a working managed Auth service;
external provider settings, role password secrets, endpoint behavior and recovery
on a different Windows account/machine are not certified. It is local, not
off-site. Retiring the branch removes that hosted audit environment and its
endpoint; historic evidence remains and encrypted schema/data is preserved, but
there is no claim of a fully rehearsed service rollback.

**Pending explicit authorization:** delete only `br-holy-hill-b5u3geqe` to free one
slot, then resume the already authorized creation of
`audit-hosted-recovery-20261204` from `br-bitter-unit-b5bnei6m` with the approved
compute/expiry/password settings. Verify the backup digest and target identity
again immediately before any deletion. Do not cascade-delete descendants or
delete any other branch if capacity remains blocked. Production, the workflow
source, three deferred branches and the pre-retirement checkpoint remain unchanged.

No deletion or reset has been performed. General instructions to proceed with
recovery or create a new branch do not authorize deleting this existing branch.

The retained legacy account export is Windows current-user DPAPI protected. It
remains dependent on that account's key material. The successful local business
dump was held in memory and discarded. Neither establishes a portable independent
backup. An owner-approved storage destination, access control, encryption/key
custody and retention decision are needed before exporting sensitive business or
identity data outside this workstation. No such external upload is authorized
by this plan.

Phase 2 stays open. This preflight neither fixes identity nor performs the drill.
