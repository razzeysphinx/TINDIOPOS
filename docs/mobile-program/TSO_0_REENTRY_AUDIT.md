# TSO-0 — Re-entry audit and TSO-1 inputs

Status: **TSO-0 GATE PASS — SHIFT-RECOVERY BASELINE ISOLATED**
Date: **2026-10-29; gate closed 2026-10-30**
Starting commit: `580c805ec35d1e77efa7984509ca0c116a8eea73`
Resolved baseline commit: `8947c62`
Branch: `TINDIO-PREPRODUCTION`
Remote: `origin` → `https://github.com/razzeysphinx/TINDIOPOS`

## Authority and scope

Read the complete trusted-station handover and its Section 1 authorities: both
`AGENTS.md` files, the five UI-convergence documents, the mobile/Neon source of
truth, ADR-0001, the identity mapping plan, target architecture, and deferred
completion register. At intake, the downloaded handover and the untracked
repository copy had the same SHA-256 (the repository copy later had one extra
blank line at EOF removed for `git diff --check`):
`B59A4A12D30F41C7E6EDCA6C3B29797D1BA233A1BB7EDC2ED427BAB88089B39A`.

This slice made no database, API, Web, or Mobile implementation change. No
remote database, deployment, device, or production operation was run. Findings
below are source-based, not a live schema certification.

## Working-tree overlap check

The working tree matches the handover's dirty-tree warning: 18 modified tracked
files plus the handover, `scripts/mobile-register-recovery.test.mjs`, and
`src/app/_components/` untracked. Nothing was reset, staged, or committed.

The existing changes were an active shift-recovery slice. They add typed shift
open failure codes and next actions, distinguish a replayed open shift, refresh
ambiguous mobile state, and reorganize the Web shift surface. They touch the
same contracts, shift services, POS shells, mobile business context, and shift
routes that TSO operator/shift work will need. In particular, the open-shift
response and custody semantics were treated as unfrozen until this work was
reviewed. On 2026-10-30, the 20-file shift-recovery slice was committed
separately as `8947c62` after focused checks passed. The TSO handover and audit
were excluded from that commit, leaving no implementation overlap.

## Current identity and lifecycle

| Boundary | Observed implementation | TSO dependency |
| --- | --- | --- |
| Web POS request | `src/lib/auth/pos-v2-context.ts` verifies a bearer JWT, then calls `get_pos_bootstrap_core_v2`; `pos-v2-business-context.ts` requires an employee in the result. | Principal resolution must separate enrolling account from current operator. |
| Web pages/actions | POS pages and `src/features/shifts/actions.ts` use `requireBusinessContext()` and its account-linked employee/permissions. | Server actions and pages need the same operator policy as API requests. |
| Backend | Owned POS handlers load `get_pos_bootstrap_core_v2`; owned validators require `core.employee.id` in checkout, refunds, tickets, shifts, sync, receipts, and other paths. | Backend principal resolver and compatibility behavior must be designed before route edits. |
| Route coverage | 38 of 43 Web POS v2 route files call `getPosV2BusinessContext()` directly. The five remaining bootstrap/catalog/live/modifiers/reference routes use separate paths that still need principal review. | Inventory all 43 paired Web proxy/Backend boundaries during TSO-3. |
| Station | `public.pos_devices` already binds organization, store, register, secret, status, enrolling employee, and revocation. `src/features/devices/pos-device.ts` validates a browser device after account context. | Extend the existing device root; station must bootstrap before operator identity. |
| Web storage | `src/features/offline/offline-store.ts` stores `PosDeviceIdentity` in IndexedDB, including the device secret. | Browser key/secret protection and bounded grant storage need a threat review. |
| Mobile auth | `session-provider.tsx` restores/refeshes full account sessions and gates `/(app)` as online/offline/signed-out. | Routine launch needs a station-valid but operator-locked state. |
| Mobile station | `device-store.ts` generates a random device ID/secret and saves the identity in Expo SecureStore via `secure-storage.ts`. | Preserve enrollment and device credential across operator switching. |
| Mobile offline | `offline-authorization.ts` stores a 12-hour grant scoped to profile, employee, device, store, register, and shift; local clock rollback is checked. SQLite holds cache, outbox, checkout intents, receipts, and shift custody. | This is account/employee offline authorization, not an offline PIN verifier or operator grant. Preserve accepted work after expiry. |

## Database and attribution dependency matrix

Source: `database/baseline/0001_tindio_baseline.sql` and migrations through
`0019_mobile_a45_operational_alerts.sql`. No TSO access-policy, shared-PIN, or
operator-session table/field was found in the checked-in database source.

| Domain | Current employee dependency | TSO-1 decision required |
| --- | --- | --- |
| Sales and checkout | `sales.cashier_employee_id` is `NOT NULL`, tenant FK; cashier snapshot and checkout RPC use it. Trigger checks shift opener against cashier. | First-class shared operator attribution and exact custody rule before altering any column. |
| Payments and receipts | Payments link to sale; receipts link to sale and retain immutable snapshots. Receipt detail/report paths read cashier data. | Define shared display and additive snapshot/legacy behavior without rewriting history. |
| Refunds/exchanges | `refund_requests.actor_employee_id` and `refunds.refunded_by_employee_id` are `NOT NULL`; shift and manager approval paths reference humans. | Decide requester/approver attribution and shared-mode denial or step-up. |
| Shifts/cash | `shifts.opened_by_employee_id` and `cash_movements.employee_id` are `NOT NULL`; one-open-shift-per-employee unique index and one-open-register rules exist. Closing requires a human employee. | Resolve shared-drawer policy, shift ownership, operator switches, and open-shift recovery overlap. |
| Open tickets | `opened_by_employee_id` and `assigned_employee_id` are `NOT NULL`; ticket mutations use account-linked employee. | Define ownership and reassignment during lock/switch and shared mode. |
| Approvals | `approval_requests.requested_by_employee_id` is `NOT NULL`; approver is a separate employee; approval is operation-bound. | Retain identifiable manager approval, record requesting operator session. |
| PIN and attendance | Private `employee_pin_credentials` holds a hash and persistent attempt/lockout fields. Manager approval and attendance use 6–12 digit PINs. Attendance refers to a human employee. | Preserve these credentials; define routine unlock separately and prohibit shared attendance. |
| Device/sync/audit | Device enrollment records a human; sync telemetry carries employee ID; security audit and reports aggregate employee activity. | Attribute station actor, operator session, and manager separately; bound metric dimensions. |
| Reports/exports | Baseline reporting groups sales by `cashier_employee_id`; `src/features/reports/reporting.ts` expects `employee_id`. | Add shared operator group/filter and legacy compatibility without changing totals. |

