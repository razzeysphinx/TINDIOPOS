# TSO-3 backend progress

Status: **PASS — TSO-3 backend API gate** (2026-11-04). **Not a production enablement gate.**
Date: 2026-11-04

The handover and `TSO_1_PRODUCT_CONTRACT_DRAFT.md` remain the product source of
truth. This checkpoint adds the first framework-neutral station/operator
contracts, a signed online operator grant, a pure backend principal resolver,
station bootstrap/operator discovery, online PIN unlock for both modes,
refresh/lock/revoke of station sessions, and an ordinary cash checkout route.
The shared cash path is gated by an explicit policy flag that defaults off.
The narrow TSO-3 API gate is recorded in `TSO_3_GATE_REVIEW.md`. Production
enablement remains gated by later campaign stages.

## Implemented

- `packages/contracts/src/station-operator.ts` defines protocol v1, route
  constants, stable error codes, request schemas, station policy, operator
  attribution, and the three principal variants.
- `apps/backend/src/pos/station-grant.ts` issues and verifies 15-minute-maximum
  HS256 grants using a dedicated random 256-bit-or-longer key. The grant binds
  session, organization, store, register, device, actor, policy version, and
  permission version. It carries no PIN, device secret, or permission list.
- `apps/backend/src/pos/station-principal.ts` compares verified claims with
  fresh station, session, policy, employee, and shift projections. A locked or
  revoked session fails closed. Shared authority is intersected with a small
  explicit allowlist and never gains a human employee ID.
- Owned tests cover signature tampering, wrong key, expiry, unsafe issuance,
  wrong station/session/shift scope, stale policy/permission versions,
  deactivation, lock/revoke, and shared capability limits.
- Migration `0024_tso_station_discovery.sql` adds credential-gated bootstrap and
  operator discovery RPCs. The API uses POST for both so a device secret never
  enters a URL. The functions return bounded policy/operator fields and no PIN
  hash or secret. The station-only `tindio_station_api` database role can
  execute exactly the station functions and cannot select protected
  tables. Its password and pooled TLS URL must be provisioned outside SQL.
- The owned backend routes use parameterized node-postgres calls under that
  dedicated role. A missing or owner-role connection URL returns 503.
- The rollback-only SQL probe passed on disposable Neon branch
  `tso2-canonical-replay-20261030` (`br-twilight-pond-b5h21qy5`), including wrong-secret, cross-organization,
  grant-surface, and fixture-cleanup checks. The branch expires November 1.
- Migration `0025_tso_online_pin_unlock.sql` adds credential, device, store,
  and organization lockout counters; a bounded permission-version projection;
  individual/shared PIN checks; an eight-hour maximum session; and a separate
  five-minute grant expiry. The access policy auto-locks idle sessions. Incorrect
  PINs return stable codes so their counters commit. A successful shared PIN
  safely resets its credential counter. The access-event trigger records
  success and shared failures; the individual verifier records failures.
- The two owned unlock routes validate the database session response before
  signing a short online grant. The grant key must be configured before a PIN
  call. Wrong actor/scope or malformed session results fail closed.
- The rollback-only online unlock SQL probe passed on the same branch for both
  modes, lockout, forbidden shared management capability, failure persistence,
  audit events, and honest null employee attribution. Its fixture rows are
  absent after the probe.
- Migration `0026_tso_operator_session_lifecycle.sql` validates fresh station,
  session, policy, employee assignment, permissions, and inactivity before a
  refresh. It atomically advances activity or locks an idle session. Its
  station-bound end RPC locks or revokes a session and retains history. Backend
  refresh requires a valid signed grant, reruns the principal resolver, and
  signs only a new five-minute grant within the original session ceiling.
  Lock/revoke require both the grant and station credential. The SQL probe
  covers permission changes, idle auto-lock, explicit lock, and revoke.
- Migration `0027_tso_sale_operator_attribution.sql` adds a sale-level operator
  kind and display snapshot that the database derives from the issued session.
  It makes sale identity immutable and binds new payments and receipts to the
  sale's session, rejecting a mismatched child. The rollback-only SQL probe
  passed on the disposable Neon branch for individual attribution, payment and
  receipt inheritance, attempted session swaps, and zero remaining fixtures.
  It deliberately retains the legacy employee requirement until a station
  checkout path can write a complete shared transaction.
- `station-authorize.ts` centralizes the HTTP boundary for protected station
  operations: signed grant verification, exact device/organization binding,
  fresh database session validation, and current permission resolution. Refresh
  now uses this path. Owned tests cover required permissions, shared null
  employee attribution, forbidden shared management permissions, station swaps,
  malformed state, and database failure. The backend suite passed 805 tests.
  A financial RPC must repeat authorization under its own transaction lock;
  the HTTP check alone is insufficient for a checkout write.
- Migration `0028_tso_receipt_null_cashier_guard.sql` changes the existing
  account-linked receipt detail authorization to a null-safe cashier comparison.
  Without it, a future shared sale's null cashier could bypass the owner-only
  branch of that check. The replacement differs from the canonical function by
  this comparison alone and was applied on the disposable Neon branch. A
  read-back confirmed the new definition and its null/non-null SQL behavior.
