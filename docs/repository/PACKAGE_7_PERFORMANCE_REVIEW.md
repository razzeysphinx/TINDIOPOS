# Package 7 performance review — 2026-12-04

Status: **repository measurements and measured fixes complete; external acceptance open**. This review
follows the master directive's Phase 10 requirement to measure representative
workloads and avoid speculative optimization. It does not replace the nine-package
tracker or close Phase 11 acceptance.

## Source-growth attribution

The historical baseline commit is
`168bfbfeb4004adfd03e5a523580e566467b7c5e`. Reading its Git blobs without checking
out files reproduces the recorded 666 runtime files and 401 lexical query calls.
The present source has 820 files and 439 lexical calls in the same directories.

| Metric | Historical | Current | Change |
| --- | ---: | ---: | ---: |
| Lexical `.from`, `.rpc` and SQL-tag matches | 401 | 439 | +38 |
| Known array/binary `.from` calls within those matches | 17 | 19 | +2 |
| Remaining query-shaped syntax | 384 | 420 | +36 |

Query-shaped syntax is not an executed request count. Moving the shift page into
`src/app/_components/shift-workspace-page.tsx` adds eight query-shaped calls there
and removes eight from the previous page: no net increase. Positive changes
include station access, approvals, outage/offline custody and account mapping;
authentication consolidation also removes eight calls across the DAL/actions.
The per-file attribution is preserved in `.audit/package7-source-attribution.json`.

The existing collector's directory scope is preserved: `src`,
`apps/backend/src`, and `apps/mobile/src`. It does not measure every workspace,
bundle size, device memory or latency. Historical source-growth thresholds remain
unchanged and their previous failure remains open; this review does not turn it
into a pass or silently replace the baseline.

## Read-only isolated measurements

Target: `audit-workflow-probes-20261202` / `br-bitter-unit-b5bnei6m`, database
`tindio_r6_recovery`. The existing synthetic owner and existing inventory/shift
fixtures were reused. No business writes, schema changes, extension creation or
statistics resets were performed. Login creates an authentication session.
Production, recovery and the three retained branches were untouched.

The sample used direct authenticated Data API RPC requests, with zero warmup
requests and zero request retries. Timings include network and body decoding.
Each inventory/cash target received three sequential requests; the corrected
operational validator received one request. These are smoke measurements of a
small fixture, not production capacity or a reliable percentile estimate.

| Read | Valid responses / attempts | Valid response time | Decoded body size |
| --- | ---: | --- | --- |
| Inventory stores/categories | 2 / 3 | 228.7–230.6 ms | 451 bytes |
| Inventory catalog bundle | 3 / 3 | 238.1–704.4 ms; median 244.1 ms | 5,741 bytes |
| Shift cash summary | 3 / 3 | 226.0–265.6 ms; median 231.9 ms | 201 bytes |
| Shift operational summary, corrected validator | 1 / 1 | 945.8 ms | 674 bytes |

The initial inventory-reference request took 3,445.1 ms and returned HTTP 200
with zero stores, although the fixture has two. It is a content failure, not a
fast successful read. This is consistent with Package 1's previously reproduced
identity-context problem; this sample alone does not establish the cause.

The initial probe mistakenly expected the operational RPC to return an array.
Its three HTTP 200 responses were therefore rejected by the probe; their content
was not retained and cannot be retroactively certified. The SQL and application
contract return an object. After correcting the validator to check the expected
shift ID/status and cash/sales objects, only that read was repeated once. The
original evidence remains unchanged, including the erroneous validator results.

The catalog fixture contained four products, two variants and six inventory
levels. Response body bytes are decoded application payload sizes, not measured
or billed database egress. `pg_stat_statements` is not installed on this branch;
no historical query-cost ranking is available from it.

Evidence: `.audit/package7-read-performance.json`,
`.audit/package7-operational-correction.json`, and the ignored probe sources.

## Confirmed architectural concern and next action

Before the optimization below, the operations shift page ran one `get_shift_cash_summary` request for each
visible open shift and one `get_pos_shift_operational_summary` request for each
visible shift when authorized. Its 40-row shift limit can therefore produce up
to 80 summary RPC requests, in addition to base reads. Calls within a group run
in parallel; parallelism does not remove the database/request work. This is a
source-derived upper bound, not a measured 40-shift run or a newly introduced
regression. Both RPC paths use the same private cash calculator internally.

The page now reuses the authorized operational result for open-shift cash values.
When its server-derived expected cash is null, every cash-summary field remains
null, matching the previous blind-count contract. Values are mapped without
recalculation; permission checks, visible shift selection, movement reads and
report mode are retained. No database migration or API contract changed.

