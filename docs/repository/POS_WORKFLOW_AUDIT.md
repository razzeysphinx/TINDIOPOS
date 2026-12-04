# POS workflow audit

Checkpoint: 2026-12-03. Scope: sale, payment, receipt, inventory, refund and shift
finalization across Web, Backend, shared contracts, SQL and Mobile.
Status: **PARTIAL - refund repairs verified in isolation; integrated release verification remains open.**

This is a source trace and focused regression record. The refund continuation
below executed synthetic SQL on an isolated Neon branch, with schema and row
changes rolled back. No production, browser or physical-terminal acceptance is
claimed.
The current master checklist remains in `SYSTEM_AUDIT_HANDOVER.md`.

## Ownership and custody

| Boundary | Owning implementation | Observation |
| --- | --- | --- |
| Account checkout | `src/features/checkout/checkout-service.ts`, `packages/contracts/src/checkout.ts`, `apps/backend/src/pos/checkout-runtime.ts` | Shared request validation and RPC projection carry items, payment details, organization/device context and the original idempotency key. The runtime selects the approved-discount RPC when that contract is present. |
| Station cash checkout | `apps/backend/src/pos/station-cash-checkout-owned.ts`, `packages/contracts/src/station-checkout.ts` | Operator authorization precedes checkout. The response is checked against principal attribution, expected total, tender and change. Unconfirmed outcomes stay unconfirmed. |
| Sale/payment/stock commit | `database/migrations/0077_upx_station_workspace.sql` | The actor-aware advanced checkout checks the active shift, permissions and replay identity, calls the underlying sale authority, stores item/modifier snapshots, settles payments and sets sale discount/tax/loyalty totals. This source trace does not establish live transaction reconciliation. |
| Online intent recovery | `src/features/checkout/account-discount-custody.ts`, `apps/mobile/src/db/checkout-intents.ts` | Web approved-checkout custody retains the original request; Mobile has prepared/submitting/unknown/acknowledged/rejected intent states. Detailed crash/restart execution remains open. |
| Receipt-scoped refund | `apps/backend/src/pos/refund-owned.ts`, `apps/backend/src/pos/refund-compatibility.ts`, `src/features/receipts/service.ts` | Backend refund derives the sale identity from the receipt and projects the shared refund request. The current request contract permits whole refund quantities only. |
| Refund mutation | `database/migrations/0078_upx_station_support.sql` | Actor-aware refund binds its replay identity and checks remaining sold quantity. Its amount calculation is inconsistent with advanced checkout snapshots; see F2. |
| Shift finalization | `apps/mobile/src/features/shifts/prepare-shift-finalization.ts`, `shift-finalization-policy.ts`, `src/features/shifts/service.ts`, `apps/backend/src/pos/shift-control-compatibility.ts` | Mobile recovers intents, synchronizes, refreshes its checkpoint and checks unresolved/review custody before acquiring a finalization guard. Mobile close projects device/checkpoint/finalization identity. Multi-device closure still needs live proof. |

## Findings

### Concurrent verification and approved isolated deployment

The local environment blocker was resolved by locating the existing Docker Desktop
installation outside PATH. A separate PostgreSQL 18 container uses loopback port
15432, temporary storage, generated local-only credentials and no host data mounts.
It uses the existing CI pgTAP/plpgsql_check package recipe. The canonical clean
installation passed through migrations 0084-0086. Existing project containers were
not operated on, and no hosted database was used by these concurrency checks.

`pnpm test:db:refund-concurrency` now verifies five cases through public RPCs with
the existing authenticated-session/RLS fixture: weighted exact retry, competing
last quantity under different keys, changed payload under the same key, rollback
and retry after a failed payout, and points-only exact retry. A sale-row barrier
holds both workers while a separate short read-only transaction observes two
distinct waiting backend sessions. Assertions check exact refund/payment amounts,
single header/payment/movement effects, restored stock and one points restoration.
The new check passed and is included in CI.

All ten previously prepared business concurrency runners also passed. The first
batch exposed an undefined legacy `query` helper in the supplier-return fixture;
it now receives and awaits the existing guarded `local.scalar` connection. Its
three races passed afterward, and the five remaining runners passed individually.
No threshold or business assertion was weakened. The harness overlap/RLS/rollback
regression and four parameter-binding safety checks passed as well.

The owner then explicitly approved browser preparation on
`audit-workflow-probes-20261202` (`br-bitter-unit-b5bnei6m`). Migrations 0084-0086
were applied there in one transaction, with matching original financial-field
fingerprints before commit. Quantity fingerprints normalize numeric scale, and
new evidence columns are excluded from the comparison of pre-existing fields.
This supersedes the earlier statement that these candidates were wholly unapplied:
**they are applied on the isolated test branch and remain unapplied to production.**

Password signup, localhost access and `https://127.0.0.1:3100` were enabled only on
that approved branch. Chromium was already installed. A matching test-only TLS
pair was generated under ignored `.audit/tls`; no CA/system trust was installed.
Existing CLI credentials remain in-process. Production and retained branches were
unchanged. The browser preflight was corrected to use the database-specific Data
API management route and its four safety regressions passed.

The Web production build passed. The first browser attempt stopped at fixture
signup because the installed Neon adapter owns `customFetchImpl`, bypassing the
fixture's origin/cookie wrapper. The fixture now uses supported request/success
hooks and an absolute callback URL. TypeScript/lint passed. A later setup probe
found that this branch still had the pre-0083 legacy profile provisioner, which
created the legacy provider link while current Neon lookups expected a Neon link.
Migration 0083 and the checked-in Neon identity adapter were then installed on the
same approved test branch, again preserving original financial fields. The probe
subsequently resolved the expected profile three times, verified its Neon link and
successfully bootstrapped an isolated business. This was a missing test-branch
prerequisite, not evidence of an upstream JWT-context defect or a reason to relax
authorization. Fixture setup now checks profile resolution before business creation.
The suite is fail-fast; failed setup attempts did not execute their nineteen
remaining cases. Browser workflow acceptance remains open until a successful
rerun is recorded. These inventory cases
still do not certify the full Web/Mobile financial/hardware workflow.

### Weighted and loyalty continuation: candidates 0085 and 0086

On 2026-12-03 the owner selected **full-sale loyalty refunds first**. The current
candidate chain is migrations **0084 -> 0085 -> 0086**, all prepared and none
applied outside rollback-only verification. This continuation supersedes the
earlier open F3 and loyalty-restoration implementation status below.

Migration 0085 expands refund quantities to `numeric(14,3)` and preserves existing
integer rows. The shared contract, Web/Mobile selection, canonical quote, approval
resolver/validator, writer and receipt history now preserve three-decimal values.
A fractional original sale quantity must be returned in its full remaining
quantity; whole-unit partial returns remain supported. This policy uses the saved
sale quantity rather than a product's current configuration. Integer-valued sale
snapshots retain their existing whole-unit behavior; the schema does not retain
a separate historical weighted-product capability flag.

Migration 0086 allows a loyalty-funded sale to be fully returned only when every
original line is selected and no earlier refund exists. It verifies the saved
redemption against its points ledger and original payment. Inconsistent snapshots
fail closed. It restores exactly the original redeemed points through one positive
`REFUND_REDEMPTION_RESTORE` entry; the existing earned-point reversal is preserved.
The owner's policy deliberately excludes partial loyalty returns.

The existing single non-loyalty `refund_payments` row records only money returned.
New refund header fields record restored points/value and the original loyalty
payment identity. Thus full returned value equals the payment plus restored loyalty
value, including points-only returns with no payment row. Shift payment reporting
uses the original payment snapshot for the restored loyalty value; it does not
leave that value as net collected tender. No historical transactions are backfilled.

Web confirmation distinguishes refund payment from restored points. Points-only
returns and ordinary zero-value returns require no payment method/reference.
Mobile's saved-action/API contract also permits that null method. Receipt metadata,
Web/POS receipt mappings, Mobile history and Backend validation preserve the points
breakdown; a points-only return is not labeled an inventory-only return. The new
Web quote response requires migration 0086 before application release.

