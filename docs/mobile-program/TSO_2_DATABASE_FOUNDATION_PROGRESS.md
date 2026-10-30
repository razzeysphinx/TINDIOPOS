# TSO-2 — database foundation progress

Status: **PARTIAL — isolated incremental replay passed, full gate open**
(2026-10-30).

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
later audited device rebind. Follow-up migration
`0021_tso_attribution_scope_constraints.sql` closes a same-organization,
wrong-store attribution gap found during the first adversarial probe. It adds
scope constraints for nullable approval, audit, and refund-request paths;
binds access events to their session's store and device; and prevents rewriting
issued session identity or reversing a lock/revocation.
Migration `0022_tso_payment_receipt_attribution.sql` adds nullable session
references to payments, receipts, and refund payments. Its private trigger
checks each attributed child against the parent sale/refund location and keeps
an established non-null attribution from being rewritten.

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

User approval on 2026-10-30 authorized direct testing on the existing expiring
`phase-e2-auth-proof` branch (`br-spring-shape-b5qliuku`) of the
`TINDIO PHASE E AUTH PROOF TEMP 2026-10-24` project. Neon rejected a child
branch because this branch expires on 2026-10-31; it rejected a snapshot because
the branch is not a root. The branch contained canonical tables through `0019`
and zero business rows. The project main branch was not changed.

`0020`, `0021`, and `0022` each applied in one transaction on that proof branch. Catalog
probes found all five new tables, thirteen nullable operator-session attribution
columns, and four additional scope FKs from `0021`. All five new tables have
RLS enabled and no direct `authenticated` SELECT or `service_role` INSERT
privilege. Valid, properly scoped individual and shared sessions inserted
successfully; the shared session had no employee ID.

The checked-in `database/tests/tso_2_access_foundation_probe.sql` passed on the
proof branch. Its twelve negative probes rejected wrong device/store, stale
policy, cross-tenant device, wrong-store audit/access-event/refund attribution,
cross-tenant credential/profile references, and session identity mutation.
A legacy employee audit write with null operator session succeeded. A legacy
sale, payment, and receipt with null operator session also succeeded under an
open shift. Correctly scoped payment, receipt, and refund-payment rows accepted
an individual operator session; wrong-store sessions were rejected by the
financial scope trigger. Every
fixture ran inside a rollback transaction; organization, session, and access
event counts returned to zero afterward. Existing approval-request validation
rejected the attempted test before its new scope FK ran, so that FK was verified
from the catalog but not by an owned write-path probe.

The repository's canonical install static checks passed (5/5), and staged
whitespace checks passed. A **clean** baseline-plus-`0002`–`0021` install was not
run, nor were complete legacy sale/refund/shift **RPC** compatibility tests. TSO-2
remains open until those and the remaining server-owned write paths pass on a
fresh disposable target. This branch is proof evidence only, not a production
rollout target.

## Rollback plan

Before any deployment, rehearse this migration on an isolated database branch
with an immutable snapshot. If it fails before commit, the transaction rolls
back. Once deployed, prefer forward repair in a new numbered migration because
the new session/event rows may be audit evidence. Only on a verified empty or
disposable branch may a full reset and canonical reinstall be used. Never drop
historical operator sessions or access events to recover production traffic.
