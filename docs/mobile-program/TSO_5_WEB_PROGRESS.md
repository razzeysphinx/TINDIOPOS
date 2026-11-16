# TSO-5 web station progress

Status: **COMPLETE — source-of-truth browser gate passed** (2026-11-16).

The trusted-station handover and `TSO_1_PRODUCT_CONTRACT_DRAFT.md` remain the
product source of truth. Completion here means the browser gate in the
handover passed on the user's Windows PC. Production rollout remains flag-off.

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
- The flag-gated station web screen now supports a simple cash cart and sends
  the station-owned checkout request. Before sending, it reserves the exact
  cart, cash method, tendered amount, actor scope, and idempotency key in a
  dedicated IndexedDB store. An unresolved record blocks new sales. The
  original live session may retry only the same request; a later session for
  the same cashier checks the outcome. Completed sales stay visible until
  acknowledged. Browser storage failure blocks checkout.
- A 390px Playwright check with mocked station APIs proved a lost checkout
  response, persistent pending record, page reload, new operator session,
  completed outcome recovery, and a separate directly confirmed cash sale.
  The second sale locked locally under `lockAfterCheckout`; after another
  unlock, its completed receipt remained available for acknowledgment.
  It did not use or change a live database.
- A 390px Chrome browser proof used the real Next station bridge and station
  backend against the isolated `tso5-cash-catalog-proof-20261115` Neon branch.
  The fixture, session, and sale stayed in one transaction, with station
  requests executed under the station database role. The browser unlocked with
  an individual PIN and sold two tracked
  products for 200 minor units with 250 tendered and 50 change, then recovered
  the completed receipt after the checkout response was hidden, the station
  locked, and the page reloaded. Database assertions confirmed one sale, cash
  payment, receipt, cashier attribution, checkout request, and stock falling
  from 10 to 8. The transaction rolled back; a separate Neon query confirmed
  zero proof organizations and sales and the original role setting. The
  canonical branch was untouched. The bridge's same-origin check was also
  corrected for Next's normalized `localhost` request URL when the browser
  Host is `127.0.0.1`; a foreign origin still returned 403.
- The station bridge now exposes the already owned receipt-detail route.
  Migration `0045` permits the same cashier on the same station to reopen a
  completed receipt after a new PIN unlock, while keeping the original
  organization, location, register, and operator scope. A 390px live browser
  proof recovered a sale after a lost response, loaded its itemized receipt,
  cash tender, change, and cashier name through that route, then acknowledged
  the sale. Migration and proof data ran inside one rollback-only transaction;
  a separate Neon query again confirmed zero proof rows and the original role
  setting. Station cash pay-in is also allowlisted by the bridge, but its web
  workflow and custody/retry checks remain to be completed.
- Migrations `0046` and `0047` add a manager-authorized reconciliation path for
  a station checkout whose outcome remains unknown. It serializes a manager
  decision with checkout on the idempotency key. A completed key stays
  completed; an absent key receives an auditable fence, and a late checkout
  insert with that key is rejected. The station outcome then reports
  `CANCELLED` only to the same station actor, and the browser retains the
  record until acknowledgment. A Back Office page requires
  `approvals.authorize` and the manager's assigned location. Rollback-only
  Neon proof covered completed and cancelled decisions, a late insert denial,
  an unprivileged employee denial, and the station role's lack of direct
  reconciliation or fence-table access. A 390px mocked browser check covered
  cancellation recovery after reload and acknowledgment. These migrations
  have not been deployed to the canonical branch.
- Migration `0048`, three station backend routes, and the web shift panel add
  shift status, individual shift opening, and counted closing. Shared access
  can sell under an identifiable manager's existing open shift but cannot
  open or close custody. The cash catalog is gated by an open register shift.
  The 390px live proof closed the sale's shift with expected and counted cash
  of 200 minor units, verified the closing operator session, then opened a
  new shift and verified its opening session. The fixture and migration were
  rolled back; the proof branch again had zero synthetic rows. Backend tests
  covered shared mutation denial, permission loss, and scope mismatch.
- The station unlock now has a touch keypad and keyboard entry, and employee
  search by name or number when the eligible list is long. Shift close refuses
  an unsubmitted cart as well as a durable pending sale. The UI explains that
  an unsent cart clears on lock while sent sale recovery remains durable.
- Browser enrollment secrets are now AES-GCM sealed at rest in IndexedDB under
  a nonextractable Web Crypto key. Existing plaintext browser records migrate
  on first read; key loss or unavailable Web Crypto fails closed. The grant
  remains memory-only and browser offline unlock remains disabled. This
  reduces casual raw storage export but cannot defend against same-origin
  script execution on its own.
- The station page now has a per-request nonce Content Security Policy for
  scripts, no-store and no-referrer headers. Local Chrome confirmed the header
  and reported no policy violations through the complete station regression
  in both development and the optimized build. Inline styles remain allowed
  for the current Next/UI rendering; supported-browser security certification
  remains open.