Focused isolated execution passed:

- Nine pricing scenarios, including a one-minor-unit/two-unit sale whose second
  return refunds zero without requiring a payout method.
- Four fractional sale quantities: `0.001`, `0.5`, `1.001` and `1.5`, through
  quote, approval validation, public refund, stock restoration, replay and history.
- Mixed-tender and points-only full returns, including a weighted line. Tests
  changed/disabled the current loyalty program/method, checked exact restored
  points and earned-point reversal, rejected partial returns and inconsistent
  headers, and verified points-only approval/refund with no ordinary payment method.
- Web and station/Mobile receipt read models retained the restoration metadata.
  A synthetic closed-shift fixture reconciled net sales and every payment-method
  net to zero. This checks report arithmetic, not the shift-close workflow.

The three preserved SQL probes are `refund_valuation_probe.sql`,
`weighted_refund_probe.sql` and `loyalty_refund_probe.sql` under `database/tests/`.
The local command was `node .audit/verify-refund-valuation.mjs --candidate
--weighted-candidate --loyalty-candidate --all`. Each probe loaded the candidate
chain into its own transaction and rolled back. Before/after financial, inventory,
refund, loyalty, function, constraint and column/type fingerprints matched on
`br-bitter-unit-b5bnei6m`. Isolated sequence reservations may advance. Production
and retained branches were untouched.

Four shared contract/policy checks and 31 Backend refund/receipt checks passed.
Five compatibility/ownership guards, Web/Mobile TypeScript, Backend build and
targeted ESLint passed. Scoped independent review identified payment-method,
receipt-mapping, shift-reporting and zero-value approval gaps; those findings were
corrected and the affected assertions passed. The reviewer did not independently
execute SQL. Browser/device interaction and simultaneous-request execution remain
open; this does not close the master directive's full Phase 11 or Phase 13.

Apply the schema chain before releasing its Web/Backend/Mobile consumers. Before
commit the migrations roll back atomically. After recording fractional returns or
restorations, retain their numeric quantities, evidence fields and ledger entries;
do not narrow quantities to integers or discard the restoration evidence as an
application rollback. Correct forward. Production application remains separate.

### Refund continuation: candidate migration 0084

The isolated branch `audit-workflow-probes-20261202` (`br-bitter-unit-b5bnei6m`)
reproduced the discount defect: a completed sale paid at 112 minor units refunded
125. Modifier checkout failed earlier than the source-derived refund example:
the advanced writer's separate base/modifier snapshots violate the existing
`sale_items_total_math` constraint. The examples in the original F2 trace below
describe formulas, rather than successful modifier transactions.

Candidate `database/migrations/0084_refund_paid_value_allocation.sql` now:

- Includes selected modifiers in the advanced writer's unit-price snapshot,
  matching the existing station convention and line-total constraint.
- Allocates the actual paid sale total across immutable line-total weights.
  Prefix rounding assigns every minor unit once. Cumulative quantity allocation
  subtracts money already refunded, including earlier legacy partial refunds.
- Preserves historical rows and exact replay outcomes, rejects excessive refunds,
  and retains actor, approval, active-shift, inventory and idempotency boundaries.
- Adds nullable `refund_items.valuation_basis_minor`. Historical rows keep their
  original unit-price constraint; new rows record the paid line allocation.
- Uses the same private valuation helper for approval thresholds and the new
  authenticated `quote_refund_sale_v1` RPC. The Web refund form fetches that quote
  and blocks confirmation while its current selection has no quote. It no longer
  promises a unit-price-only payout. Input/output and store/permission checks run
  on the server; asynchronous results are bound to the current selection.
- Preserves public RPC retries before fresh eligibility calculation: the sensitive-
  operation authorizer checks existing actor/payload-bound requests and uses their
  recorded payout for its unchanged approval/permission decision. This prevents a
  completed refund from failing replay merely because no quantity remains.
- Rejects new loyalty-funded refunds and loyalty payout methods. Points restoration
  remains unimplemented; returning their value as cash is not an accepted fallback.

`database/tests/refund_valuation_probe.sql` passed with the candidate loaded into
the same rollback-only transaction. Eight monetary scenarios cover modifiers,
discounts, exclusive/inclusive tax, partial rounding, legacy partial refunds,
already-allocated station lines and reverse-order multi-line returns. Assertions
also cover public/private exact replay and changed-payload rejection, excessive quantity rejection,
refund-payment equality, stock restoration without duplicate replay movements and
the two loyalty rejection paths. Approval, UI quote and actual payout agree. The
station approval preparation requires approval for a 140 taxed refund above a 130
threshold; the base price is 125. Actual public refund, checkout and approval paths
ran; only identity/session discovery used transaction-scoped fixture adapters.

Before/after fingerprints matched for sales, payments, inventory movements/levels,
refunds/items/payments/requests, loyalty transactions, changed/new SQL functions
and the refund column/constraint definitions. PostgreSQL sequence reservations can
advance on the isolated branch despite rollback. Production and retained branches
were untouched. The local runner/evidence are ignored `.audit/verify-refund-valuation.mjs`
and `.audit/refund-valuation-verification.json`; the SQL regression is preserved
in source. It requires the documented isolated fixture organization and must be
wrapped in `BEGIN` / `ROLLBACK` after loading the candidate on a disposable target.

Migration 0084 is **prepared, not applied**. It replaces private functions while
keeping their signatures and ACLs. The existing refund RPC shape is unchanged.
The Web quote requires migration 0084 first; release the corrected Web confirmation
with that schema before certifying refunds. Older clients' amount previews are not
certified by the SQL fix. No history backfill is required. Before commit, rollback
reverts its schema/functions atomically. After application, retain the additive
column and correct forward: dropping it or restoring the defective money formula
would discard valuation evidence or reintroduce incorrect refunds.

Web TypeScript and targeted ESLint passed. Browser interaction remains unexecuted.
Scoped independent review found no remaining blocker after the approval, display
and public-replay findings were corrected. It was read-only and did not rerun SQL.
Historical loyalty-funded public replay also passed using a synthetic recorded
refund; new loyalty-funded refunds remain rejected. This is not Phase 13's final
whole-system independent audit.

Remaining: simultaneous-request proof, fractional
returns across SQL/contracts/Web/Mobile, loyalty point restoration and approved
deployment. This is a partial G10 repair, not refund release certification.

### F1 — Valid fractional quantities rejected — FIXED IN SOURCE

Checkout and saved/split/moved ticket schemas used
`Number.isInteger(quantity * 1000)`. JavaScript represents `1.001 * 1000` slightly
below an integer, so a valid three-decimal quantity was rejected before SQL.
Mobile quantity normalization repeated the same check after rounding. It could
also return zero when a positive fractional entry rounded below the supported
minimum.

`isPosQuantity` in `packages/contracts/src/cart.ts` now owns the finite,
0.001–10,000, at-most-three-decimal rule. Account checkout, all three ticket
boundaries, station quantities and Mobile entry reuse it. Mobile retains its
existing rounding behavior and whole-only item restriction, and rejects rounded
zero. Price calculation and database money/stock records were not changed.

The regression failed before the fix for checkout `1.001` and Mobile `1.001`.
It passes afterward, including invalid precision/range cases. The fix requires
the normal application release process before it affects deployed clients.

### F2 — Refund value ignores advanced sale pricing — RELEASE BLOCKER

In migration 0077, `checkout_advanced_sale_v2_for_actor_v1` stores base price in
`sale_items.unit_price_minor` and modifier value separately in
`modifier_total_minor`. Its line amount includes both. Sale-level discount, tax
and loyalty values are recorded separately on the sale.

This is the original source finding. The prepared correction and executed SQL
evidence in the continuation above supersede its next-action status.

In migration 0078, `refund_sale_for_actor_v1` computes both refund line amount
and refund total from `original_item.unit_price_minor * selected_quantity`.
The inspected amount calculation does not allocate modifiers, discounts, tax or
redemption tender value to the refund. An existing
`reverse_loyalty_earnings_for_refund` trigger separately reverses earned points;
that protection must be preserved. Earned-point reversal does not resolve the
modifier/discount amount examples below.

