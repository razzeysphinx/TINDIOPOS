# TSO-2 — database foundation progress

Status: **PARTIAL — migration prepared, replay gate open** (2026-10-30).

## Scope delivered

`database/migrations/0020_tso_access_foundation.sql` is the next append-only
canonical migration. It adds organization and store access policies, explicit
shared permission profiles, a private shared PIN credential row per store,
operator sessions, private access-event storage, and nullable operator-session
references on sales, shifts, cash movements, tickets, approvals, refunds,
inventory movements, and audit logs. Tenant keys are composite; financial
records with store/register columns use a four-column session reference. A
session insert checks the current active device binding, register store, policy
scope, access mode, and policy version. This keeps historical sessions after a
later audited device rebind.

All five new tables have RLS enabled, no policies, and explicit revocation of
direct access from application roles. The trigger function is private and its
direct execution is revoked. No new API/RPC is exposed, no policy row is seeded,
and existing employee-backed POS behavior remains in force.

The migration does **not** relax existing `NOT NULL` employee attribution,
create a synthetic shared employee, or alter immutable receipt snapshots. It
does not itself enable shared checkout. The shared profile's permission array is
storage only; TSO-3 must validate an explicit capability allowlist before use.

## Compatibility and remaining implementation

- Old writes leave all new nullable attribution fields null. Legacy readers
  continue to use existing employee IDs and snapshots.
- TSO-3 must use a server-owned principal resolver to issue sessions, enforce
  policy ceilings and shared profile capabilities, and write bounded access
  events. It must populate operator-session attribution for each owned mutation.
- Shared transaction writes still need new RPC logic, reporting, receipt
  display, approval custody, and tested relaxation of relevant legacy employee
  columns in later append-only migrations. Until then, shared mode remains
  unavailable for financial operations.
- `pos_access_events` is private audit storage, not yet an event-producing
  pipeline. Event insertion must be append-only through owned functions.
- Offline unlock after reboot remains a certification requirement for supported
  Android stations, with trusted time and physical tests in TSO-7/9. This
  migration makes no device-certification claim.

## Verification and gate

Static canonical install checks and whitespace checks can run without a
database. A clean replay of baseline plus `0002`–`0020`, RLS role probes,
cross-tenant/store adversarial inserts, legacy read/write tests, and rollback
rehearsal still require an identified disposable PostgreSQL target. No remote
database mutation is authorized by this report. The TSO-2 gate remains open
until those checks pass and the remaining server-owned write paths are staged.

## Rollback plan

Before any deployment, rehearse this migration on an isolated database branch
with an immutable snapshot. If it fails before commit, the transaction rolls
back. Once deployed, prefer forward repair in a new numbered migration because
the new session/event rows may be audit evidence. Only on a verified empty or
disposable branch may a full reset and canonical reinstall be used. Never drop
historical operator sessions or access events to recover production traffic.