- `station-checkout.ts` defines a narrow request for an ordinary cart and one
  cash tender; it rejects customer, discount, ticket, manual-price, and
  electronic-payment fields. `station-cash-checkout-owned.ts` resolves the
  current station principal with `sales.create` and `payments.accept`, sends
  only server-derived scope/session IDs to a future database checkout, and
  verifies the resulting financial attribution. Tests
  cover both operator kinds, invalid cart shape, missing permission, attribution
  mismatch, shift closure, and an unconfirmed database outcome. The backend
  suite passed 809 tests after this boundary was added. The route is now mounted
  with migration `0030`, below.
- Migration `0029_tso_shared_sales_report_attribution.sql` changes the existing
  reporting snapshot to emit an explicit `SHARED_LOCATION_OPERATOR` group with
  a null employee ID and a location ID. Named/legacy employee rows retain their
  employee IDs and financial totals. The Web report parser, cross-store merge,
  and visible labels accept the shared group without assigning it to a human.
  The replacement function applied on the disposable branch; read-back showed
  the grouping and confirmed that the station role still cannot execute the
  reporting function. Web typecheck and the four reports workspace checks pass.
  A later authenticated live proof reconciled both modes, below.
- Migration `0030_tso_station_cash_checkout.sql` installs a cash-only station
  transaction. It keeps checkout idempotency, product pricing, stock locking,
  payment settlement, and receipt issuance from the existing ordinary sale
  path. It permits a null employee only when an issued shared operator session
  is attached to the sale and its stock movements. Individual sessions retain
  their real employee. The shared shift remains assigned to a distinct active
  store custodian with shift and approval authority; that custodian is not
  recorded as the cashier. Payments and receipts inherit the sale session.
  Shared drawer sales require `allow_shared_drawer_sales`, which defaults false.
  The public RPC checks the station secret, session, current permissions,
  scope, cash method, and policy again inside its transaction. Only the
  dedicated station role can execute it. The migration was applied on the
  expiring disposable Neon proof branch, not the project main branch.
- `api/pos/v2/station/checkout/cash.ts` mounts the signed-grant checkout
  boundary under the scoped TLS station database role. Its dependency adapter
  uses a fixed parameterized RPC call and returns an unconfirmed retry response
  if the database outcome is unknown. The backend suite passed 810 tests.
  The rollback-only SQL cash probe passed on the proof branch for individual
  and shared sales, replay, payment/receipt/stock attribution, a disabled
  shared drawer, a nonmanager shift custodian, station mismatch, key reuse,
  changed permissions or policy, a closed shift, repricing, and insufficient
  cash. The legacy sale attribution and online unlock probes also passed after
  `0030`. The probe left zero organization, sale, checkout-request, and stock
  movement fixtures.
- The dedicated `tindio_station_api` role received a random password on the
  expiring proof branch only. A scoped pooled TLS connection successfully ran
  the owned unlock and cash checkout routes in both modes. The repeatable
  `apps/backend/scripts/station-cash-live-proof.mjs` verifies sale, replay,
  and wrong-secret rejection. Read-back of the two committed synthetic sales
  confirmed real employee attribution for the individual sale, null employee
  attribution for the shared sale, the same human shift custodian, matching
  payment/receipt/stock sessions, and stock decreasing from 10 to 7. The
  station role can execute the public checkout RPC but cannot select or insert
  directly into `sales`, and cannot access the private schema. These synthetic
  fixtures remain on the disposable branch until it expires.
- The live proof exposed several seconds of database-to-API clock skew. The
  HTTP unlock response now tolerates one minute when checking the database's
  eight-hour session ceiling; SQL still enforces the actual ceiling. A focused
  test accepts bounded skew and rejects a session beyond the tolerance. The
  backend suite passes 811 tests.
- The rollback-only cash probe now covers made-to-order composite component
  stock: a shared sale consumed two component units, and its movement retained
  a null employee plus the shared session. It passed again on the proof branch
  using a second synthetic ID range, leaving no probe fixtures.
- A disposable Neon Auth reader linked to a store-assigned employee used a real
  JWT through the Data API. `get_reports_snapshot` returned two transactions
  totaling 300 minor units: 200 under the named cashier and 100 under a
  `SHARED_LOCATION_OPERATOR` row with null employee ID and the store ID. Both
  receipt details rendered their correct cashier labels. A second active,
  store-assigned cashier with `sales.create` and `receipts.view`, but without
  store-wide authority, received 403 for both receipts, including the shared
  one. `apps/backend/scripts/station-reader-live-proof.mjs` preserves these
  assertions without storing either JWT or password.
- Migration `0031_tso_station_receipt_read.sql` adds a station-only receipt
  detail RPC. It revalidates the device and current session, requires
  `pos.access` and `receipts.view`, and returns only a receipt issued under that
  exact operator session, store, and register. Its detail body matches the
  account-linked receipt shape. The HTTP route verifies the signed grant and
  persisted scope again before returning it. Migration `0032` adds `receiptId`
  to cash checkout so the app can open the newly issued receipt. Both
  migrations were applied only to the expiring proof branch.
