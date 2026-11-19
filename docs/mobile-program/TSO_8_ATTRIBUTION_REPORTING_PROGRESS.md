# TSO-8 attribution and reporting progress

Source of truth: `TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`, TSO-8. This file records implementation status and does not weaken the gate.

## Slice 1 — canonical attribution resolver, 2026-11-19

- Added migration `0053_tso_operator_attribution_resolver.sql` with one private reporting resolver for receipts, sales, refunds, cash movements, shifts, audit history, and exports.
- The resolver produces explicit `INDIVIDUAL_OPERATOR`, `SHARED_LOCATION_OPERATOR`, `LEGACY_EMPLOYEE`, or `LEGACY_UNATTRIBUTED` attribution with `VERIFIED`, `LEGACY`, or `BROKEN` integrity.
- Verified shared sessions always return a null employee ID and a location label. Supplying an owner/employee fallback for a shared session produces `BROKEN` integrity and never attributes the activity to that employee.
- Individual sessions require exact session/employee/store correlation. Legacy rows remain readable without pretending that they had an operator session.
- The function is private and has no direct client, station, or human-role execution grant. Report functions must invoke it after their existing tenant/store/permission checks.
- Applied migration 0053 only to isolated branch `br-super-shape-b5eokdc7`; canonical Neon remains untouched.
- A rollback-only live Neon probe passed for verified individual, verified shared, shared-owner-conflict, legacy employee, and legacy unattributed records, with zero fixture leakage.

## Verification

- Resolver migration tests: **PASS**, 2 tests.
- Isolated Neon resolver probe: **PASS**.
- `git diff --check`: **PASS** (line-ending notices only).

## Slice 1 gate status

TSO-8 is **IN PROGRESS**. The canonical attribution semantics are implemented. Remaining work is to integrate the resolver into receipt detail/print, sales and refund reporting, cash and shift audit reporting, audit history, filters, exports, and end-to-end financial reconciliation across individual, shared, and legacy records.

## Slice 2 — receipt attribution and display, 2026-11-19

- Added migration `0054_tso_receipt_operator_attribution.sql` and applied it only to isolated branch `br-super-shape-b5eokdc7`; canonical Neon remains untouched.
- Account, station, and back-office receipt detail paths now expose a normalized `operator` / `operator_attribution` object from the Slice 1 resolver while preserving `cashierName` and `cashier_name_snapshot` for old clients.
- The public receipt functions retain their original authorization behavior and grants. Their pre-TSO-8 implementations are private, have no client execution grants, and are wrapped only to add attribution after successful authorization.
- Receipt print/detail surfaces now label the value as `Operator`; web and mobile receive the same kind, integrity, employee/session identifiers, and label.
- A live isolated-branch read proved historical receipts resolve as `LEGACY_EMPLOYEE` / `LEGACY` with their original cashier label. The branch currently has no retained shared or individual station sales, so those modes remain covered by the resolver proof and contract tests rather than existing branch data.

### Slice 2 verification

- Contracts, backend, mobile, and web typechecks: **PASS**.
- Owned receipt detail and station receipt tests: **PASS**, 13 tests.
- Receipt quick-view checks: **PASS**, 3 tests.
- TSO-8 receipt migration/contract/render tests: **PASS**, 3 tests.
- Isolated Neon permissions: authenticated users can execute only the account receipt wrapper; station API can execute only the station wrapper; private resolver and pre-TSO-8 functions have no direct execution grants.

## Gate status

TSO-8 remains **IN PROGRESS**. Receipt detail and print attribution are implemented. Remaining work is sales/refund reporting, cash and shift audit reporting, audit history, shared-vs-individual filters, exports, and final cross-mode financial reconciliation.

## Slice 3 — sales/refund reports and exports, 2026-11-19

- Added migration `0055_tso_sales_refund_operator_reporting.sql` and applied it only to isolated branch `br-super-shape-b5eokdc7`; canonical Neon remains untouched.
- The existing authorized reporting function remains the sole permission, store-scope, date-range, and financial-calculation boundary. A private wrapper enriches its completed snapshot without recalculating or changing summary totals.
- Sales and refund groups now expose canonical operator kind, attribution integrity, employee/location identity, label, and contributing session count.
- Added `refunds_by_operator` to the report contract and the security/accountability display. Sales and refund print tables now expose attribution mode and integrity.
- Employee/operator and security CSV exports include attribution kind, integrity, employee/location identifiers, and session counts. Legacy records remain explicit instead of being presented as verified station activity.
- Live isolated-branch reconciliation matched all retained source data exactly: **1,115 sales / 111,500 minor units** and **1 refund / 100 minor units**. All retained rows are correctly classified `LEGACY_EMPLOYEE / LEGACY`.
- An authenticated call through the existing public `get_reports_snapshot` boundary returned those same totals and enriched operator groups, proving the production authorization path invokes the wrapper correctly.
- Both private reporting functions have no direct authenticated or station execution grant; public report entry points retain their existing authorization boundary.

### Slice 3 verification

- Web typecheck: **PASS**.
- Business reports and print/export regression suite: **PASS**, 8 tests.
- TSO-8 sales/refund reporting tests: **PASS**, 3 tests.
- `git diff --check`: **PASS** (line-ending notices only).

## Current gate status

TSO-8 remains **IN PROGRESS**. Receipt, sales, and refund attribution are implemented. Remaining work is cash movement and shift reporting, audit-history attribution, shared-vs-individual filters, organization export compatibility, and final cross-mode financial reconciliation.

## Slice 4 — cash movement and shift attribution, 2026-11-19