The focused page-execution harness reproduced 80 summary requests for 40 open
shifts before the patch and records 40 afterward. For A open shifts and V visible
shifts with operational access, summary requests drop from A + V to V. The
remaining per-visible-shift requests have not been batched. This proves reduced
request work in the harness, not a measured live latency improvement.

Seven focused cases passed after the patch (three passed/four failed before):
exact cash values, blind-null values, cashier scope, 40-shift request count,
report-only reads, permission denial before database access and error propagation.
The existing shift audit/navigation checks, targeted lint and Web typecheck also
passed. These checks were relevant to the changed page; database, Mobile and
full browser campaigns were reused rather than repeated. Evidence:
`scripts/shift-workspace-performance.test.mjs`,
`.audit/package7-shift-before.log`, `.audit/package7-shift-after.log` and the
pre-change page snapshot `.audit/package7-shift-workspace.before.tsx`.

Independent scoped review found no actionable blocker in the field mapping,
blind-null handling, preserved permissions or tests. The harness stubs database
filters and services, so its proof is limited to page behavior and request count;
it is not database authorization integration or live latency evidence.

No caching, identity retry, hosted mutation or schema optimization was introduced.

## Remaining workload measurements and fixes

The following measurements used actual application modules and canonical SQL,
not timing estimates or correctness-suite wall times. They establish bounded
repository evidence. No device or production performance SLO was supplied, so
these observations are not a production capacity certification.

### Mobile search, cart and local synchronization work

Environment: Windows x64, Node 24.19, SQLite 3.53.3, Ryzen 5700X. The harness runs
actual TypeScript functions and schema SQL against in-memory SQLite through an
async-shaped adapter. It excludes Expo's native bridge, disk durability, network,
server ACK/checkpoint processing and UI rendering.

| Workload | Observed median / elapsed |
| --- | --- |
| First catalog page, 24 results, 10,000 products | 0.079 ms median |
| Missing catalog search, 10,000 products | 1.116 ms median |
| Barcode lookup, 10,000 products | 0.013 ms median |
| Cart totals, 10 / 100 lines | 0.005 / 0.0295 ms median |
| Apply 100-product delta, 10,000-product catalog | 87.691 ms before; 4.177 ms after, medians |
| Read queue/select five, 10,000 queued events | 103.494 ms before; 0.131 ms after, medians |
| Fifty local selection/update cycles, 10,000-event queue | 5,785.229 ms before; 18.177 ms after, elapsed |

Two narrow fixes address the demonstrated scaling work:

- The sync coordinator requests five unresolved rows in FIFO order through a
  validated optional SQL limit. Full-list recovery callers keep their old default.
  State, retry and sequence blockers stay in the ordered page; they are not
  filtered away to fill a batch. Fifty cycles hydrate 250 rows instead of 493,875.
  Corruption inside the page still throws; corruption beyond it is detected when
  reached, rather than preventing all earlier valid deliveries in advance.
- Local schema 22 adds `catalog_items(organization_id,store_id,product_id)` so
  each delta deletion uses a selective product lookup. Query plans confirm all
  three keys. Existing migration bytes and installed catalog/custody rows were
  preserved; index reapplication and index-only rollback were checked. No down
  migration was shipped. Do not downgrade an already upgraded device to an older
  binary that rejects user_version 22; retain the compatible code or roll forward.

The baseline and post-change benchmark use matching generators, sample counts
and warmups. Only affected delta/queue cases were repeated; unchanged search/cart
results were reused. Six focused actual-SQLite cases plus five existing queue
coordinator cases passed. Evidence:
`.audit/package7-mobile-benchmark.json`,
`.audit/package7-mobile-benchmark-after.json`,
`.audit/package7-mobile-benchmark-comparison.json`,
`.audit/package7-mobile-benchmark-red.log`,
`.audit/package7-mobile-benchmark-green.log`, and
`scripts/mobile-performance-bounds.test.mjs`.

### Checkout and reporting

A new loopback-only disposable PostgreSQL 18 container was needed because the
previous temporary container no longer existed. The canonical schema was
installed only there. The container is limited to two CPUs/1,536 MiB; fixture
calls run under the existing authenticated-role harness, including transaction,
driver and first-call signature-preparation overhead.

The fixture has 50 tracked products, 100 actual canonical checkout receipts and
1,093 sale lines. Persisted sale counts, line counts and revenue of 109,300 minor
units were checked. Exact replay returned the same sale without a duplicate.

