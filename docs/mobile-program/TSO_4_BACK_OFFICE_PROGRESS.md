# TSO-4 Back Office configuration progress

Status: **TSO-4 GATE PASSED on an isolated branch** (2026-11-06).

The trusted-station handover and `TSO_1_PRODUCT_CONTRACT_DRAFT.md` remain the
product source of truth. The guarded Back Office configuration gate passed on
the isolated branch. Trusted-station policies remain disabled in production;
production migration and activation are separate release decisions.

## Implemented

- Migration `0034_tso_individual_policy_configuration.sql` adds account-only
  read and save RPCs for an organization default and a store override.
- Both RPCs require an active employee with `settings.manage`. Store access
  requires an active store in the same organization and assigned or
  organization-wide store scope. The station database role has no execute
  privilege, and the account role has no direct policy table update privilege.
- Migration `0038_tso_organization_policy_scope.sql` tightens the organization
  default write path to require `stores.manage` as well. A manager restricted
  to one store can still save an assigned-store override.
- A store override cannot weaken the organization PIN minimum, inactivity
  timeout, background lock, or checkout lock. Updating the organization default
  cannot leave an existing weaker override live. Saves use expected policy
  versions and retain the existing policy audit trigger.
- The original individual save path requires a six- to twelve-digit minimum
  PIN and a 60- to 900-second inactivity timeout. Shared mode now uses the
  separate guarded path described below. Offline unlock remains disabled for
  shared mode.
- The account-owned `POST /api/pos/v2/access-policy` route verifies a human
  Supabase JWT, binds the selected organization header to the request, validates
  read/save inputs, and calls the narrow RPC through Neon's Data API with that
  account token. It checks the returned organization and store scope and never
  uses a station credential.
- `/back-office/station-access` provides an individual PIN policy form for the
  organization default and authorized location overrides. It requires
  `settings.manage`, gives version-conflict and ceiling feedback, and is hidden
  unless `TINDIO_TSO_4_UI_ENABLED=true`. The flag is off by default because
  migration `0034` is not on the canonical production branch.
- Migration `0035_tso_back_office_station_sessions.sql` adds account-only
  session list and revoke RPCs for `devices.manage`. Listing is capped at 100
  and filtered to readable stores. Revocation checks the same scope, is
  idempotent, locks the session, and emits a separate event identifying the
  Back Office administrator. The station role cannot execute either RPC.
- `/back-office/station-sessions` lists recent sessions in authorized stores,
  allows a location filter, and offers confirmed revocation. It requires
  `devices.manage` and the same default-off `TINDIO_TSO_4_UI_ENABLED` flag.
- Migration `0036_tso_back_office_access_history.sql` exposes a bounded,
  cursor-paginated view of immutable access events to human accounts with
  `audit.view`. Store events require readable store scope; organization-wide
  events additionally require `stores.manage`. The response contains bounded
  codes and identifiers, without PINs, tokens, email, or customer data.
- `/back-office/station-access-history` provides an authorized location filter
  and older-event navigation, behind the default-off TSO-4 UI flag.
- Migration `0037_tso_employee_pin_readiness.sql` exposes only employee IDs and
  credential-existence flags to a human account with `employees.manage`, within
  its employee store scope. The guarded Employees page shows a count of active
  staff needing setup and a readiness badge, linking to the existing hashed
  PIN set/reset form. No PIN, hash, or credential metadata is returned.

## Verification

Migration `0034` applied to isolated Neon branch
`br-rapid-waterfall-b5q0zbv4` in the canonical TINDIO project. The
rollback-only `database/tests/tso_4_individual_policy_probe.sql` passed there:
organization/store inheritance, bounds, ceiling checks, optimistic versioning,
cross-organization and wrong-store denial, role grants, four audit events, and
false offline/shared flags. The probe uses a transaction-scoped identity
adapter because a direct owner SQL connection has no Data API JWT. Its
synthetic organizations, policies, events, and adapter were absent or restored
after rollback. The production branch was not changed.