- Added migration `0056_tso_cash_shift_operator_reporting.sql` and applied it only to isolated branch `br-super-shape-b5eokdc7`; canonical Neon remains untouched.
- The guarded shift-audit implementation remains the sole authentication, permission, store-scope, audit-visibility, and financial-calculation boundary. Its wrapper only attaches canonical attribution evidence.
- Shift reports now expose separate opening and closing operators, including mode, integrity, employee/session identifiers, and stable labels.
- Every cash-movement row now carries the same canonical operator object while retaining the historical `employee` field for compatibility.
- Shift lifecycle entries carry their opening/closing operator evidence, and the report UI shows mode and integrity for the drawer lifecycle and each cash movement.
- An authenticated isolated-branch call proved a retained closed shift resolves both operators as `LEGACY_EMPLOYEE / LEGACY` while preserving expected cash **200,000**, counted cash **200,000**, and difference **0**.
- A fixed-ID synthetic pay-in proved the cash-movement operator payload. The cash movement and its exact generated audit event were removed with explicit approval; both scopes were verified at zero remaining rows.

### Slice 4 verification

- Web typecheck: **PASS**.
- Existing shift-audit navigation/data/security regression: **PASS**.
- TSO-8 cash/shift reporting tests: **PASS**, 3 tests.
- Canonical branch migration check: **PASS** (migration 0056 absent).

## Current gate status

TSO-8 remains **IN PROGRESS**. Receipt, sales, refund, cash-movement, and shift attribution are implemented. Remaining work is audit-history attribution, shared-vs-individual filters, organization export compatibility, and final cross-mode financial reconciliation.

## Slice 5 — audit history and operator filters, 2026-11-19

- Added migration `0057_tso_audit_operator_history.sql` and applied it only to isolated branch `br-super-shape-b5eokdc7`; canonical Neon remains untouched.
- Security audit history now loads through a guarded RPC instead of a direct table query. The RPC enforces `audit.view`, store scope, bounded results, and least-privilege execution grants.
- Station access history has a versioned v2 reader that retains cursor pagination and adds the same canonical operator payload.
- Both audit surfaces support explicit individual, shared-location, legacy-employee, and legacy-unattributed filtering; invalid modes fail closed.
- Web response schemas validate mode, integrity, identifiers, and labels before rendering. Audit rows display the stable operator label plus mode and integrity.
- An authenticated isolated-branch proof returned mixed `LEGACY_EMPLOYEE` and `LEGACY_UNATTRIBUTED` security events. The `LEGACY_EMPLOYEE` filter returned only matching records; station access history correctly returned an empty bounded result for the retained organization.

### Slice 5 verification

- Web typecheck: **PASS**.
- Business reporting regression: **PASS**, 4 tests.
- TSO-8 audit-history tests: **PASS**, 3 tests.
- Broader Phase 7 security suite: **10/11 PASS**; its only failure is a pre-existing POS-shell source assertion expecting `PosV2TerminalShell` instead of the current TSO-5 `PosEntry` entry point, unrelated to this slice.

## Slice 6 — report filtering, export compatibility, and closure, 2026-11-19

- Business Reports now accept the same four canonical operator modes and apply them only to `sales_by_employee` and `refunds_by_operator`. Headline sales, refund, tax, discount, transaction, profit, inventory, customer, payment, and security totals remain complete and unchanged.
- Report navigation, print views, and CSV export queries retain the operator-mode selection. The filter is visibly labeled `Operator breakdown` and explicitly states that headline totals remain unchanged.
- Added migration `0058_tso_organization_export_attribution.sql` and applied it only to isolated branch `br-super-shape-b5eokdc7`; canonical Neon remains untouched.
- Owner/admin organization exports now retain the non-secret attribution graph: POS devices, access policies, shared permission profiles, operator sessions, immutable access events, shifts, cash movements, and audit logs. Existing sales, refunds, and inventory movements already carry their operator-session references.
- PIN credential hashes and offline unlock grants are deliberately excluded from the organization export. The export page function still requires the existing unexpired, profile-bound export session and organization-export authorization; only `tindio_authenticated` and the database owner can execute it.
- An unauthenticated live call failed closed with SQLSTATE `42501`, confirming the inherited profile/session boundary remains active.
- Live isolated-branch cross-mode replay reconciled exactly: individual verified **101**, shared-location verified **202**, and legacy employee **303**, for both source and attributed totals of **606**. The shared row had a null employee ID and therefore was not attributed to the enrolling owner.
- The replay ran inside a deliberately rolled-back database subtransaction. Final verification found zero retained proof sales, sessions, policies, profiles, shared-mode controls, or access events.
- Migration 0058 is absent from canonical branch `br-snowy-heart-b5nf6q3n`.

### Slice 6 verification

- Web typecheck: **PASS**.
- TSO-8 attribution/report/export suite: **PASS**, 16 tests.
- Isolated Neon migration/ACL/secret-exclusion checks: **PASS**.
- Cross-mode financial replay and zero-leak verification: **PASS**.
- `git diff --check`: **PASS** (line-ending notices only).

## Final gate status

TSO-8 is **COMPLETE on the isolated proof branch**. Every deliverable in the source-of-truth TSO-8 gate is covered: receipt/operator display; sales, refund, cash, shift, and audit reporting; shared-versus-individual filters; legacy compatibility; exact financial reconciliation; export correctness; and proof that shared activity is not attributed to the enrolling owner.

Canonical Neon remains unchanged. Promotion to canonical is a separate controlled release action and is not implied by this certification.
