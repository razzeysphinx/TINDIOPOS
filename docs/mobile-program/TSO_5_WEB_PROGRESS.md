# TSO-5 web station progress

Status: **IN PROGRESS — guarded access and cash catalog preview** (2026-11-15).

The trusted-station handover and `TSO_1_PRODUCT_CONTRACT_DRAFT.md` remain the
product source of truth. The TSO-5 gate has **not** passed.

## First slice

- `/pos/station` is available only with `TINDIO_TSO_5_WEB_ENABLED=true`.
  It reads enrolled browser device identities from IndexedDB, verifies the
  selected station, loads eligible employees in individual mode, and offers
  individual or shared PIN unlock according to the server policy.
- With the same flag on, `/pos` checks for local station enrollment before
  loading account-based POS. An enrolled browser enters `/pos/station`; a
  browser without enrollment continues through the compatibility account
  flow. With the flag off, the existing POS entry remains unchanged.
- The station grant stays in React memory. Reloading the page returns to a
  locked state. A manual lock clears it immediately, then calls the backend
  lock endpoint. Inactivity and backgrounding use the server policy to lock.
- While unlocked, the preview refreshes the grant through the backend every
  minute and on return to a visible tab. Refresh repeats the server's session,
  policy, permission, and revocation checks. A failed or mismatched refresh
  clears local access; the inactivity deadline remains anchored to the last
  pointer or keyboard activity, even when refresh succeeds.
- A same-origin, path-allowlisted bridge calls the existing station backend.
  `TINDIO_STATION_BACKEND_URL` must point to that backend over HTTPS (or
  localhost HTTP for development). The bridge does not forward browser
  cookies or account tokens. It requires a same-origin POST with JSON and
  returns no-store responses.
- The preview shows explicit recovery messages for revoked enrollment,
  mismatched binding, policy changes, lockout, missing PIN, and service failure.
- `web:typecheck` passed. An optimized build passed after granting network
  access for the project's existing Google font dependency. A local route
  check returned 503 with no backend URL, 404 for an unknown station path,
  and 403 for a foreign origin. At 390px, the no-enrollment screen rendered
  with its heading and no horizontal overflow. A separate 390px browser check
  placed a synthetic device identity in a fresh IndexedDB context and confirmed
  `/pos` routed to `/pos/station` with the Verify station control. The synthetic
  identity existed only in that disposable browser context.
- A 390px Playwright lifecycle check with a disposable synthetic browser
  identity and mocked station API verified individual unlock, a successful
  grant refresh, revocation on the next refresh, local lock, and no horizontal
  overflow. The unlocked preview also loaded the scoped cash catalog. It
  verified that the bridge rejects a streamed oversized
  request and a foreign origin. It did not use or change a live database.
- Migration `0043` adds a bounded station catalog read. It requires a live
  operator session with POS, sale, and payment permissions, derives store
  scope from that session, and returns available products and cash methods.
  The station role receives function execution only, with no direct catalog
  table access. A rollback-only SQL proof passed on the disposable
  `tso5-cash-catalog-proof-20261115` branch of the canonical Neon project,
  including store isolation, wrong credentials, permission change, and lock.
  The synthetic records rolled back. The canonical branch was not changed.
- Migration `0044` and a typed station backend route add checkout outcome
  recovery by idempotency key. A new grant for the same cashier on the same
  enrolled station can recover a completed sale after the original session
  locks. A missing or inaccessible key returns `UNKNOWN`, never a statement
  that checkout did not commit. Rollback-only proof on the disposable branch
  covered a completed sale, a new session, another device, another cashier,
  and a wrong secret. The browser bridge allowlists this read-only route.

## Still required for the TSO-5 gate

- Replace the preview with an integrated station terminal after station-owned
  sale and other protected operation paths are ready.
- Bind the active operator grant to station sale, receipt, shift, and manager
  approval requests. The current web sale UI still uses account authorization;
  the station preview displays the catalog but has no sale action yet.
- Wire a durable pending-sale record to the station checkout and outcome
  routes before enabling browser sale submission. After a lost response, the
  browser must keep the original key, block a second sale, and resolve the
  outcome under a new grant. `UNKNOWN` must remain unresolved until a
  completed sale is found or a human reconciles it.
- Cover lock/switch, grant refresh, revocation, checkout lock, and recovery of
  durable local work in the integrated terminal.
- Finish browser storage hardening, responsive keyboard/touch checks, and the
  full Playwright gate from enrollment through sale attribution and revocation.

Production remains flag-off. The disposable TSO-05 catalog proof branch
expires on 2026-11-17. Live integrated TSO-05 sale proof is still required.