The owned API tests pass for missing/invalid accounts, organization mismatch,
malformed saves, exact RPC arguments, error mapping, and wrong-scope database
responses. The backend TypeScript build passes. On a new 48-hour isolated branch
`br-green-queen-b5jz9o7c`, migrations `0020`–`0032` and `0034` were applied.
The designated real Supabase test account signed in, then the owned account API
read, saved an organization policy, saved a stricter store override, and read
both back. Two clean reruns passed. One earlier run returned 403 on the first
read immediately after creating the synthetic organization, while its saves
and read-back succeeded; this did not recur. The exact test fixture and its
generated defaults, sync changes, and audit events were removed. The
append-only event trigger was restored and verified enabled. The branch expires
2026-11-08 00:49 China time. The canonical production branch was not changed.
The guarded Back Office screen passes `web:typecheck` and an optimized Next.js
build. The first sandboxed build could not fetch the project's existing Google
fonts; the build passed with network access.
In a local browser pointed at the isolated branch, the designated account
signed in, opened Station Access, saved an organization default, saved a
stricter location override, and reloaded the expected 7-digit/180-second and
checkout-lock values. No browser errors occurred. The two policy rows and two
audit events from that UI proof were removed; the append-only trigger was
verified enabled. Migration `0035` and its rollback-only SQL probe passed on
the same branch, covering account-only grants, store isolation, revocation,
idempotency, and the administrator audit event. Its fixture rows rolled back.
The branch Data API initially returned `PGRST202` for the new list RPC despite
the migration's schema notification. A non-destructive Data API configuration
update refreshed discovery. The designated account then read an empty session
list through the API, and a 390px browser run loaded Station Sessions with the
expected location selector and no browser errors. This UI run did not exercise
the revoke button against a live session; the rollback-only SQL probe covered
revocation and its audit event.
Migration `0036` was applied only on the same isolated branch. The designated
account read the audit RPC successfully. An invalid page limit and another
organization returned denials. A 390px browser run opened Station Access
History with its location selector and empty state and no browser errors.
The initial branch had no retained proof events. A second live proof created
one fixed-ID individual policy and operator session and 55 fixed-ID history
events on the isolated branch. The first audit page showed 48 synthetic events
alongside the policy/session events; the older page showed the remaining seven.
The guarded Station Sessions page showed the open session, revoked it through
the confirmed action, and reloaded the revoked state. Station Access History
then showed `BACK_OFFICE_SESSION_REVOKED`. The stored session had
`MANUAL_REVOKE`, a lock, and a revocation timestamp; the Back Office event
recorded the acting employee and exact session. No browser errors occurred.
The fixture produced 60 events in total, including the policy, unlock, lock,
operator revocation, and Back Office revocation records. With explicit approval,
the 60 exact event IDs, fixed-ID session, and fixed-ID policy were removed from
the isolated branch. The test organization's event count and both fixture row
counts returned to zero; the append-only event trigger was verified enabled.
Migration `0037` was applied only to the same isolated branch. Grants permit
`tindio_authenticated` and deny station and anonymous roles. A real account
read one scoped readiness row; a different organization was denied. One first
RPC call returned `ACCESS_FORBIDDEN` before a same-session repeat succeeded,
so first-call identity behavior remains a verification risk. In a 390px browser
run, the employee page showed one active employee needing PIN setup and linked
to the existing secure PIN form, with no browser errors. No credential was
created or reset during this proof.
Migration `0038` was applied only to the isolated branch. A savepoint-scoped
synthetic manager with `settings.manage` and one of two stores was denied an
organization-default save and a different-store override, while the assigned
store override succeeded. The fixture and temporary identity adapter rolled
back; the branch's original adapter was verified restored.

Migrations `0039`–`0042` were applied only to the same isolated branch. They
add an enterprise shared-mode switch that defaults off, a versioned limited
shared permission profile, a shared organization/store policy writer, and
store-scoped shared PIN status/rotation/revocation RPCs. Human account roles
alone can execute these Back Office operations. Disabling shared mode converts
shared policies to individual mode and revokes shared credentials and sessions.
The shared PIN is stored as a bcrypt hash and is never returned. Rotation and
revocation invalidate existing shared sessions. The guarded Back Office UI
exposes these controls, including the accountability warning and a PIN form
whose plaintext is sent to a same-origin authenticated route rather than a
Next server action, because a development server action log exposed its
argument during an earlier test. Fresh route logs did not include the PIN.

Rollback-only SQL probes passed for default-off and disable behavior, policy
ceilings and version conflicts, limited profile permissions, PIN lifecycle,
audit, and store/organization boundaries. The fixture and temporary identity
adapter rolled back. A designated account then completed the guarded browser
flow on the isolated branch at 390px: enabled shared mode, saved a limited
profile, saved a shared organization policy with drawer consent, selected a
location, created/rotated/revoked its PIN, and disabled shared mode. The
resulting policy is individual and the PIN is revoked. With specific approval,
the one policy, profile, revoked credential, disabled control, and 17 exact
event IDs were removed from the isolated branch. The five organization row
counts returned to zero and the append-only event trigger was verified
enabled. No canonical production data was changed.

Automated axe WCAG 2 A/AA and 2.1 AA scans of Station Access (organization and
location), Station Sessions, Station Access History, and Employees found no
violations at 390px or 1280px. None had horizontal overflow. Keyboard Tab
navigation reached the shared control, permission save, and policy mode
controls. Typecheck and an optimized Next build passed with the new shared PIN
route. A fresh-account readiness call had intermittently returned
`ACCESS_FORBIDDEN` before a same-session retry succeeded. Twenty subsequent
independent sign-ins with a branch-only identity diagnostic had a valid account
ID and JWT claims and passed the first readiness read. The earlier denial has
no confirmed root cause and remains a rollout observation.

## Gate and rollout boundary

The TSO-4 gate is satisfied by scoped account-only writes, default-deny shared
control, bounded shared permissions, audited versioned settings, rollback-only
cross-organization/store probes, the real-account browser lifecycle, automated
accessibility checks, and cleanup verification. Manual assistive-technology
review and a live station grant invalidation run should accompany the broader
TSO-5/TSO-6 rollout; those station-runtime checks do not change the TSO-4
Back Office configuration gate result. Monitor the first readiness read during
that rollout because the earlier transient denial was not explained.

Migration `0033` for station pay-in remains separate and uncertified.