- The manager reconciliation function now requires the authenticated manager's
  employee number and separate PIN, checks the active assigned manager role,
  applies the persistent five-attempt lockout, and records manager-attributed
  review audit entries without the PIN. The action is flag-gated. A rollback-
  only live proof exercised wrong PIN, counter reset, five-attempt lockout,
  completed and cancelled reviews, and the late-checkout fence. The identity
  binding was a transaction-only override, not a real account login.
- A blocked station sale now opens a Back Office manager review in a separate
  tab with its exact sale key and original session prefilled. Back Office still
  requires the manager's account permission, employee number, PIN, and reason;
  the station grant is not passed to that page. The cashier checks the fenced
  outcome before acknowledging the durable record.
- A local Chrome regression covered sealed credential migration, touch keypad,
  keyboard PIN entry, cash sale recovery and acknowledgement, checkout lock,
  employee switch, revocation lock, blocked shift close with a live cart, and
  overflow checks at 390, 768, and 1280 pixels. It also confirmed that losing
  the local encryption key blocks station access. The live Chrome proof again
  covered cashier-attributed sale, itemized receipt recovery, shift close and
  reopen, and manager reconciliation on the isolated Neon branch. All live
  fixture and migration changes rolled back. `web:typecheck`, the optimized
  web build, and all 833 backend tests passed.
- An isolated Neon Auth account on the canonical project's expiring TSO-5 proof
  branch now maps through migration `0049` to a synthetic manager profile. The
  local-only proof runtime accepts its managed Neon Auth session and JWT while
  production remains flag-off. A 390px Chromium run signed in with the account,
  opened the device fleet and reconciliation pages, and enrolled a new browser
  device. Neon confirmed the device's store/register binding. A second Chromium
  run used the same account plus the manager's separate PIN to cancel a
  synthetic station sale key; Neon confirmed the fence and manager attribution.
  The proof used persistent synthetic data on the disposable branch; it did
  not change the canonical branch. `web:typecheck` and the optimized web build
  passed after the integration. The temporary branch expires 2026-11-17.
- On the user's current Windows PC, installed Chrome 157.0.8103.52 and Edge
  157.0.4341.60 passed the 390px station cash, recovery, checkout lock,
  employee switch, revocation, and sealed-storage loss checks. Both also passed
  at 768px and 1280px without horizontal overflow. The cash flow passed in
  visible browser windows as well as headless runs; lifecycle grant refresh
  and revocation passed in both installed browsers. The disposable Neon Auth
  manager signed in and opened the fleet and reconciliation pages in each.
  The lifecycle harness was updated to IndexedDB version 5 and the current
  shift-status response. An intermittent first-load account redirect led to
  using the signed Neon token directly for the local-only proof; subsequent
  Chrome and Edge runs passed. These checks used localhost and mocked station
  responses for the broad browser regression.

## Source-of-truth gate result

Installed Chrome 157.0.8103.52 and Edge 157.0.4341.60 each passed one 390px
Playwright flow against the isolated `br-flat-sunset-b5dyrkc8` Neon branch:
account-authenticated browser enrollment; individual PIN unlock; a real cash
sale attributed to the first cashier; completed-receipt recovery after the
response was hidden; lock and switch to a second cashier; an unknown checkout
held locally; a real Neon Auth manager account and separate PIN fencing that
key in Back Office; recovery and acknowledgment of the cancelled key; Back
Office session revocation; and local lock on the next grant refresh. The second
checkout was deliberately withheld from the backend so the manager could
safely close an absent key. The first checkout committed through the live
station backend.

Neon confirmed each sale at 200 minor units with 250 tendered and 50 change,
the first cashier's employee and session IDs, manager-attributed fences for
the withheld keys, and revoked second-cashier sessions. The test backend used
the dedicated station database role. Its temporary owner role setting was
restored to `set_option=false`; the branch-only diagnostic function's
authenticated execution grant was revoked. The canonical branch was
untouched. The backend clock check now tolerates up to 30 seconds of database
clock lead; SQL still enforces inactivity against its own clock. All 834
backend tests, `web:typecheck`, and the optimized web build passed.

## Follow-up outside the handover's TSO-5 browser gate

- Expand the station terminal beyond simple cash sales, including broader
  manager step-up requests and safe exception actions, then carry the lock,
  switch, recovery, and revocation checks into those workflows.
- Certify the deployed origin on a managed station configuration and review
  its inline-style allowance and browser storage behavior. The user's current
  Windows PC passed local Chrome and Edge checks, but localhost does not
  establish deployed-origin policy or device management controls.

Production remains flag-off. The disposable proof branch expires on
2026-11-17. These follow-ups remain release work; the handover's TSO-5 browser
gate is complete.
