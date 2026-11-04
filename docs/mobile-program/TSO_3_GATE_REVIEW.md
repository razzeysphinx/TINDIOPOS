# TSO-3 backend API gate review

Status: **PASS for the TSO-3 backend API gate** (2026-11-04).
Source of truth: `TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`,
section 20, TSO-3. This decision does not enable production station access,
offline unlock, Web or Android operator UX, or additional POS mutations.

| Handover requirement | Evidence |
| --- | --- |
| Framework-neutral contracts and stable errors | `packages/contracts/src/station-operator.ts`, station checkout/receipt contracts, owned contract tests |
| Bootstrap and eligible-operator API | `0024_tso_station_discovery.sql`; live discovery proof returned 200 and rejected wrong organization, device, and secret with 403 |
| Individual and shared PIN unlock | `0025_tso_online_pin_unlock.sql`; rollback SQL probe and scoped live API cash proof passed for both modes |
| Signed grant, refresh, lock, revoke, principal resolver | `station-grant.ts`, `station-principal.ts`, `station-authorize.ts`, lifecycle RPCs, owned tests and rollback SQL probe |
| Current permission and policy versions | Lifecycle SQL probe and owned tests rejected changed versions; transaction RPC repeats validation under locks |
| Audit/telemetry hooks | `0023_tso_access_audit_events.sql` records bounded unlock, failure, lock, revoke, and policy events without PINs or secrets; SQL probe checked events |
| Honest attribution | Live cash proof recorded the real employee for individual sales, null employee for shared sales, and matching operator sessions on sale, payment, receipt, and stock rows; account report/receipt proof preserved labels and totals |
| API gate: enroll/validate, unlock each mode, reject wrong scope, preserve attribution without UI | `apps/backend/scripts/station-unified-gate-live-proof.mjs` passed on `br-rapid-waterfall-b5q0zbv4` after migrations `0020`–`0032`. It ran account enrollment, station bootstrap, wrong-organization rejection, both unlocks, and both attributed cash sales in one rollback-only API sequence. |

The unified sequence used a synthetic account claim in the backend test adapter
and a direct database owner connection for station calls so all fixtures could
be rolled back in one transaction. Separate earlier live proofs exercised a
real Supabase Auth JWT for account enrollment and the restricted station role
for station discovery, unlock, and checkout. The new branch's station role can
execute the checkout function and cannot insert directly into `sales`.

The branch has zero remaining proof organizations, devices, and sales after the
unified test. It expires 2026-11-05 15:00 UTC. The canonical production branch
was not modified by this gate run; migrations `0020`–`0032` exist only on the
temporary proof branch. The later pay-in migration `0033` remains unapplied and
uncertified. Protected mutation coverage, manager step-up, UI work, physical
Android offline unlock, and rollout belong to later campaign gates.
