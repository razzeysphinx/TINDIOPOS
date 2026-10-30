# TSO-3 backend progress

Status: **IN PROGRESS — NOT AN ENABLEMENT GATE**
Date: 2026-10-30

The handover and `TSO_1_PRODUCT_CONTRACT_DRAFT.md` remain the product source of
truth. This checkpoint adds the first framework-neutral station/operator
contracts, a signed online operator grant, and a pure backend principal
resolver. No route accepts an operator grant yet, and no shared transaction is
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

## Remaining before TSO-3 passes

1. Add database-owned station bootstrap, operator listing, individual/shared
   PIN verification, server-controlled session issuance, refresh, lock, and
   revoke. Failed PIN counters and access events must commit independently of
   a failed unlock response, without returning or logging secrets.
2. Produce the permission-version projection from authoritative employee role
   and shared profile state. Session and policy versions in the resolver are
   inputs to be fetched by trusted backend code, never from request JSON.
3. Wire the signed grant and principal resolver into backend routes. Station
   credential validation must precede every protected operation; the current
   account-linked routes remain in their explicit compatibility window.
4. Map each mutation/RPC to authoritative permissions and preserve the real
   individual or `SHARED_LOCATION` attribution in the database write itself.
5. Add owned route tests, adversarial SQL probes, and an API test that enrolls
   and validates a station, unlocks both modes, rejects cross-scope use, and
   verifies persisted attribution without UI.

The online grant code deliberately does not issue an offline credential.
Offline Android unlock after reboot remains the product decision, gated on the
trusted-time and hardware certification work in TSO-7/9.