The table above identifies schema constraints that block a fake shared employee
shortcut. TSO-1 must trace every FK, trigger, RPC, RLS policy, receipt mapper,
report, and export before TSO-2 makes employee fields nullable or adds views.

## Exact review map for the next slices

| Area | Existing files or boundaries to review first |
| --- | --- |
| Principal/auth | `packages/contracts/src/auth.ts`, `src/lib/auth/{dal,pos-v2-context,pos-v2-business-context}.ts`, `apps/backend/src/auth/`, `apps/backend/src/pos/*-{owned,runtime}.ts` |
| Station/PIN | `packages/contracts/src/{device,approval-control,attendance}.ts`, `src/features/devices/`, `src/features/approvals/`, `apps/mobile/src/features/device/`, private employee PIN functions in baseline SQL |
| Financial/custody | `database/baseline/0001_tindio_baseline.sql`, `database/migrations/0013`–`0019`, `packages/contracts/src/{pos-operations,shift-control}.ts`, `apps/backend/src/pos/{checkout,offline-checkout,refund,shift-control,open-ticket,sync-push}*`, `src/features/{checkout,shifts,reports,receipts}/` |
| Web launch/storage | `src/app/(pos)/`, `src/app/api/pos/v2/`, `src/features/pos/{pos-terminal,pos-v2-terminal-shell}.tsx`, `src/features/offline/offline-store.ts`, `src/features/devices/pos-device.ts` |
| Mobile launch/storage | `apps/mobile/app/{index,sign-in}.tsx`, `apps/mobile/app/(app)/{_layout,index,pos,shift}.tsx`, `apps/mobile/src/features/{session,business,device,offline}/`, `apps/mobile/src/lib/{secure-storage,tindio-api}.ts`, `apps/mobile/src/db/` |

The installed versions are Next.js `16.3.1` and Expo SDK `57`. The relevant
installed Next guides are `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`,
`01-app/03-api-reference/04-functions/cookies.md`, and the App Router proxy/auth
guides. Before Expo API edits, consult the matching Expo 57 documentation as
required by `apps/mobile/AGENTS.md`. No Expo API was changed in this slice.

## TSO-1 input and decision matrix

| Decision | Evidence/input TSO-1 must use | Status |
| --- | --- | --- |
| Principal/state machine | Four identities and 14 explicit states in handover Sections 3 and 9; current core assumes employee. | OPEN |
| Access-mode inheritance | Organization default, location override, strict enterprise prohibition. | OPEN |
| Capability matrix | Existing permissions plus shared low-risk profile and identifiable manager step-up. | OPEN |
| PIN and abuse policy | Existing 6–12 digit hashed PIN/5-attempt lockout; proposed 4–12 routine unlock, six-digit default. | OPEN |
| Shift/drawer custody | Existing one-open-per-employee index and shift recovery changes; whether multiple operators share one drawer. | OPEN |
| Lock/switch custody | Checkout intent, payment, approval, cart, outbox, and shift recovery behavior. | OPEN |
| Offline trust | Existing 12-hour account grant; proposed device-bound encrypted operator verifier with bounded expiry and persistent attempts. | OPEN |
| Attribution migration | Non-null employee fields, tenant FKs, RPCs, triggers, receipt snapshots, reporting, and exports above. | OPEN |
| Legacy client window | ADR/deferred register still requires owner decisions for supported-client window and production auth cutover. | OPEN |
| Product defaults | Handover Section 25 lists ten decisions (shift multiplicity, lock after sale, timeout, offline lifetime, shared customer search, discount threshold, shared shift control, biometrics, browsers, legacy window). | OPEN — do not encode defaults implicitly |

## Verification and gate

| Check | Result |
| --- | --- |
| Focused shift compatibility/owned and mobile recovery tests | **PASS**, 22/22 |
| `pnpm.cmd typecheck` | **PASS** |
| `pnpm.cmd mobile:typecheck` | **PASS** |
| `pnpm.cmd --dir apps/mobile lint` | **PASS**, 0 errors, 1 existing unused `_info` warning |
| `node scripts/shift-audit-report-check.mjs` | **PASS** |
| `git diff --check` | **PASS**; Git emitted line-ending conversion warnings only |
| Live DB migration replay, RLS adversarial tests, physical device | **NOT_RUN** in read-only TSO-0 audit |
| Shift-recovery follow-up | **PASS**, 32/32 focused ownership, compatibility, and recovery tests; contracts/backend typechecks; Web lint with 0 errors and 3 warnings |
| TSO-0 gate | **PASS** after separate shift-recovery commit `8947c62`; no unresolved implementation overlap or unknown targeted baseline failure |

Next smallest safe slice: TSO-1 product contract and threat model. Close the
explicit product decisions before starting TSO-2 schema or unlock UI.
