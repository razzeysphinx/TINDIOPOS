# TSO-2 — database and RLS foundation

Status: **PASS — database foundation gate** (2026-10-30). This certifies the
additive schema and legacy compatibility on isolated Neon branches. It does
not enable operator unlock, shared checkout, or production rollout.

## Delivered schema

- `0020_tso_access_foundation.sql` adds organization/store access policies,
  explicit shared permission profiles, private shared PIN credential storage,
  operator sessions, private access-event storage, and nullable session
  attribution on sales, shifts, cash movements, tickets, approvals, refunds,
  inventory movements, and audit logs. Composite tenant/location references and
  an issuance trigger reject wrong station, store, register, mode, or policy
  version. Historical sessions survive a later audited device rebind.
- `0021_tso_attribution_scope_constraints.sql` closes the same-organization,
  wrong-store attribution gap found by the first adversarial probe. It adds
  scope checks for nullable approval, audit, and refund-request paths, binds
  access events to their session's store/device, and makes issued session
  identity and lock/revoke lifecycle append-oriented.
- `0022_tso_payment_receipt_attribution.sql` adds nullable session references
  to payments, receipts, and refund payments. A private trigger checks each
  attributed child against its parent sale/refund location and preserves
  established attribution.
- `0023_tso_access_audit_events.sql` records bounded policy, shared profile,
  shared credential, unlock, lock, and revoke events. It requires policy/profile
  version increments, prevents credential version rollback, and rejects event
  updates/deletes. No PIN, hash, token, or unrestricted metadata enters events.

All five new tables have RLS enabled, no direct application-role policies, and
explicitly revoked direct access. Private trigger functions have fixed empty
search paths and revoked direct execution. No policy row is seeded and no new
client RPC is exposed. Existing employee `NOT NULL` attribution and historical
receipt snapshots are unchanged. Shared financial writes remain unavailable.

## Replay and tests

The user approved an isolated replay target in the temporary Phase E Neon
project. The existing `phase-e2-auth-proof` branch first received `0020`–`0022`
and rollback-only adversarial tests. It expires on 2026-10-31. A separate fresh
branch, `tso2-canonical-replay-20261030` (`br-twilight-pond-b5h21qy5`), was
created from the project's empty `main` branch and expires on 2026-11-01.
Neon Auth and Data API prerequisites were provisioned on this fresh branch.
The project's `main` branch was not modified.

The fresh branch passed the repository's canonical order using the exact
checked-in SQL: Neon extension bootstrap, baseline `0001`, Neon role adapter,
all 22 forward migrations `0002`–`0023`, then Neon identity adapter. The
baseline ran as 3,045 parsed statements in one transaction; forward migrations
ran in numbered order. This is a clean SQL replay through `0023`. The local
Docker-backed `install-neon.mjs` executable was unavailable, so its static
installer checks and the equivalent MCP SQL sequence were used. Canonical
install static tests passed **5/5**.

`database/tests/tso_2_access_foundation_probe.sql` passed on the fresh branch.
It verifies tenant/store rejection, valid individual and employee-free shared
sessions, financial child scope, RLS/direct-grant boundaries, versioned policy
changes, bounded access events, and append-only event/session behavior. The
legacy employee audit path also worked. An approval-request validation trigger
rejected the attempted fixture before the new scope FK ran; the FK was verified
from the catalog, so that path still needs an owned TSO-3 write-path test.

`database/tests/tso_2_legacy_rpc_probe.sql` passed on the fresh branch. With a
simulated authenticated employee, the existing RPCs opened a shift, completed
a cash sale, replayed its idempotency key, refunded its item, replayed the
refund key, and closed the shift at an expected/count of zero. Sale, payment,
receipt, refund, refund payment, and closed shift retained real employee
attribution and null operator-session fields. Both probes used rollback
transactions; organization, sale, refund, and shift row counts returned to
zero. No fixture data was left behind.

## Remaining work and boundaries

TSO-3 must provide the server-owned principal resolver, PIN and grant flows,
explicit shared capability allowlist, policy ceilings, controlled access-event
calls for denied/failed operations, and authoritative write-path tests. Later
slices must migrate shared sale/refund/approval/shift custody and reports before
relaxing any legacy employee constraint. Offline unlock after reboot remains a
certification requirement for supported Android stations, with trusted-time
and physical-device proof in TSO-7/9.

## Rollback plan

If a migration fails before commit, its transaction rolls back. Rehearse future
changes on an isolated branch from an immutable parent state. After deployment,
repair with a new numbered migration because session and access-event rows are
audit evidence. A full reset and canonical reinstall is limited to a verified
empty or disposable branch. Production recovery must preserve historical
operator sessions, access events, receipts, and accepted financial work.
