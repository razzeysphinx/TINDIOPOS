# TSO-3 backend progress

Status: **IN PROGRESS — NOT AN ENABLEMENT GATE**
Date: 2026-10-30

The handover and `TSO_1_PRODUCT_CONTRACT_DRAFT.md` remain the product source of
truth. This checkpoint adds the first framework-neutral station/operator
contracts, a signed online operator grant, a pure backend principal resolver,
station bootstrap/operator discovery, and online PIN unlock for both modes.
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
  individual/shared PIN checks; and five-minute session issuance. Incorrect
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

The Data API on this branch requires a JWT even when its configured anonymous
database role is available. A live request without a JWT returned HTTP 400
`missing authentication credentials`. The station routes therefore use a
dedicated Postgres role. A live route test awaits a scoped station-role
connection string; no owner credential should be supplied as a substitute.

## Remaining before TSO-3 passes

1. Add database-owned grant refresh, lock, and revoke with live permission,
   policy, employee, session, and station checks. The permission-version
   projection is implemented but still needs fresh verification on each
   protected request.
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