- The expanded rollback probe passed for individual and shared receipt reads,
  receipt ID matching, cross-session denial, wrong station secret, and role
  grants. The live cash-to-receipt API proof passed in both modes. A current
  session was denied an older session's receipt; the station role cannot
  select the receipts table directly. The backend suite passes 815 tests.
- `apps/backend/scripts/station-discovery-live-proof.mjs` passed against the
  same scoped station role: bootstrap and operator discovery returned 200 for
  the pre-enrolled station, while the wrong organization, device ID, and
  device secret each returned 403. This covers the station discovery boundary
  with real database calls.

The repository is preproduction. The unapplied canonical `0024`/`0025`
migration files were corrected here to distinguish session and grant expiry;
the disposable proof branch's function definitions were replaced to match.
The local client must call refresh only during active foreground use, and
TSO-5/6 must review unresolved local financial work before changing actor.

The Data API on this branch requires a JWT even when its configured anonymous
database role is available. A live request without a JWT returned HTTP 400
`missing authentication credentials`. Station routes use the dedicated
Postgres role; account report and receipt reads were tested with real Auth
JWTs. No owner credential was used for a station API request.

The separate `phase-e2-auth-proof` branch (`br-spring-shape-b5qliuku`, expiring
October 31) passed the account-led setup proof. Its Data API was configured
with the Supabase test project's public JWKS after user approval. Migration
`0023` (audit events) and `0024` (station discovery) were applied there; the
branch has a synthetic organization, store, register, access policy, and
test-account employee with only `devices.manage`. Three scoped bootstrap RPC
checks returned HTTP 200 with a valid account context. The owned enrollment
route returned 200, the newly enrolled station bootstrap returned 200, and
the same route rejected a wrong station secret with HTTP 403
`STATION_BINDING_INVALID`. Two proof devices remain on this disposable branch;
no test credential, JWT, or device secret is stored in the repository. The
project main branch was untouched.

The first attempt at this proof mistakenly changed the replay branch's Data
API provider. With user approval, that branch was restored to its original
Neon Auth provider and settings; its temporary public JWKS function, SQL
diagnostic, and exact synthetic account records were removed. Verification
found no proof device there. The replay branch's earlier cash, receipt, and
discovery evidence remains separate from the account-led enrollment proof.

- Migration `0033_tso_station_cash_pay_in.sql` and the owned
  `POST /api/pos/v2/station/shifts/pay-in` route implement the next narrow
  financial mutation. Only an individual operator with current `cash.pay_in`
  and `pos.access` authority can add cash to the exact open shift that employee
  opened on the station's store/register. The database repeats station-secret,
  session, policy, permission, and shift checks under transaction locks. It
  stores both employee and operator session on the movement and its audit row;
  a same-key retry returns the original movement. Shared pay-in and all pay-out
  requests remain denied pending manager step-up. The HTTP boundary rejects
  payout fields and checks returned scope before confirming a write. Contracts
  and backend typechecks pass; all 819 backend tests pass, including four new
  focused pay-in tests. The rollback-only
  `database/tests/tso_3_station_cash_pay_in_probe.sql` covers the role grant,
  ledger/audit attribution, replay, wrong secret/shift, and changed permission.
  It has **not** run on Neon: the earlier disposable proof branches expired by
  November 4. Migration `0033` is **not applied** to the canonical production
  database or the new unified proof branch. The pay-in route is not enabled
  until its probe and live API path pass on an isolated branch.

## TSO-3 gate closure and later work

The TSO-3 API gate passed on November 4 using the combined live evidence and
the rollback-only unified API test on temporary Neon branch
`br-rapid-waterfall-b5q0zbv4`. Migrations `0020`–`0032` applied cleanly there.
The test enrolled a station through the account-owned handler, bootstrapped it,
rejected a wrong organization, unlocked both operator modes, and verified that
individual and shared sales, payments, and receipts retained the correct
session and employee attribution. The test rolled back all fixture rows;
read-back showed zero proof organizations, devices, and sales. It used a mocked
JWT verifier and direct owner connection for station function calls to keep one
transaction; the earlier separate live proofs used a real account JWT and the
dedicated station role. The station role on the new branch can execute checkout
but cannot insert sales directly. The branch expires November 5 at 15:00 UTC.

Later work must authorize and attribute each additional protected station
mutation before exposing it. The locally implemented `0033` pay-in route still
needs its SQL probe and live API proof; other operations need their own scope
and manager-step-up decisions. Account-linked routes remain in their
compatibility window. Android offline unlock after a full reboot still needs
trusted-time and hardware certification in TSO-7/9. No proof password, grant
key, device secret, or Auth credential is stored in this repository.

The online grant code deliberately does not issue an offline credential.
Offline Android unlock after reboot remains the product decision, gated on the
trusted-time and hardware certification work in TSO-7/9.