Concrete source-derived examples, with one item and no other adjustments:

- Base price 10,000 minor units plus modifier 2,500: checkout line 12,500;
  the inspected refund formula produces 10,000.
- Base price 10,000 with a 10% sale discount: sale total 9,000;
  the inspected refund formula produces 10,000.

These are deterministic examples of the inspected formulas, not executed SQL
results or observations of merchant records. Historical aggregate reconciliation
does not close this gap for newly configured sales.

Next action: reproduce these cases on an isolated SQL target, include tax,
loyalty, multiple lines, prior partial refunds and concurrent replay, then prepare
a reviewed migration using immutable sale snapshots and deterministic allocation.
Prove cumulative refunds cannot exceed the original refundable value. Preserve
approval, attribution, stock-return and idempotency behavior. No refund migration
was applied or existing transaction history rewritten in this checkpoint.

### F3 — Fractional sale quantities cannot be fully refunded — OPEN

The shared refund schema and current actor-aware SQL require integer quantities.
Mobile floors the remaining quantity. A sold quantity of 0.5 therefore has no
representable refund, while 1.5 can leave an unrefundable fractional remainder.
This restriction was preserved by F1 rather than silently changing the financial
contract.

This triggered conditional Phase 1B research. Loyverse documents weight-based
sales and supports refunding the entire sold weight, while excluding partial-weight
refunds. TINDIO's integer-only refund path does not provide that full-weight return.
Sources: [weighted sales](https://help.loyverse.com/help/how-sell-items-weight),
[refund quantities and weighted returns](https://help.loyverse.com/help/how-issue-refund-loyverse-pos).
Reviewed 2026-12-03. No comparative claim about other product features is made.

Next action: define full/partial fractional return rules against original sale
snapshots, then cover validation, SQL, receipt detail, Mobile/Web entry, net refund
allocation and stock effects together. F2 must be resolved as part of that work.
The reference is behavioral evidence; no provider assets or code were copied.

## Mandatory scenario coverage

“Mapped” identifies an entry point. “Source reviewed” refers only to the boundaries
described above. Neither state is a live acceptance pass.

| Directive scenario | Owning entry point | Current evidence/gap |
| --- | --- | --- |
| Create business/store | `src/features/onboarding/service.ts` | Mapped. Current browser fixture bootstraps setup through RPC, so onboarding UI coverage remains open. |
| Create employee | `src/features/management/` | Mapped; current-release UI/API execution open. |
| Assign permissions | `src/features/management/`, Backend core context | Mapped; live actor/store restriction checks open. |
| Create Web product | `src/features/catalog/actions.ts` | Mapped; browser scenarios are discoverable but unexecuted. |
| Receive/adjust stock | `src/features/inventory/` | Mapped; local SQL and concurrency execution blocked by environment. |
| Synchronize product to Mobile | `apps/mobile/src/features/sync/` | Mapped; cross-platform live synchronization open. |
| Open shift | `apps/mobile/app/(app)/shift.tsx`, shared shift contracts | Source reviewed; compatibility checks passed, live custody acquisition open. |
| Complete sale | Web checkout service, Backend checkout owners | Source reviewed; F1 repaired, live sale still open. |
| Process payment | Shared checkout contract, actor-aware SQL checkout | Source reviewed; compatibility checks passed, real tender/replay outcomes open. |
| Generate receipt | Checkout result and receipt-scoped read/refund boundary | Source mapped; current persisted receipt verification open. |
| Verify stock movement | Actor-aware sale SQL, inventory reconciliation helper | Source mapped; current isolated transaction proof open. |
| Verify sales report | `src/features/reports/` | Mapped; reconcile report output to the same sale/refund set. |
| Process refund | Receipt-scoped Backend and actor-aware refund SQL | Source reviewed; F2/F3 block acceptance. |
| Verify refund financial/stock effects | Refund SQL and reconciliation | F2/F3 unresolved; live allocation, stock-return and replay proof required. |
| Close/reconcile shift | Mobile finalization preparation and shared close contracts | Source reviewed; compatibility checks passed, multi-device/live drawer reconciliation open. |
| Synchronize offline transactions | `apps/mobile/src/features/outbox/`, durable checkout intents | Mapped; targeted earlier safeguards exist, current end-to-end crash/replay proof open. |
| Verify store/employee restrictions | Backend context, operator authorization and SQL policies | Selected source guards reviewed; isolated negative-path execution remains required. |

## Original quantity-checkpoint verification

- Six quantity/Mobile editor checks passed after the reproduced failures were fixed.
- Twenty-nine Backend checkout/refund/shift compatibility checks passed after build.
- Web and Mobile TypeScript checks, Backend build and targeted ESLint passed.
- No full application suite, live SQL/browser sale/refund or production mutation ran.

Compatibility checks validate request/response behavior. They do not execute the
refund SQL formulas and therefore do not clear F2/F3. The next highest-priority
workflow task is refund allocation and weighted-return correction with isolated
transaction proof.

### Browser continuation - 2026-12-03

- Corrected generated opening/damage/count reason codes to uppercase, matching the existing input and database normalization. Added an explicit visible-form assertion before selecting an adjustment store; business assertions and timeouts remain intact.
- Current production build and TypeScript compilation passed. P14-BR-01 product/variant creation and Store A assignment passed in repeated browser runs.
- One P14-BR-02 run posted the reviewed opening adjustment of 15 units and verified `15 each` in Stock & Restock, then failed because its activity dialog showed the fallback `Adjustment reference` without a link. Another run reached the same quantity proof but did not display the expected movement on the immediate Activity load. Neither run certifies P14-BR-02. At that intermediate checkpoint: 1 passed, 1 failed, 18 not run.
- Read-only investigation confirmed that the synthetic movement joins its adjustment in the same organization. The fixture owner could read that adjustment directly and through the canonical reference RPC. A separate real-browser probe signed into the existing synthetic owner and verified the movement and clickable source document on three consecutive fresh page loads (1 focused test passed, 17.4 seconds). This probe is diagnostic evidence, not a replacement for the twenty-case acceptance run.
- An earlier fixture provisioning attempt returned SQLSTATE 42501; a separate canonical Auth/profile/business probe then passed, including three matching profile lookups. Fixture errors now classify the two known identity guards without exposing credentials. The inconsistent reads/provisioning are unresolved; no provider fault or UI root cause is established.
- The scoped read-only review found no concrete modal/source-map defect. Temporary client and server diagnostics were removed. Production, retained branches, existing merchant history and Git staging were unchanged.
- Next: isolate authenticated read-after-write visibility on the approved test branch, capture the exact failing response boundary, then resume the fail-fast browser run. Do not replace missing source assertions with fallback-text checks or certify unexecuted scenarios.

### Completed inventory browser gate - 2026-12-03

The final production-build Chromium run passed **all 20 scenarios, with zero retries, failures or skipped cases** in 8.3 minutes. Run ID: `51501368-8aaa-4d9a-8ec0-44ff721005e8`. The evidence materializer validated twenty unique PASS records from this same run and updated `docs/recovery/phase-14-manual-certification.md`. Raw machine results remain in ignored `test-results/phase-14-playwright-results.json` and `test-results/phase-14/browser-evidence.json`.

Coverage includes product/variant/store setup, opening and controlled adjustments, partial receipt duplicate submissions, count reconciliation after intervening movement, direct and request-backed transfers, supplier returns, production and made-to-order checkout/replay, replenishment, fractional purchase units, valuation/cost restrictions, source navigation, store and tenant isolation, failure safety, desktop routes, narrow-screen interaction and recovery guidance.

Focused investigation also passed 15 immediate Data API reads after five synthetic reason writes, a three-load existing-source browser probe, and a UI reason/one-unit adjustment followed by three immediate source-link checks. Earlier intermittent omissions and one identity provisioning error were not reproduced in these probes or the final twenty-case run. Their cause is not established; preserve this history if they recur. Temporary source diagnostics were removed, targeted fixture/spec ESLint passed, and whitespace checks passed.

This closes the current inventory-oriented browser gate only. Master Phase 11 remains open for the remaining SQL/catalog/function-lint/type checks and the mandatory cross-platform refund, offline replay and shift-close chain. The browser suite does not certify the new loyalty-refund UI/device workflow, physical Mobile/hardware behavior, restoration rehearsal, production deployment or an exact committed candidate. Production and the retained branches were unchanged.

### Local SQL and generated-contract verification - 2026-12-03

- The complete preserved SQL gate passed **79 files / 1,693 assertions** on the dedicated loopback PostgreSQL 18 fixture. PostgreSQL catalog checks passed: valid/ready indexes, validated constraints and 149 RLS policies. No hosted database was modified.
- Fixed local pgTAP setup: the runner now resolves the extensions schema and grants its usage to the three canonical local test roles. Test transactions still require BEGIN/ROLLBACK, loopback/database guards remain intact, and failed files now retain their names/TAP diagnostics while the final command remains nonzero.
- Updated seven active SQL tests for current contracts. Composite/catalog sale fixtures now have real same-store/cashier source sales and an open shift. Receipt/transfer assertions follow the public wrapper into its shared actor implementation. Kitchen tests verify the active canonical RPC authorization boundary instead of requiring retired provider infrastructure. The anonymous RPC allowlist includes the two intentionally public station discovery endpoints, with two new negative checks proving unbound device credentials are rejected under the anon role. The cashier refund denial test now uses an otherwise valid, unrefunded sale, so quantity validation cannot mask the permission check. Historical archived migrations were not edited.
- The catalog renderer now preserves SQL-only positional signatures as uncallable named RPC entries, supports defaulted unnamed inputs without widening empty arguments, retains JSON-object RPC typing, and keeps unknown PostgreSQL type guards. Named parameters retain SQL NULL semantics, including the null payout method required by loyalty-only refunds. Compiler regressions use the real Neon client and reject unknown RPCs and invalid primitive/argument types.
- Reviewed and adopted the first catalog-generated type refresh: three station tables, 62 RPCs and missing operator/refund evidence fields were added; no table, function or column names were removed. Added the matching null guard for actorless inventory movement display and removed the receipt service's obsolete reference-number cast. All four workspace typechecks passed (Web, contracts, Backend, Mobile). Renderer tests passed 3/3; real catalog and deliberate-invalid-function lint detector tests passed 2/2. Regeneration stability passed and restored identical original bytes. Targeted ESLint and inventory source-graph checks passed.
- **Static function lint is still FAIL:** 613 function/relation contexts yielded 17 error diagnostics across three generic triggers, zero unattached/unchecked contexts, and 126 warnings. Read-only independent review mapped the missing fields to branches guarded for different table row shapes. No runtime field-reference defect was found under current bindings, but that does not turn the static gate green. No suppression, threshold increase, relation-context removal, JSON workaround or product SQL change was introduced.
- Next: split the three generic trigger functions by compatible row shape while preserving each trigger's name, timing/events, security settings, permissions, SQLSTATEs and messages; verify those branches locally and rerun the affected gates. Then complete the mandatory Web/Mobile refund, offline replay and shift-close chain. Production migrations/deployment, recovery rehearsal, physical devices and release acceptance remain open.

Ignored evidence: `.audit/phase11-sql-suite.log`, `.audit/phase11-local-verification.json`, `.audit/phase11-function-lint.json`, `.audit/phase11-type-stability-final.log`, `.audit/phase11-workspace-types.log`. This extends the earlier twenty-case inventory browser proof; that suite was not repeated for the generated contract and type-only service changes.

### Row-shape trigger split and completed local database gate - 2026-12-03

Migration `0087_row_shape_trigger_guards.sql` replaces the three generic trigger implementations with seven functions grouped by compatible row shape. Three existing private names remain attached; four new private functions receive four existing trigger bindings. All eleven trigger names remain present. No public RPC, table shape, financial rule or application row is changed. Historical baseline/migration files were not edited.

A new rollback-only guard regression passed **54 assertions before and after** the migration: matching and missing session scope, cross-organization rejection, nullable legacy attribution, immutable attribution replacement/removal, all five cancellation operation kinds including direct/request-backed transfers, operation-key/kind separation, immutable goods receipts, editable draft purchase orders/lines and immutable received/cancelled orders/lines. It uses the real production trigger functions on temporary row shapes, with real canonical parent rows; existing full SQL tests exercise the public writers and actual bindings.

The transactional transition proof preserved fingerprints of **133 application tables**, all eleven trigger bindings, owners/security settings/effective ACLs, custom grants with grant option, hostile default function privileges, all four enabled states, comments, nonempty trigger arguments, WHEN filters, column-specific UPDATE events and a private-first caller search path. Rollback restored the original three functions and bindings. A controlled rollback of the first local candidate was also rehearsed before clean installation of the final candidate. Scoped independent review found and resolved the argument/search-path rebinding gap; no remaining blocking finding was reported.

Fresh final verification on the dedicated disposable PostgreSQL 18 database:

- Clean canonical installation through 0087 passed. Canonical installer/archive checks passed 5/5.
- **80 SQL files / 1,747 assertions passed.**
- **Strict PL/pgSQL lint passed: 613 function/relation contexts, zero errors or unchecked contexts.** The existing 126 warnings remain visible. The checker, thresholds and relation coverage were unchanged.
- Catalog checks and generated-type stability passed. The previous four-workspace compilation remains applicable: this migration adds private trigger functions and changes no exposed type contract.
- Five financial refund races, purchasing receipt concurrency, direct-transfer concurrency and request-backed transfer concurrency passed. Direct and request-backed reconciliation reported no anomalies.

Migration SHA-256: `55f0f179e7094654ba4aa2c38d038cf8a61d2d4ae71ac98c2011a61f3b571e27`. Ignored evidence is in `.audit/0087-verification-summary.json`, `.audit/trigger-migration-verification.json` and `.audit/0087-*.log`.

**Deployment boundary:** 0087 is prepared and verified locally only. It has not been applied to the approved Neon browser branch or production. The browser branch still has 0083-0086 and its prior twenty-case inventory proof. Applying 0087 to `audit-workflow-probes-20261202` (`br-bitter-unit-b5bnei6m`, project `divine-sound-41148108`, database `tindio_r6_recovery`) is the next cloud mutation, followed by the mandatory Web/Mobile refund, offline replay and shift-close proof. Production, retained branches, Git staging and GitHub remain unchanged.

### Approved isolated Neon migration 0087 - 2026-12-03

The owner approved the named test-branch mutation. Migration 0087 was applied using the Neon integration in one transaction to project `divine-sound-41148108`, branch `audit-workflow-probes-20261202` (`br-bitter-unit-b5bnei6m`), database `tindio_r6_recovery`, at `2026-12-03T14:40:08.614626Z` (22:40 Asia/Shanghai). The branch lookup confirmed it was neither default nor protected. The local migration hash matched the reviewed proof: `55f0f179e7094654ba4aa2c38d038cf8a61d2d4ae71ac98c2011a61f3b571e27`.

In-transaction verification preserved every row fingerprint across **133 public/private application tables**, all **11 guard bindings and their event/filter/argument/enabled/comment metadata**, and the owners, definer/search-path settings and effective ACLs of all seven resulting guard functions. The migration response confirmed successful application; ignored evidence is `.audit/neon-0087-applied.json`. Production and retained branches were not modified.

A separate post-commit read of the trigger catalog was **not executed** because automatic approval review could not complete after an account usage limit was reached. The tool explicitly classified this as a review failure, not an unsafe-action determination. No alternate CLI, direct database or browser route was used to bypass the failed approval check. Do not reapply 0087: the original migration transaction already succeeded. Next cloud action is the deferred read-only post-commit check, followed by the remaining Web/Mobile financial browser/device workflow.

Unaffected local checks continued: **16 focused tests passed** for refund precision/full remaining fractional returns/points-only payout selection and Mobile shift custody/finalization barriers. These are local boundary/source checks, not live cross-platform financial acceptance. The next live chain must verify the quoted refund and original point restoration, exact replay without duplicate payout or stock, unresolved offline money blocking shift close, complete acknowledgment, then close/reconciliation. Physical-device and current-release integrated workflow evidence remain open.

### Post-commit 0087 confirmation and receipt scope defect - 2026-12-03

The deferred read-only post-commit inspection of isolated branch `br-bitter-unit-b5bnei6m` completed successfully through the same Neon integration. All eleven guard triggers are enabled and bound to the expected seven SECURITY DEFINER functions. Evidence: `.audit/neon-0087-postcommit.json`. The earlier approval-review usage limit no longer prevented that check.

A focused production-build Chromium cash-refund probe was then attempted against the existing synthetic inventory-suite owner. No refund was posted. An initial empty authenticated organization read was followed by three successful profile lookups and organization reads; a subsequent navigation attempt ended back on Dashboard. The test now waits for the Dashboard heading and verifies the receipt URL before selecting refund controls. This removed a possible sign-in/navigation overlap, but does not establish the cause of earlier intermittent reads.

The settled receipt-page attempt reproduced a concrete **42501 permission failure**: `public.get_receipt_detail_bundle_v1` is SECURITY INVOKER and calls `private.resolve_sale_operator_attribution_v1`, whose EXECUTE permission is deliberately revoked from authenticated users. The receipt could not render, so refund and shift-close browser acceptance remain unexecuted. This defect is separate from 0087.

Prepared migration **0088_receipt_attribution_read_scope.sql** adds a scoped private attribution bridge requiring both `receipts.view` and `private.has_sale_read_scope`. Only `tindio_authenticated` receives bridge execution. The original unscoped resolver remains private; the receipt bundle retains SECURITY INVOKER/RLS and changes only its attribution helper call. No table columns or financial rows are rewritten. SHA-256: `a0f6516a78f36e059c59302dd2f923b72534c04f61951e9e5f2c9ad40ce341ea`.

The real authenticated-role regression reproduced the original failure before the fix. After the fix, thirteen assertions passed for authorized attribution, resolver privacy, cross-tenant isolation, missing scope, anonymous denial, and independent same-organization receipt-permission/store-scope denial. Scoped review confirmed the bundle is otherwise identical to 0086 and found no remaining blocker after the independent denial cases were added.

Final local proof: clean canonical installation through 0088; **81 SQL files / 1,760 assertions**; strict PL/pgSQL lint **614 contexts, zero errors/unchecked contexts, 126 retained warnings**; stable generated types; canonical installer/archive checks **5/5**. Evidence: `.audit/0088-verification-summary.json` and `.audit/0088-*.log`. Product frontend code was not changed.

**Next named cloud action:** apply reviewed 0088 only to project `divine-sound-41148108`, branch `audit-workflow-probes-20261202` (`br-bitter-unit-b5bnei6m`), database `tindio_r6_recovery`, with data/security preservation checks. This new schema change awaits explicit authorization. Then rerun the focused cash refund/replay check and proceed to loyalty restoration, offline replay and shift closing. Production, retained branches and Git staging remain unchanged.

### Approved 0088 deployment and cash-refund browser proof - 2026-12-03

The owner authorized 0088 on `audit-workflow-probes-20261202` (`br-bitter-unit-b5bnei6m`) only. The Neon integration committed the reviewed migration at `2026-12-03T15:25:12.080689Z` (23:25 Asia/Shanghai). All 133 public/private application-table fingerprints were preserved. The receipt bundle retained its owner, SECURITY INVOKER setting and existing ACLs; the unscoped attribution resolver retained its private execution boundary. Separate post-commit inspection confirmed the new bridge exists, authenticated execution is permitted, anonymous execution is denied and the bundle remains invoker. Evidence: `.audit/neon-0088-applied.json`. Production and retained branches were unchanged.

The real receipt page now renders. Browser checks then exposed an enabled Review button on the card while its current server quote was unavailable. Validation rejected that click before approval/payment. The card now uses the existing `isReadyForReview` predicate already used by the drawer and confirmation button. No amount formula or authorization rule changed. Fresh production build/TypeScript, targeted ESLint and four refund quantity regressions passed; scoped review found no blocker.

A focused Chromium cash-refund scenario passed (24.5 seconds, one test, no retries): the UI showed the authoritative **2,000-minor-unit quote**, completed the cash refund, and the authenticated database reads confirmed exactly one payout for 2,000. Exact replay of the public request captured from the UI returned the same refund with `was_replayed=true` and still one payout. The financial-only choice created zero refund inventory movements. The probe also confirmed direct reads of `refund_requests` return 42501; it did not widen access to that internal ledger. A preceding run had already verified a separate 2,000 refund before its mistaken internal-ledger read, so the synthetic shift now includes 4,000 in cash refunds.

Evidence: `.audit/financial-browser-evidence.json`, `.audit/financial-probe-results.json` and the ignored focused probe. This extends, rather than replaces, the inventory suite. Remaining acceptance includes shift closing/reconciliation, loyalty-funded UI restoration, Mobile/device behavior and offline replay. Earlier intermittent empty identity reads remain recorded; they were not bypassed with relaxed permissions or counted as a workflow pass.

### Completed cash refund-to-shift-close proof - 2026-12-03

The synthetic register was closed through `/pos/shifts`: the real UI accepted the counted amount and Record close action, then displayed **Cash close recorded / Expected PHP0.00 / Counted PHP0.00 / Balanced PHP0.00**, with no open shift remaining. The initial probe expected the service message rather than this actual summary and therefore failed after the close had already committed. The register was not reopened and the close was not repeated to obtain a green test.

A separate **read-only persisted-close browser scenario passed** (12.8 seconds; 16.5 seconds including runner): the shift is closed with a closing timestamp/note, cash sales are **4,000 minor units**, cash refunds are **4,000**, expected cash is **0**, counted cash is **0**, and difference is **0**. The canonical cash-summary equation matched, the authenticated audit report returned the same refund/close totals, and the browser loaded the same shift report with its Closing remarks. Combined evidence is `.audit/financial-browser-evidence.json`; `.audit/cash-refund-passing-results.json` and `.audit/shift-probe-results.json` each contain one passed case with no retries. The earlier close-action trace is retained as `.audit/shift-close-action-results.json` plus its failure artifacts; it establishes the observed UI close but is not relabeled as a passing test.

The passing cash path covers receipt rendering, authoritative refund quote, reviewed financial-only payout, exact same-request replay without a duplicate payout, refund stock-disposition behavior, cash summary reconciliation and a persisted UI shift close/report. It does **not** establish loyalty-funded point restoration through the UI, a physical Mobile session, disconnected checkout/recovery, cross-platform sync, or hardware behavior. Those are the next Phase11 acceptance gaps. Production, retained branches and Git staging remain unchanged.

### Loyalty refund UI acceptance and remaining Mobile gap - 2026-12-03

The focused production-build Chromium scenario passed on isolated branch `br-bitter-unit-b5bnei6m`: one test containing two financial cases, 43.6 seconds (47.3 seconds including runner), zero retries, skips or failures. The established synthetic owner was used with a new customer, products and register shift. Checkout setup used the authenticated public RPCs; refund selection, authoritative quote, review and confirmation ran through the real receipt UI.

- Points-only: original sale PHP1.00 funded by 100 points; full refund restored exactly 100 points, required no payout method and created zero refund payment rows.
- Mixed weighted: original sale PHP2.52 included a 1.5-unit fractional line, funded by 100 points plus PHP1.52 cash. Partial loyalty refund quoting was rejected with 23514. The full refund restored exactly 100 points and created one PHP1.52 payout.
- Both exact UI-request replays returned the same refund with `was_replayed=true`. Each refund retained exactly one restoration ledger entry and returned the customer to the original 1,000-point balance, including reversal of sale-earned points.

Evidence: `.audit/loyalty-browser-evidence.json`, `.audit/loyalty-probe-results.json` and the ignored focused probe. Earlier attempts stopped during setup: fresh-account provisioning returned 42501 missing identity claims; a test fixture attempted a direct protected payment-table upsert before being corrected to the existing public configuration RPC. No permission was widened. These setup failures are not counted as passing scenarios. The fresh-account identity defect remains open. The new synthetic loyalty shift remains open; the previously reconciled closed shift was not changed.

Sixteen focused Mobile checks also passed for SQLite custody, immutable checkout intent identity/payload, crash recovery, acknowledgment and queue preservation. These are local SQLite/model/source checks, not a physical Mobile or integrated offline session. No Android adb executable was found at the standard local SDK path. Phase 11 remains open for integrated Mobile/offline replay and custody-aware close, account provisioning reliability, applicable device/hardware evidence and the wider master-directive gates. Production, retained branches and Git staging remain unchanged.

### Focused Mobile offline replay and close-safety verification - 2026-12-04

Ran the existing six-file focused check set: four station offline selling/recovery/reconnect/replay suites plus the Mobile shift-finalization custody and server-lease contract suites. **36 tests passed; zero failed, cancelled or skipped.** Mobile typechecking passed. Mobile lint completed with zero errors and one existing unused `_info` warning in `production-error-boundary.tsx:37`.

The tests exercise production SQLite/storage and controller code where supported, with native authority, secure storage, network delivery or database adapters substituted by each suite. They verify atomic local acceptance and rollback, sale/receipt survival after reload, stable retry identity, ordered replay, permanent-denial review and transient-failure preservation, authority revocation without losing financial work, unknown/corrupt state denial, unresolved-money close blocking, full-checkpoint acknowledgment, and a durable finalization barrier. Server lease and screen ordering assertions are source-contract evidence; this run did not execute a hosted close RPC or one integrated physical-device chain.

Evidence: `.audit/mobile-phase11-offline-close.log`, `.audit/mobile-phase11-offline-close-evidence.json`, `.audit/mobile-phase11-typecheck.log` and `.audit/mobile-phase11-lint.log`. No product code, credentials, database schema or merchant data changed. Production and retained branches were untouched; nothing was staged or committed.

Phase 11 remains open. Current-release native startup/session, real disconnected sale and reconnect delivery, server acknowledgment and custody-aware close still need an integrated device session. Android adb was unavailable on PATH and at the previously inspected standard SDK path; no physical-device execution is claimed. Existing physical/hardware deferrals remain in `docs/mobile-program/MOB_10_DEFERRED_EVIDENCE_REGISTER.md`. The next unblocked investigation is intermittent fresh-account identity claims; the device gate stays open while that investigation proceeds.

### Identity failure reproduced and isolated - 2026-12-04

The identity investigation reproduced a repeatable cold-connection failure on the approved isolated branch. In three fresh native read-only sessions, transaction-local synthetic claims were present before `private.current_identity_subject()`, the helper returned NULL, and claims were empty afterward. The same connections resolved the subject in the next transaction. Three fresh control sessions calling `auth.user_id()` directly first preserved claims and returned the expected nested subject. Every native probe rolled back; no schema or identity mapping changed.

An independent raw HTTP check used the established synthetic owner's same sign-in token for twelve read-only `current_profile_id` RPCs: nine resolved a profile; three returned HTTP 200 without one. The Bearer token was attached to every request. This proves the symptom also affects established accounts, beyond first-time provisioning. The HTTP failures are consistent with the native initialization defect, but claims were not inspected inside those particular HTTP executions.

The installed extension is `pg_session_jwt` 0.5.0; no newer version is listed. Shared/session preload omit it, and the current role lacks SET privilege for both settings. No supported customer-side correction has been established. Existing guards, RLS, hardened function search paths and mutation retry behavior remain unchanged. Details, upstream issue references and the correction acceptance conditions are in [the identity diagnostic](NEON_IDENTITY_DIAGNOSTIC.md). No external message was sent.

G2/G7/G10 and Phase 11 remain open pending a supported initialization correction and a fresh/concurrent identity verification with tenant-denial controls. Do not repeat warm workflow suites as proof that this defect is fixed. Next unblocked repository task: resolve G4's deleted-path performance collector failure; physical Mobile acceptance remains independently open. Production and retained branches were untouched.

### Performance collector repair and historical drift - 2026-12-04

Reproduced G4's ENOENT against the deleted indexed path `apps/backend/src/database/neon-data-api-fetch.ts`. The collector previously enumerated only Git's index. It now uses present tracked plus nonignored untracked files, removes deleted/non-file entries and resolves filesystem paths without interpreting spaces or hash characters as URLs. Existing runtime directory patterns and metric formulas are preserved. An optional repository root allows a disposable Git fixture without changing the user's index.

The regression failed before the repair and passed afterward. Its fixture covers present tracked source, a tracked deletion, an untracked source filename containing spaces/#, and ignored source. The complete focused gate reports **3 passed / 1 failed**: enumeration, repeatability and the deferred-production evidence guard pass; the historical comparison fails. Targeted ESLint and scoped `git diff --check` passed. Independent review found no blocker. Only the collector and its focused test changed in product tooling.

| Source metric | Historical J1 | Current working tree |
| --- | ---: | ---: |
| Runtime source files | 666 | 820 |
| Query callsites | 401 | 439 |
| Explicit parallel groups | 55 | 59 |
| Client factories | 174 | 118 |

Current source bytes: Web 3,505,931; Backend 713,289; Mobile 910,813. The historical artifact describes tracked source; the repaired collector includes current nonignored untracked source. The expanded tree and scope must be reconciled before adopting a replacement baseline. No baseline or guard was relaxed. These are lexical source counters, not latency, query-plan or throughput measurements.

Evidence: `.audit/performance-before.log`, `.audit/performance-after-tests.log`, `.audit/performance-current.json` and `.audit/performance-comparison.json`. G4's collector crash is fixed; the historical guard and live performance evidence remain open. The next repository task is to classify the source/query growth and inspect actual expensive paths before changing a performance budget. Identity initialization and physical Mobile gates remain open. No production traffic, database mutation, staging or commit occurred.

### Nine-package execution: Package 3 cleanup batch - 2026-12-04

The owner requires the nine remaining work packages and reuse of still-relevant passing evidence. [WORK_PACKAGES.md](WORK_PACKAGES.md) now records all nine statuses and remaining conditions. Package 3 is active; no package was marked complete by this batch.

Removed the unconsumed root direct dependency `@neon/env`, regenerated the lockfile offline with lifecycle scripts disabled, removed the retired-provider lint ignore, and reconciled current Backend/database-test/provider directory ownership. The older cleanup completion report is explicitly historical. No application behavior, financial custody, compatibility contract or immutable evidence was removed.

Present-source reference inspection found no direct Supabase SDK runtime imports, seven legacy/recovery SDK-importing scripts, and no byte-identical groups in the scanned runtime/shared source roots. The legacy scripts and obsolete phase assertions still have package/history consumers: they remain visible for the next Package 3 certification-boundary reconciliation. Counts of provider-name matches are not treated as live connections or proof of dead code.

Three relevant structure/document checks passed, offline frozen-lock validation passed, and targeted lint/scoped whitespace checks passed. The offline lock generation retained existing peer/deprecation warnings; dependency security closure is not claimed. No full application/database/browser/Mobile suite was rerun. Evidence: `.audit/package3-reference-inventory.json`, `.audit/package3-structure-check.log`, `.audit/package3-lockfile.log` and `.audit/package3-frozen-lock-check.log`. Production, retained branches, Git staging and commits were unchanged.

### Package 3: legacy certification inventory and evidence protection - 2026-12-04

Reproduced two current I1 failures: the classifier omitted the canonical database client path, and the inventory required deleted Supabase client files. The helper now lists existing Neon/database/Mobile boundaries and the real archived migration location. Its check verifies present boundaries and no direct Supabase SDK dependencies in workspace manifests, while preserving the historical H5/I1 NO-GO records. No historical JSON was rewritten and no decommission permission was inferred.

The plan-only removal helper previously protected retired directory locations but omitted current archive/recovery/evidence roots. Protection now includes those roots, exact directory targets, parent directories and normalized aliases. Review identified dot-segment, Windows case and trailing-slash variants; relevant regressions failed before each correction and passed afterward. Absolute/outside-root requests are denied. The helper still performs no deletion. Independent final review found no remaining scoped blocker.

Retired the active `certify:phase-e:supabase-rollback` package alias after tracing its only other direct consumer to the Phase E closure check. That check now requires the command to be absent and retains historical proof/custody assertions. The original harness, recorded evidence, adversarial checks and protected recovery tooling remain present. `scripts/README.md` records the retired operating path.

Relevant verification is preserved across affected runs: I1 inventory **3 passed**, I4 historical archive **2 passed**, Phase E closure **3 passed**, and final I3 planner **4 passed**. These are twelve distinct check cases, not twelve new live workflows or a single full-suite certification. I3 was rerun only after review-driven planner changes; other unchanged passing results were reused. Logs: `.audit/package3-i1-i3-after.log`, `.audit/package3-legacy-after.log`, `.audit/package3-i3-final.log` and the targeted before-fix regression logs. Targeted lint and scoped whitespace checks cover the changed scripts.

Package 3 remains active. Remaining work includes E/F provider-contract assumptions, Phase 04/05 hosted harness consumers and semantic ownership review. No application behavior, cloud state, merchant data, Git staging or commits changed. No browser, full database, Backend or Mobile suite was repeated.

### Package 3 E/F reconciliation and Package 6 URL guard - 2026-12-04

The six-file E3/E4/E5/Mobile/F3/activation checkpoint reproduced **13 failures out of 26 cases**, caused by obsolete Supabase defaults, deleted clients and retired verifier wiring. The current checks now require Neon-only runtime selection, deny legacy/unknown providers, exercise the actual Backend verifier configuration guard, retain issuer/EdDSA/role checks, preserve Mobile local-proof versus production activation controls, verify token-scoped database access and retain custody separation. Historical evidence JSON remains untouched. Legacy session vocabulary is preserved as compatibility data; it is not restored as a runtime provider.

The revised run had **26 passed / 1 failed**, including one added regression requirement. That remaining failure exposed a real security configuration gap: `getNeonWebProofConfiguration` accepted a non-Neon URL after URL validation had moved out of provider selection. An isolated test then called the actual configuration function with only server-only/SDK construction imports substituted; an arbitrary HTTPS host did not throw. No SDK or network request was made. Under Package 6, added one existing-validator condition, `!isManagedNeonAuthUrl(baseUrl)`, before returning configuration. The complete affected E4 set then passed **4/4**; other unchanged passing cases were reused. The installed Next authentication guide was read before this application-code edit. This guard repair does not resolve the separate cold-session identity defect.

A follow-up reference scan found two more active checks reading deleted client paths. The two E1 current-wiring cases and the Android secure-storage/HTTPS case failed before adjustment and passed **3/3** afterward. They now reference canonical Neon clients and the Mobile auth adapter while retaining session, secure-storage, HTTPS and privileged-secret exclusions. No script still references either deleted client path. The rest of the Android release suite was not run because it was unchanged.

Removed the unused `profile:phase-05:neon` and `profile:phase-05:purchasing` aliases after checking their consumers. Original scripts and historical profiling records remain; the purchasing harness was already classified as infrastructure-defective. Package 7 still requires current representative performance measurements. Phase 04 certification aliases remain because current contract and protected R9 recovery checks consume them; reconcile those callers and hosted authentication together before retiring or replacing their commands.

Evidence: `.audit/package3-ef-before.log`, `.audit/package3-ef-after.log`, `.audit/package6-web-config-reproduction.log`, `.audit/package6-web-config-after.log`, `.audit/package3-provider-paths-before.log` and `.audit/package3-provider-paths-after.log`. Targeted ESLint and scoped whitespace checks passed. No full Web build, browser, Backend, Mobile or database suite was repeated, and no historical PASS artifact was rewritten. Package 3 and Package 6 remain open. Production, retained branches, Git staging and commits were unchanged.

Scoped review found no blocker in the six E3/E4/E5/Mobile/F3/activation checks or the managed Web URL guard. The later E1 and Android test-path updates were outside that independent review; their focused regressions and targeted lint passed. Final integrated independent audit remains Package 9.

### Package 3: Phase 04 authentication boundary migrated - 2026-12-04

Traced the three Phase 04 API/core/final harnesses and their package, current-contract and R9 recovery callers. The harnesses were still importing the removed Supabase SDK exclusively for authentication. Ported that boundary to `scripts/lib/neon-certification-auth.mjs`, using the installed Neon Auth SDK with a per-client cookie jar and supported request/response hooks. The upstream `SupabaseAuthAdapter` name describes the SDK's compatibility API; no Supabase SDK was added.

The shared factory requires a credential-free managed HTTPS `NEON_AUTH_BASE_URL` and a credential-free HTTPS or loopback `TINDIO_AUTH_ORIGIN`. Invalid configuration fails before requests with a sanitized error. The factory configures a ten-second timeout, no fetch retries and redirect denial. Harness credentials retain the existing `TINDIO_PHASE_04_TEST_EMAIL` and `TINDIO_PHASE_04_TEST_PASSWORD` names. Old Supabase URL/publishable-key inputs were removed. Stable package aliases, API request assertions and protected recovery files remain unchanged.

Added the package check `test:phase-04-neon-auth`. The three focused checks passed: harness boundary/wiring, unsafe configuration rejection, and installed-SDK authentication with fully mocked HTTP proving Origin/cookie propagation, session token shape, sign-out and a separate client's empty starting cookie jar. The initial source regression reproduced the old SDK dependency. The mock was corrected to the installed SDK's documented-in-code `set-auth-jwt` session response behavior; no product workaround was added for the fixture. The later stable-alias assertion was rerun alone after package wiring changed, reusing the unchanged passing auth cases. All three harness syntax checks, targeted ESLint and scoped whitespace checks passed.

Evidence: `.audit/package3-phase04-auth-after.log`, `scripts/phase-04-neon-auth-check.mjs` and the targeted command results. This does not establish a live Neon sign-in, deployed API success, 500-request campaign, production certification, database preservation run or resolution of cold identity initialization. No hosted harness, merchant write or cloud operation was executed. The final harness's existing bounded IDENTITY_UNMAPPED retry was preserved; it is not treated as an identity correction.

Package 3 remains open for classification of historical/provider-specific certification tooling and semantic ownership review. Package 1's reproduced identity defect remains unresolved. No dependency installation, historical evidence rewrite, production change, staging or commit occurred.

Scoped review found no blocker in the shared Neon authentication helper, its focused checks or the three harness ports. Review confirmed the API campaigns/assertions were preserved; no review-time network or hosted certification was run.

### Package 3: legacy catalogue and shared money ownership - 2026-12-04

Retired the active Supabase JWKS package alias and removed its manual-certification classification, updating both current consumers together. Preserved the historical script and all archived evidence. The linked Phase 04 contract check also reproduced an absent legacy transport-file read. It now checks the canonical token-scoped Neon client, managed Auth configuration and current mapped-identity login completion, preserving header safety, failed-login cleanup, historical migration assertions and pinned Phase 02/03 records. The focused retirement case passed and the current contract set passed **8/8**; no hosted JWKS or production request ran.

Traced money, refund/cart, inventory, permission and replay/custody ownership. Found two equivalent money-input implementations, in Web catalog helpers and shared checkout. Extracted the existing conversion into `packages/contracts/src/money.ts`, reexported it through the existing Web facade, and imported it from shared checkout. Caller validation, two-decimal conversion, formatting and RPC shapes are unchanged. Seven amount vectors passed through the Web facade and shared checkout payment/tender mapping both before and after extraction. Because the shared export reaches Web, contracts, Backend and Mobile, one relevant workspace typecheck ran and all four passed. Targeted lint/scoped whitespace checks and independent bounded review passed. This was a behavior-preserving extraction, not a change to money rounding or currency policy.

The remaining certification-reader scan produced a bounded queue: **17 current Backend architecture readers** reference the same removed adapter; one additional canonical-installer reference is a verified expected-absence guard and needs no repair. No broad Backend suite was run to rediscover these source-level findings. Their exact callers and preservation requirements are now listed in [WORK_PACKAGES.md](WORK_PACKAGES.md). Reconcile those 17 readers together next within Package 3. The heuristic scan is not a complete graph or proof of all semantic correctness.

A provisioning wrapper with no current runtime callers still has a protected R8 recovery reader and was preserved. Mobile SQLite versus Web IndexedDB custody implementations and UI versus SQL permission checks have different lifecycle/trust owners; they were not merged by name alone. Package 3 remains active, and all other package blockers remain in place. No database schema, merchant state, historical artifact, production branch, Git staging or commit changed.

Evidence: `.audit/package3-money-before.log`, `.audit/package3-money-after.log`, `.audit/package3-shared-money-types.log`, `.audit/package3-jwks-before.log`, `.audit/package3-jwks-after.log`, `.audit/package3-current-neon-contract.log` and `.audit/package3-certification-reference-queue.json`.

### Package 3: Backend obsolete-adapter checks reconciled as a batch - 2026-12-04

Executed the bounded 17-reader source-check batch directly, avoiding its package commands that repeat `backend:test`. Baseline: **85 cases, 67 passed / 18 failed**. Sixteen files had one obsolete adapter case; bootstrap had two. Replaced deleted-file reads and old factory/API-key-strip expectations with the actual Neon client/token-forwarding boundary. Bootstrap now checks configured managed Auth/JWKS inputs and actual issuer/EdDSA verification. Domain operation, permission, device-header, replay, ordering, response and proxy controls were retained.

The revised 17-file batch passed **85/85**. A TypeScript AST comparison verified all 85 case names stayed identical, exactly 18 obsolete transport case bodies changed, and the other 67 bodies were unchanged. Independent scoped review found no blocker. The follow-up constant-path scan found zero remaining absent-file readers in that queue other than the canonical installer's deliberately checked absence of `supabase/migrations`.

A positive-factory-assertion scan then found **12 related cases** outside the missing-file queue. Ran those 12 cases by anchored name filters: **0 passed / 12 failed before**, then **12 passed / zero failed after** replacing only the obsolete assertion with actual constructor, caller-token and SDK/API-key exclusion checks. The earlier 85-case result was reused, not rerun. Negative retired-factory exclusions in compatibility-oracle checks remain because they enforce transport independence. Review found no blocker in the additional 12-case changes.

Targeted lint and scoped whitespace checks passed for each changed scope. No application code, dependencies, database schema, merchant data, production configuration, staging or commits changed. These are architecture/source-contract checks, not full Backend behavioral or hosted certification. Package 3 remains active for remaining catalogue/dependency foundation and compatibility-ownership closure.

Evidence: `.audit/package3-reader-originals.json`, `.audit/package3-readers-before.log`, `.audit/package3-readers-after.log`, `.audit/package3-readers-preservation.json`, `.audit/package3-certification-reference-queue.before17.json`, `.audit/package3-certification-reference-queue.json`, `.audit/package3-remaining-factory-originals.json` and the corresponding focused test/lint/whitespace logs. The live identity-initialization defect and physical/integrated device gates remain open in their existing work packages.

### Package 3 cleanup review closed; Package 7 next - 2026-12-04

The agreed cleanup/ownership review is complete. This means the traced duplicate,
provider-tooling, direct dependency and compatibility decisions have been made;
it does not mean every script passed a fresh full catalogue run or that the
whole system is ready to release. Package 8 must review the integrated dirty
candidate/diff, and Package 9 must independently reaudit it.

Final current-boundary fixes: Backend foundation now requires the actual Neon SDK
manifest instead of the removed Supabase SDK. Login membership now executes the
actual completion handler with scoped mocked services, testing mapped profile
and active status, unmapped denial/revocation, missing-member denial and the
explicit onboarding exception. The changed foundation case plus four login
cases passed. No application login behavior was altered and the live
missing-claims issue is not resolved by these tests.

The dependency inventory covers 68 remaining direct dependency/dev-dependency
entries across all five workspace manifests: 47 have static code/config consumers,
six supply implicit compiler types, and fifteen have explicit retention decisions.
No entry remains unclassified in this bounded review.

| Retained category | Packages / evidence |
| --- | --- |
| Developer tooling | shadcn CLI for the existing component/tooling configuration |
| Framework dependencies and required peers | Expo Router/Expo dependencies on @expo/ui, expo-font, expo-glass-effect, expo-symbols, expo-linking and react-native-screens; inspected installed metadata |
| Existing native/navigation peer stack | react-native-gesture-handler, react-native-reanimated and its react-native-worklets peer retained; optional peer status alone does not justify changing the native stack |
| Web development renderer | react-dom and react-native-web support the declared expo start --web target; browser preview is not Android evidence |
| Recorded native baseline | expo-device and expo-image remain explicitly named in the preserved MOB-10 native baseline |
| Native configuration | expo-system-ui supports the app's userInterfaceStyle configuration; checked [Expo SDK57 SystemUI documentation](https://docs.expo.dev/versions/v57.0.0/sdk/system-ui/) |

Removed only expo-web-browser in this closure batch: no app/config, recorded native
baseline or declared framework consumer was found. Refreshed the lock offline
with lifecycle scripts disabled, then completed a frozen offline install using
the store directory already recorded in node_modules metadata. The initial
install refused to purge the mismatched store without a TTY; no purge was forced.
The removed direct module link is absent. A fresh Android bundle export to
ignored .audit/package3-mobile-export passed, as did Mobile typechecking and lint
(zero errors, one known unused _info warning). The export is not a physical
installation, native signed build or device-session certification.

Scoped review found no blocker in these changes. Pre-turn lockfile version
equality could not be independently verified against the large preexisting
working-tree diff; do not claim that equality. Frozen installation and the
current bundle prove consistency of the present candidate, while complete lock
and dependency diff review remains explicitly in Package 8.

All prior unchanged passing evidence was reused. No hosted campaign, database,
production branch, account source, financial custody, archive or Git history was
modified. Nothing was staged or committed. Remaining acceptance now proceeds in
the other eight work packages, with Package 7 next; Package 1's initialization
correction and Package 5's physical/integrated evidence remain open.

Evidence: .audit/package3-dependency-consumers.json,
.audit/package3-dependency-decisions.json,
.audit/package3-foundation-login-before.log,
.audit/package3-foundation-login-after.log,
.audit/package3-mobile-lock.log, .audit/package3-mobile-install.log,
.audit/package3-mobile-export.log, .audit/package3-mobile-final-types.log and
.audit/package3-mobile-final-lint.log.

## Package 7 update - 2026-12-04

Source growth and a bounded read-only performance sample are recorded in
[Package 7 performance review](PACKAGE_7_PERFORMANCE_REVIEW.md). The inventory
content failure remains visible; initial operational-probe validator failures
are distinguished from application failures. The page now reuses operational
cash values: the focused 40-open-shift harness drops from 80 summary requests
to 40 while preserving blind-null values, permissions, scope and errors.
Seven focused cases, adjacent shift/navigation checks, targeted lint and Web
typechecking passed. Per-visible-shift requests still remain. Package 7 and
Phase 11 acceptance remain open; representative POS workload evidence is next.
Existing unaffected evidence was reused; no full suite or build was repeated.


## Package 7 repository closure - 2026-12-04

[Performance review](PACKAGE_7_PERFORMANCE_REVIEW.md) records actual search,
cart, local queue/delta, canonical checkout and report measurements. Fixed
duplicate shift requests, redundant terminal snapshot/recent reads, unbounded
coordinator queue decoding and missing selective local product lookup.
Focused tests, Web/Mobile typechecks, lint and one fresh Web build passed.
Login browser sample loaded in 544 ms, but sign-in did not complete; no
authenticated browser performance pass is claimed. No retry or full suite ran.
Repository work is complete; full Package 7 acceptance stays open for device,
deployed load, identity and historical guard evidence. Independent review of
the final batch was unavailable due to agent usage limits; final review remains
Package 9. No deployment, staging or commit occurred.