| Workload | Samples | Median | Range |
| --- | ---: | ---: | --- |
| Checkout, 1 line | 3 | 15.96 ms | 14.50–43.05 ms |
| Checkout, 10 lines | 3 | 19.49 ms | 19.27–23.98 ms |
| Checkout, 50 lines | 3 | 46.55 ms | 46.29–47.82 ms |
| Exact checkout replay, 50 lines | 1 | 5.42 ms | One sample |
| Sales report, 100 receipts | 3 | 20.13 ms | 17.94–31.00 ms |
| Operational shift summary, 100 receipts | 3 | 6.30 ms | 6.14–8.72 ms |

These are local function/transaction measurements, not deployed checkout or
server-network latency. Fixture setup and 91 seed checkouts were excluded and
disclosed. The first measured checkout was retained. Evidence:
`.audit/package7-database-benchmark.json` and its reproducible probe source.

### Web rendering, requests, bundles and background work

The terminal now memoizes the store-scoped payment-method array. Ordinary search
renders no longer retrigger the offline runtime-snapshot effect through a new
array identity. Updates to payment reference data and tax data still refresh it.
The unused recent-items state and request were removed; visible favorites/search
behavior remains. The focused component-execution harness failed two cases
before and passed four after. It substitutes deterministic hooks and boundaries;
it proves effect/request behavior, not React scheduling or browser paint latency.
Evidence: `scripts/pos-terminal-performance.test.mjs`,
`.audit/package7-web-before.log`, `.audit/package7-web-after.log`.

Existing artifact inventory covered assets and delivery: POS JS was 986,789 raw
bytes / 297,936 locally gzipped bytes; Android export was 6,164,407 bytes total
with a 5,173,236-byte Hermes bundle. Those artifacts predate these final source
edits and are retained as inventory, not current transfer/native build proof.
A fresh Web production build after the edits passed. Its successful compile
time is not a startup metric. Web and Mobile typechecks and targeted ESLint
passed; Mobile lint had zero errors and one existing `_info` warning.

One desktop Chromium sample used fresh build `uM3LITOwWDaECVYwYYNQy` over
local HTTPS. Login returned HTTP 200 and its email field became visible in
544 ms (navigation TTFB 11.8 ms, DOMContentLoaded 258.5 ms). The subsequent
synthetic-owner sign-in did not complete within the 30-second observation
deadline. Authenticated POS/report navigations were not attempted or counted as
passing. No login retry was performed. This probe does not establish the cause
of the login failure; Package 1 remains a prerequisite. Evidence:
`.audit/package7-browser-performance.json`. The 52,396 declared response bytes
exclude responses without content-length and are not total transferred bytes.

Source review confirmed bounded 24-item catalog pages, debounced searches and
stale-response protection, memoized cart totals, scoped offline snapshots,
static-asset service-worker caching and uncached authenticated live data.
Authorization deliberately requires per-store report aggregation for constrained
roles. These boundaries were preserved; no speculative cache, lazy-load rewrite
or weakened durability setting was introduced. Remaining sequential visible-shift
requests and full recovery-list reads are documented limits.

Independent review of this last Web/Mobile batch was attempted but the review
agent hit a usage limit before reviewing it. Coordinator inspection and focused
evidence were completed; independent final review remains Package 9, not a pass
claimed for this batch.

One existing schema-upgrade custody case also passed after the additive schema
change. Its older 12-to-13 scope supplements, rather than replaces, the new
21-to-22 preservation/index proof. The seven unchanged shift tests and prior
database correctness campaigns were reused.

## Closure boundary

Repository inspection, representative local workloads and the measured fixes
are complete for this batch. Package 7's **full performance acceptance remains
open** until these external conditions are met:

- Physical-device launch, rendering, memory, durable writes and complete
  offline/reconnect/ACK timing: Package 5 device campaign prerequisite.
- Deployed representative load and final-candidate browser/transfer metrics,
  including real catalog/receipt volumes and agreed device/network budgets:
  Packages 8–9 release evidence.
- Reliable identity context: Package 1 remains unresolved; an HTTP 200 with an
  empty authorized result cannot count as successful performance.
- Historical J1 source-count guard: its failure is explicitly classified as an
  unresolved historical-reference mismatch, not runtime performance proof. No
  baseline was overwritten and no failing guard was disabled. Final integrated
  guard-policy review stays visible in Package 8.

These conditions are not waived or converted to passes by documenting them.
The final collector, rerun because the shift patch removed a callsite, records
820 runtime files, 438 lexical calls, 58 parallel groups and 118 client factories.
The earlier 439-call attribution is the preserved pre-optimization snapshot.
`.audit/package7-final-evidence.json` validates the saved evidence and records
the historical guard as failed. The temporary local performance container was
stopped after evidence capture; only its verified task label/ID was targeted.
Existing unrelated correctness evidence was reused. No full database, Backend
or Mobile test campaign was rerun, no hosted business data/schema changed, and
nothing was staged, committed, pushed or deployed.
