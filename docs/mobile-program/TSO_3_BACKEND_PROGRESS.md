# TSO-3 backend progress

Status: **IN PROGRESS — NOT AN ENABLEMENT GATE**
Date: 2026-10-30

The handover and `TSO_1_PRODUCT_CONTRACT_DRAFT.md` remain the product source of
truth. This checkpoint adds the first framework-neutral station/operator
contracts, a signed online operator grant, a pure backend principal resolver,
station bootstrap/operator discovery, online PIN unlock for both modes, and
refresh/lock/revoke of station sessions.
No mutation route accepts an operator grant yet, and no shared transaction is
enabled.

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
  `br-twilight-pond-b5h21qy5`, including wrong-secret, cross-organization,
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
  verifies the resulting financial attribution. It is **not mounted** because
  the SQL transaction and station-role EXECUTE grant do not exist yet. Tests
  cover both operator kinds, invalid cart shape, missing permission, attribution
  mismatch, shift closure, and an unconfirmed database outcome. The backend
  suite passed 809 tests after this boundary was added.
- Migration `0029_tso_shared_sales_report_attribution.sql` changes the existing
  reporting snapshot to emit an explicit `SHARED_LOCATION_OPERATOR` group with
  a null employee ID and a location ID. Named/legacy employee rows retain their
  employee IDs and financial totals. The Web report parser, cross-store merge,
  and visible labels accept the shared group without assigning it to a human.
  The replacement function applied on the disposable branch; read-back showed
  the grouping and confirmed that the station role still cannot execute the
  reporting function. Web typecheck and the four reports workspace checks pass.
  No shared sale exists yet, so a live mixed-mode reconciliation is still due.

The repository is preproduction. The unapplied canonical `0024`/`0025`
migration files were corrected here to distinguish session and grant expiry;
the disposable proof branch's function definitions were replaced to match.
The local client must call refresh only during active foreground use, and
TSO-5/6 must review unresolved local financial work before changing actor.

The Data API on this branch requires a JWT even when its configured anonymous
database role is available. A live request without a JWT returned HTTP 400
`missing authentication credentials`. The station routes therefore use a
dedicated Postgres role. A live route test awaits a scoped station-role
connection string; no owner credential should be supplied as a substitute.

## Remaining before TSO-3 passes

1. Build a station-owned ordinary cash checkout RPC and route. The existing
   `checkout_advanced_sale` gets its actor from the account profile and cannot
   represent a shared location. The lower-level `checkout_sale_v1` also writes
   a required employee into `checkout_requests`, `sales`, and
   `inventory_movements`. The `sales_assign_open_shift` trigger requires the
   cashier to own the open shift. Change these together so a shared sale uses a
   real human shift custodian and a distinct null-employee operator session,
   without inventing an employee. Preserve idempotency, pricing, stock and
   payment checks, and receipt/audit attribution.
   `TSO_3_CASH_CHECKOUT_DEPENDENCIES.md` maps the schema, trigger, and reader
   changes that must land together before a shared checkout is enabled.
2. Wire the signed grant and principal resolver into protected mutation routes.
   Station credential validation must precede every protected operation; the current
   account-linked routes remain in their explicit compatibility window.
3. Map each mutation/RPC to authoritative permissions and preserve the real
   individual or `SHARED_LOCATION` attribution in the database write itself.
4. Add a live API test that enrolls
   and validates a station, unlocks both modes, rejects cross-scope use, and
   verifies persisted attribution without UI. Provision a scoped station-role
   connection and grant key for that test; owner credentials are forbidden.

The online grant code deliberately does not issue an offline credential.
Offline Android unlock after reboot remains the product decision, gated on the
trusted-time and hardware certification work in TSO-7/9.
