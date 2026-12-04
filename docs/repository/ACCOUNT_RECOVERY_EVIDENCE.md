# Phase 2 account-data recovery evidence

Recorded 2026-12-04 (Asia/Shanghai). **Archive round-trip verified; account/service
and complete business-database recovery acceptance remain open.**

## What was actually verified

The retained encrypted two-account export was decoded in memory under the same
Windows account that created it. Its file digest still matches the capture record:
`9880abe0ebf08b29b298d0298dff43ffecce5bfd3c9205ff2bcce274dafa83a5`.

A new task-labeled PostgreSQL 18 container used loopback port 15433, temporary RAM
storage and no host data mounts. The export was passed through stdin, not command
arguments or a plaintext file. It was loaded into a source archive, exported in
memory, then restored into a separate archive schema. These were JSONB archive
tables with user-ID uniqueness and identity-to-user foreign keys, not a recreation
of the original authentication provider's operational schema.

| Check | Result |
| --- | --- |
| Users / identities restored | 2 / 2 |
| All exported user/identity fields preserved | Canonical record digest equal before/archive/export/restore |
| Password-hash fields | Present and preserved as part of the exact record comparison; never displayed |
| Identity relationships | No orphan identities |
| Duplicate-user control | Rejected with SQLSTATE 23505 |
| Orphan-identity control | Rejected with SQLSTATE 23503 |
| Failed control transactions | Rolled back; restored records still matched afterward |
| Hosted or production writes | Zero |
| Plaintext backup files written | Zero |

The canonical record digest is
`c3f181337f6424b9ff9e2ab5d073bc83c986b83c75da031182aa186c7719e727`.
Only metadata/counts/field names and opaque digests were emitted. The original
encrypted backup was not modified. The temporary container was stopped after the
rehearsal; no provider infrastructure or application runtime was restored.

Evidence is retained under ignored `.audit/`:
`account-backup-restore-evidence.json`, `account-backup-restore.mjs` and
`run-account-backup-restore.ps1`. The verifier validates task label, loopback peer
configuration and disposable database name, uses parameterized inserts and
suppresses raw account/driver/assertion diagnostics on failure.

The rehearsal harness first needed corrections for Windows PowerShell input
encoding and the UTF-8 BOM in saved metadata. Those were harness/format issues;
no earlier failed attempt is recorded as a successful restoration.

## What this does not establish

- Restoring a working source Auth service, provider schema, sessions or service
  configuration. The export contains account/identity data, not a full service
  backup.
- Password compatibility or operational sign-in through Neon Auth. Preserving
  an original password hash does not prove a different provider can use it.
- Current access to both migrated accounts and their original business roles.
- A full business-database restore, point-in-time recovery or production cutover.
- Recovery on another Windows account/machine. DPAPI current-user encryption
  remains dependent on the original account's key material; no portable recovery
  copy or independent off-site backup was created.

Keep the source project and encrypted backup preserved. This result does not
authorize source deletion or close Phase 3 migration acceptance.

## Next acceptance conditions

1. Provider-supported identity correction and reliable current-release account
   sign-in/authorization proof. Do not reset real account passwords as a test.
2. Full business-database restoration into a specifically authorized separate
   target, with financial/inventory fingerprints, relationships, sequences,
   roles/policies and unresolved transaction custody reconciled.
3. A complete source-Auth recovery strategy or independently verified migration
   that safely retires that dependency; separately establish portable/off-site
   backup recovery and retention before destructive retirement.

The provider follow-up was checked once during this task; the newest issue
comment remained our authorized submission. No identity reproduction, business
correctness suite or application build was rerun for the archive rehearsal.
