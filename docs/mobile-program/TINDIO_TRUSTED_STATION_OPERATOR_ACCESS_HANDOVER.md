# TINDIO Trusted Station and Operator Access Handover

Status: **READY FOR NEXT CHAT — PRODUCT DIRECTION AGREED, IMPLEMENTATION NOT STARTED**

Prepared: **2026-10-29**

Repository: `razzeysphinx/TINDIOPOS`

Branch at preparation: `TINDIO-PREPRODUCTION`

HEAD at preparation: `580c805ec35d1e77efa7984509ca0c116a8eea73`

Campaign name used by this handover: **TSO — Trusted Station and Operator Access**

This document is the complete handover for the next implementation campaign.
It records the product decision, current repository truth, target user
experience, security model, web/mobile convergence work, data and API changes,
offline behavior, implementation sequence, certification plan, and stop
conditions.

It does not claim that the trusted-station or operator-unlock features are
implemented, migrated, tested, deployed, or production-certified.

---

## 1. Required reading and authority

Read this complete document before changing code. Then read:

1. `AGENTS.md`
2. `apps/mobile/AGENTS.md`
3. `docs/mobile-program/TINDIO_POS_WEB_MOBILE_UI_SOURCE_OF_TRUTH.md`
4. `docs/mobile-program/TINDIO_UI_CONVERGENCE_IMPLEMENTATION_HANDOFF.md`
5. `docs/mobile-program/MOB_13_SLICE_15_POS_UI_CONVERGENCE.md`
6. `docs/mobile-program/MOB_13_SLICE_16_VISUAL_DENSITY_CLOSURE.md`
7. `docs/mobile-program/MOB_13_SLICE_17_REALME_UI_CLOSURE.md`
8. `docs/TINDIO_MOBILE_NEON_SOURCE_OF_TRUTH.md`
9. `docs/architecture/ADR-0001-neon-only-auth-and-backend-boundary.md`
10. `docs/architecture/TINDIO_IDENTITY_MAPPING_PLAN.md`
11. `docs/architecture/TINDIO_TARGET_ARCHITECTURE.md`
12. `docs/architecture/TINDIO_DEFERRED_COMPLETION_REGISTER.md`

This handover is additive. It does not invalidate completed UI-convergence,
offline, custody, recovery, security, Neon-migration, or release evidence.

If a convenience requirement conflicts with transaction custody, financial
attribution, tenant isolation, permissions, device revocation, accessibility,
or offline safety, the safety requirement wins and the UI must adapt.

The existing program phases must not be renumbered. The `TSO-*` identifiers in
this document are a new bounded campaign, not replacements for the canonical
mobile or architecture phases.

---

## 2. Working-tree warning

The working tree was already dirty before this handover was created. The next
chat must treat those changes as user-owned/in-progress work and must not reset,
overwrite, reformat, or silently absorb them into the TSO campaign.

Files modified or untracked at handover preparation included:

```text
apps/backend/src/pos/shift-control-compatibility.ts
apps/backend/test/shift-control-compatibility.test.mjs
apps/backend/test/shift-control-owned.test.mjs
apps/mobile/app/(app)/index.tsx
apps/mobile/app/(app)/shift.tsx
apps/mobile/src/features/business/business-context-provider.tsx
apps/mobile/src/lib/tindio-api.ts
package.json
packages/contracts/src/pos-operations.ts
packages/contracts/src/shift-control.ts
scripts/shift-audit-report-check.mjs
src/app/(back-office)/back-office/shifts/page.tsx
src/app/(pos)/pos/shifts/page.tsx
src/features/pos/pos-terminal.tsx
src/features/pos/pos-v2-terminal-shell.tsx
src/features/shifts/actions.ts
src/features/shifts/mobile-shift-close-compatibility.ts
src/features/shifts/service.ts
scripts/mobile-register-recovery.test.mjs
src/app/_components/
```

Re-run `git status --short`, inspect every overlap, and either work around the
existing changes or stop if safe separation is impossible. Do not use
`git reset --hard`, `git checkout --`, or any destructive cleanup.

---

## 3. Executive product decision

TINDIO will separate four identities that are currently too closely coupled:

| Identity | Question answered | Lifetime |
| --- | --- | --- |
| Authenticated account | Who is allowed to administer or enroll this station? | Long-lived, securely refreshed |
| Trusted station | Which organization, location, register, and device is this? | Until re-bound, revoked, or retired |
| Current operator | Who or what is using the POS right now? | Short-lived unlock session |
| Register shift | Who has custody of this register and during what period? | Open-to-close operational period |

The intended routine is:

```text
one-time owner/admin account sign-in
        ↓
organization membership resolution
        ↓
device enrollment to organization + store + register
        ↓
device remembers station assignment securely
        ↓
worker unlocks with the configured PIN mode
        ↓
operator permissions load
        ↓
matching register shift is opened or resumed
        ↓
cashier workspace becomes available
```

Workers must not enter email and password every day on a shared POS station.
The organization, store, and register must be known from the trusted device
binding before the worker unlocks the POS.

The owner account that enrolled the device must not silently become the
recorded cashier for every future transaction.

---

## 4. Supported access modes

The organization can choose a default mode and optionally override it per
location. The setting applies to both the web POS and native mobile POS.

### 4.1 Individual operator PIN — recommended and enterprise default

Every employee has a personal numeric PIN.

After unlock, TINDIO knows:

- employee identity;
- role and permissions;
- assigned stores;
- active/inactive status;
- manager-approval capability;
- shift and time-clock context;
- transaction and cash-action attribution.

Every sale, refund, void, discount, ticket action, cash movement, shift action,
and sensitive setting change can be attributed to a human operator.

This mode is required when any of the following applies:

- enterprise controls are enabled;
- employee commissions or performance reporting are used;
- individual time or sales attribution is required;
- the business has regulated or high-risk inventory;
- the business requires individual cash accountability;
- the organization chooses the strict-security profile.

### 4.2 Shared location PIN — simplified mode

Employees at one location may use a shared location PIN.

This mode intentionally gives up individual cashier attribution for ordinary
operations. Reports and receipts must display an honest label such as:

```text
Shared register operator · Main Store
```

They must not falsely attribute activity to the owner or administrator whose
account originally enrolled the station.

Shared mode is suitable only for small or owner-managed businesses that accept
the loss of individual accountability.

Shared mode rules:

- the access mode may be selected for all locations from organization settings;
- the credential itself is location-specific by default;
- TINDIO must not silently reuse one secret across every location;
- a disclosed PIN can therefore be revoked at one location without exposing
  the whole organization;
- shared mode receives a deliberately limited POS permission profile;
- refunds, voids, cash payouts, exceptional discounts, settings changes,
  exports, device enrollment, register re-binding, and other sensitive actions
  always require an identifiable authorized manager;
- shared mode cannot be used as a manager approval identity;
- shared mode cannot clock an individual employee in or out;
- enterprise mode can prohibit shared access completely.

### 4.3 Owner-only operation

A one-person business still uses the same station model. The owner can be
remembered as the most recent operator and can unlock with a PIN or supported
device biometric convenience.

Permanent no-lock operation is not part of this campaign. It weakens protection
against walk-up access, stolen devices, accidental actions, and unattended
registers. A long configurable timeout may be offered only within a bounded
owner-only policy, but a deliberate lock action and sensitive-action step-up
remain required.

---

## 5. PIN policy

The current repository already supports hashed employee PINs of 6–12 digits
for manager approval and attendance. The new design must preserve those
credentials and must not downgrade existing manager security.

Target policy:

| Credential | Allowed length | Default | Notes |
| --- | --- | --- | --- |
| Individual operator unlock | 4–12 digits | 6 digits | Existing 6–12 digit credentials remain valid |
| Shared location unlock | 4–12 digits | 6 digits | Four digits requires an explicit lower-security choice |
| Manager/sensitive approval | 6–12 digits | Existing policy | Never weakened to four digits |

Required controls:

- numeric only;
- never stored or logged in plaintext;
- strong slow hash on the server;
- device-bound encrypted offline verifier where offline unlock is allowed;
- persistent failed-attempt counters that survive app restart;
- rate limiting by organization, location, device, and credential target;
- increasing lockout duration;
- audit events for failures, lockouts, resets, and successful unlocks;
- immediate reset/revocation from Back Office;
- employee deactivation immediately invalidates online unlock;
- offline authorization expires within a bounded policy window;
- no PIN is returned by an API after creation;
- no UI may reveal whether a guessed PIN was close or which part failed.

Recommended failed-attempt policy:

1. Five failed attempts trigger a short lockout.
2. Repeated failure windows increase the lockout duration.
3. Persistent abuse requires manager or Back Office recovery.
4. A device or account security event can revoke all local unlock grants.

Do not use one shared PIN as both a cashier credential and manager approval
credential.

---

## 6. Market pattern informing the decision

The direction follows established POS behavior without copying another
product's UI:

- Shopify performs an initial account login on a device, then uses a unique
  4–6 digit staff PIN to unlock the POS and associate activity with the staff
  member.
  <https://help.shopify.com/en/manual/sell-in-person/shopify-pos/manage-your-shopify-pos-pin>
- Square supports owner, shared team, and personal passcodes, while explicitly
  warning that a shared passcode cannot track sales, time, or actions by
  individual team member.
  <https://squareup.com/help/us/en/article/8357-require-passcodes-at-point-of-sale>
- Lightspeed keeps the POS account session available and lets most employees
  enter through the lock screen using individual PINs.
  <https://retail-support.lightspeedhq.com/hc/en-us/articles/229129648-Setting-login-credentials-and-access-settings>
- Clover supports employee passcodes of four or six digits.
  <https://docs.clover.com/dev/docs/working-with-test-merchants>
- Loyverse requires a unique employee PIN when employees are configured and
  shows the PIN screen when users switch or the device wakes.
  <https://help.loyverse.com/help/pin-code-access>

The TINDIO-specific improvement is to make station identity, operator identity,
shift custody, offline authorization, and multi-tenant scope explicit in the
same model.

---

## 7. Current repository truth

### 7.1 What already exists

The repository already contains substantial foundations:

- provider-neutral auth contracts in `packages/contracts/src/auth.ts`;
- mobile session restoration and secure storage in
  `apps/mobile/src/features/session/session-provider.tsx`;
- business and available-organization loading in
  `apps/mobile/src/features/business/business-context-provider.tsx`;
- mobile device credentials and enrollment in
  `apps/mobile/src/features/device/`;
- shared device contracts in `packages/contracts/src/device.ts`;
- `public.pos_devices` with organization, store, register, enrollment,
  status, and revocation fields;
- POS v2 device validation and enrollment APIs;
- web browser device validation and configuration states;
- employee/store/role/permission mappings;
- private hashed employee PIN credentials;
- employee PIN reset controls;
- manager approval with employee number and PIN;
- employee attendance clock-in/out with PIN;
- failed-attempt and lockout behavior in the database;
- mobile offline authorization, SQLite, outbox, checkout intent, custody,
  reconciliation, and device-sequence infrastructure;
- responsive native phone/tablet cashier UI;
- mature responsive web cashier UI;
- shared POS v2 contracts and compatibility tests.

### 7.2 What does not exist yet

Neither web nor mobile currently has a first-class POS operator-unlock session.

Current behavior is effectively:

```text
authenticated email account = current cashier
```

PINs currently cover attendance and manager approval, not routine POS unlock,
employee switching, station locking, or shared-location access.

The missing capabilities are:

- trusted-station launch independent from the enrolling owner's active cashier
  identity;
- operator lock screen;
- individual employee unlock for routine POS use;
- shared-location unlock;
- employee switching without signing the whole device out;
- automatic inactivity/background lock;
- server-issued operator grant;
- offline operator unlock grant;
- honest shared-operator attribution;
- Back Office access-mode configuration;
- consistent web/mobile unlock UX;
- operator-session observability and revocation.

### 7.3 Current web/mobile differences

| Area | Web POS | Native mobile POS |
| --- | --- | --- |
| Renderer | Next.js/React DOM | Expo/React Native |
| Main cashier layout | Desktop/tablet catalogue plus cart, responsive compact mode | Native phone/tablet catalogue, cart, tender, and task routes |
| Session | Browser auth session | Securely stored mobile auth session with refresh |
| Device | Browser device registration | Secure native device credential |
| Offline | Browser cache and queue | SQLite, outbox, local-first reads, recovery and custody |
| Scanner | Keyboard/HID-oriented flow | Camera plus hardware scan guards |
| Operator unlock | Missing | Missing |
| Shared access mode | Missing | Missing |
| Employee switch | Missing | Missing |

The platforms should share contracts, policies, terminology, state meanings,
and acceptance criteria. They must retain platform-specific rendering and
secure-storage implementations.

Expo Go can be useful for rapid visual review, but it is not complete release
evidence. This repository includes native integrations such as the TINDIO exit
observer, and full lifecycle, secure-storage, process-death, hardware, upgrade,
and signing behavior requires an appropriate development or release build on a
physical device.

---

## 8. Target user journeys

### 8.1 First-time station enrollment

1. Show TINDIO welcome and explain that an owner or authorized manager must
   prepare the station once.
2. Owner/admin signs in with the full account credential and any required MFA.
3. Backend resolves active organization memberships.
4. If there is one organization, select it automatically.
5. If there are multiple organizations, require an explicit choice.
6. Show only stores allowed by the actor's scope.
7. Select location and register.
8. Name the device/browser station.
9. Create a device key/secret in secure platform storage.
10. Register the device and bind it to organization, location, and register.
11. Download the applicable access policy and allowed operator roster metadata.
12. Prepare supported offline data and authorization.
13. Lock the station and present the operator unlock screen.

Enrollment must not leave the enrolling administrator operating indefinitely
as the cashier.

### 8.2 Routine launch

1. Restore and validate the station credential.
2. Display organization, location, register, connectivity, and device state.
3. Do not ask for email/password when the trusted station remains valid.
4. Load the configured access mode.
5. Show the appropriate unlock screen.
6. Create a short-lived operator session after successful verification.
7. Load permissions and shift context.
8. Show the shift gate or cashier workspace.

### 8.3 Individual employee unlock

For the first implementation, use an explicit employee selection or employee
number plus PIN. Do not require PIN uniqueness across the whole organization
unless a separately reviewed secure direct-PIN lookup is designed.

Recommended experience:

1. Show employees assigned to the current location, or allow employee-number
   search.
2. Remember the last operator only as a convenience highlight, not as proof.
3. Employee enters personal PIN.
4. Server/device verifies active status, store assignment, PIN, role,
   permissions, and lockout state.
5. TINDIO creates an operator grant bound to this device and location.
6. Header displays the current employee.
7. Every mutation carries the operator-session identity.

### 8.4 Shared location unlock

1. Display `Shared access · <location>` prominently.
2. Worker enters the location-specific shared PIN.
3. TINDIO creates an operator grant with
   `operatorKind = SHARED_LOCATION`.
4. The grant receives only the configured shared-role permissions.
5. Header and receipts never display the enrolling owner as cashier.
6. Sensitive actions open manager step-up.

### 8.5 Employee switching and locking

The POS must include:

- `Lock register`;
- `Switch employee`;
- configurable inactivity timeout;
- background/sleep lock policy;
- lock after supported payment completion if the organization enables it;
- lock without closing the register shift;
- preservation of safely resumable cart state according to custody rules;
- no sign-out requirement for ordinary handoff.

Before switching operators, unresolved payment, checkout-intent, cart,
approval, or custody state must be evaluated. The UI must either preserve and
transfer the work under an explicit rule, require completion/cancellation, or
block the switch with a clear explanation. Never silently reassign an
in-progress financial operation.

### 8.6 Manager step-up

Sensitive action flow:

1. Current operator requests the action.
2. TINDIO explains why approval is needed.
3. Manager enters employee number and manager PIN, or uses an approved strong
   manager authentication method.
4. Backend verifies manager identity, location scope, permission, lockout,
   and request binding.
5. Approval is limited to the exact operation, amount, register, and expiry.
6. Audit records both requesting operator and approving manager.

Existing manager approval controls should be extended, not replaced with a
weaker shared PIN.

### 8.7 Sign-out, re-binding, and retirement

Full account sign-out is reserved for:

- station retirement;
- ownership/administration change;
- credential compromise;
- organization change;
- explicit support recovery;
- device replacement;
- policy requiring full reauthentication.

Organization switching must not remain an ordinary cashier action after a
device is enrolled. Re-binding requires custody clearance, manager permission,
and full account reauthentication.

---

## 9. Required station and operator states

Do not collapse these into one generic `We couldn't open this register` error:

| State | Meaning | Required action |
| --- | --- | --- |
| Station not enrolled | No trusted device binding exists | Owner/admin enrollment |
| Station validating | Credential is being checked | Bounded loading state |
| Station revoked | Device was disabled remotely | Full admin recovery |
| Binding invalid | Store/register assignment is missing or inactive | Manager re-bind |
| Upgrade required | Client is outside supported version window | Update without deleting custody |
| Operator locked | Station is valid but nobody is unlocked | Enter configured PIN |
| PIN temporarily locked | Failed-attempt policy triggered | Wait or manager recovery |
| Operator unauthorized | Employee inactive, unassigned, or permission removed | Choose another employee/contact manager |
| Offline unlock unavailable | No valid device-bound offline grant | Reconnect |
| Offline grant expiring | Continued offline operation will soon stop | Reconnect proactively |
| Shift closed | Operator is valid; register custody has not begun | Open matching shift if permitted |
| Shift conflict | Another register/device/employee has conflicting custody | Resolve shift explicitly |
| Ready | Station, operator, and shift are valid | Open cashier workspace |
| Sync review | Durable work requires review | Preserve and expose recovery path |

Each state needs a unique machine code, safe cashier message, support detail,
retry/recovery action, and telemetry event.

---

## 10. Target architecture

### 10.1 Principal types

Introduce a POS request-principal resolver that returns a discriminated union:

```text
HUMAN_ACCOUNT
INDIVIDUAL_OPERATOR
SHARED_LOCATION_OPERATOR
```

Back Office remains authenticated by a human account. POS operations may use a
station credential plus a short-lived operator grant.

The resolver must enforce:

- organization match;
- device status;
- store/register binding;
- client compatibility;
- operator-grant signature and expiry;
- operator type;
- employee status and assignment for individual mode;
- access-policy version;
- permission snapshot/version;
- online/offline boundary;
- shift/register match for protected mutations.

Do not let arbitrary client fields choose organization, employee, role,
permissions, store, register, or shared mode.

### 10.2 Station credential

The existing device ID/secret model remains the station root. Harden or extend
it rather than creating an unrelated second device registry.

Platform storage:

- native: Expo SecureStore/device-bound storage where supported;
- web: Web Crypto-generated non-exportable key material where feasible, with
  bounded IndexedDB storage and secure server binding;
- never localStorage for raw long-lived secrets;
- never application logs or query strings.

### 10.3 Operator grant

After PIN verification, issue a short-lived signed operator grant containing
or referencing:

- grant ID;
- organization ID;
- device ID;
- store ID;
- register ID;
- operator kind;
- employee ID when individual;
- shared access policy ID when shared;
- permission/policy version;
- issued and expiry times;
- online/offline capability flags;
- revocation version or nonce.

The grant is not a replacement for the device credential. Protected POS
requests require both station and operator context.

### 10.4 Honest shared attribution

Do not create a fake human employee and silently mix it into attendance,
commissions, scheduling, employee lifecycle, or human performance reports.

Introduce first-class operator attribution:

```text
operator_kind = INDIVIDUAL_EMPLOYEE | SHARED_LOCATION
operator_employee_id = UUID | NULL
operator_session_id = UUID
```

Existing employee attribution remains populated for individual mode. Shared
mode records the location-scoped operator session and a shared label.

Before making existing employee columns nullable, audit every foreign key,
RPC, report, receipt, trigger, RLS policy, reconciliation path, and export.
Use additive compatibility views or fields where needed. Do not weaken a
constraint until all dependent behavior is migrated and tested.

### 10.5 Shift custody

Operator unlock and register shift are separate:

- locking the UI does not automatically close the shift;
- switching a human operator does not silently transfer drawer custody;
- organization policy decides whether one shift has one accountable employee,
  multiple operators under a shared drawer, or shared-location custody;
- existing shift conflict and device-custody protections remain authoritative;
- every shift mutation records operator session plus approving manager when
  applicable.

The current in-progress shift recovery work must be completed or safely
integrated before this campaign changes shift identity semantics.

---

## 11. Proposed data model

Final names must follow the repository's migration and ownership conventions,
but the model must cover the following concepts.

### 11.1 POS access policy

Recommended table: `public.pos_access_policies`

Required fields:

```text
organization_id
store_id nullable for organization default
access_mode: INDIVIDUAL_OPERATOR_PIN | SHARED_LOCATION_PIN
operator_pin_min_length
auto_lock_seconds
lock_on_background
lock_after_checkout
offline_unlock_enabled
offline_unlock_ttl_seconds
shared_permission_profile_id nullable
policy_version
created_by_employee_id
updated_by_employee_id
created_at
updated_at
```

Rules:

- organization default plus store override;
- no register or device may reference another organization's policy;
- only authorized settings/device managers can mutate policy;
- changes create audit records;
- stricter policy takes effect predictably on active operator sessions;
- policy rollback is versioned and auditable.

### 11.2 Shared PIN credential

Recommended private table: `private.pos_shared_pin_credentials`

Required fields:

```text
organization_id
store_id
pin_hash
failed_attempts
failed_window_started_at
locked_until
credential_version
rotated_at
rotated_by_employee_id
revoked_at
```

The credential table is private, inaccessible to ordinary authenticated
clients, and manipulated only through bounded security-definer functions or
owned backend services.

### 11.3 Operator session

Recommended table: `public.pos_operator_sessions` with appropriately restricted
read/write access.

Required fields:

```text
id
organization_id
device_id
store_id
register_id
operator_kind
employee_id nullable
access_policy_version
permission_version
verification_method
opened_at
last_seen_at
expires_at
locked_at nullable
revoked_at nullable
revoke_reason nullable
offline_grant_id nullable
```

Operator sessions are append-oriented audit context. Locking/revocation must
not delete history.

### 11.4 Financial and audit attribution

Add operator-session attribution to all relevant new POS mutations, including:

- shifts;
- sales;
- payments;
- receipts;
- refunds/exchanges;
- cash movements;
- open-ticket changes;
- manual prices and discounts;
- inventory-affecting POS actions;
- customer creation or attachment where audited;
- approval requests and decisions;
- time-clock terminal actor context;
- device/recovery actions.

Do not rewrite immutable historical receipt snapshots. Add compatible display
logic for legacy records that have employee attribution but no operator
session.

---

## 12. Shared contracts and API scope

Create framework-neutral contracts before UI implementation.

Required contract families:

- access-policy read/update;
- station bootstrap;
- eligible-operator list/search;
- individual PIN unlock;
- shared location PIN unlock;
- operator grant refresh;
- lock current operator;
- revoke operator sessions;
- manager step-up binding;
- offline unlock manifest/grant;
- unlock error codes;
- operator attribution display model;
- session/policy compatibility version.

Suggested route family:

```text
GET  /api/pos/v2/station/bootstrap
GET  /api/pos/v2/station/operators
POST /api/pos/v2/station/unlock/employee
POST /api/pos/v2/station/unlock/shared
POST /api/pos/v2/station/operator/refresh
POST /api/pos/v2/station/operator/lock
POST /api/pos/v2/station/operator/revoke
GET  /api/pos/v2/station/offline-manifest
```

Names are provisional until the route inventory confirms repository
conventions. The semantics are required.

All responses need stable, non-sensitive reason codes. Do not make clients
parse human text.

Example failure families:

```text
STATION_NOT_ENROLLED
STATION_REVOKED
STATION_BINDING_INVALID
CLIENT_UPGRADE_REQUIRED
ACCESS_MODE_MISMATCH
EMPLOYEE_NOT_ACTIVE
EMPLOYEE_NOT_ASSIGNED
PIN_INVALID
PIN_LOCKED
POLICY_CHANGED
OPERATOR_GRANT_EXPIRED
OPERATOR_GRANT_REVOKED
OFFLINE_UNLOCK_NOT_PREPARED
OFFLINE_UNLOCK_EXPIRED
SHIFT_CONTEXT_MISMATCH
MANAGER_STEP_UP_REQUIRED
```

---

## 13. Web implementation scope

The web POS must gain:

- browser station enrollment and validation;
- station bootstrap before cashier bootstrap;
- organization/location/register identity before unlock;
- individual/shared unlock screen;
- numeric keypad and accessible keyboard entry;
- employee selection/search for individual mode;
- lock and switch-employee controls;
- inactivity timer;
- `visibilitychange`/sleep handling without losing durable work;
- operator context in the header;
- manager step-up integration;
- clear state-specific recovery screens;
- compact/mobile-browser responsive behavior;
- session revocation response;
- browser storage hardening;
- Back Office access-policy settings and PIN management;
- device list display of current operator-session status without exposing PINs.

Primary areas to inspect before editing:

```text
src/features/pos/pos-v2-terminal-shell.tsx
src/features/pos/pos-terminal.tsx
src/features/pos/pos-workspace-header.tsx
src/features/pos/pos-operational-drawer.tsx
src/features/devices/
src/features/approvals/
src/features/shifts/
src/lib/auth/
src/app/api/pos/v2/
src/app/(back-office)/back-office/devices/
src/app/(back-office)/back-office/stores-registers/
```

Before changing Next.js routes, middleware, cookies, server components, or
request APIs, read the applicable installed-version guide under
`node_modules/next/dist/docs/` as required by the root `AGENTS.md`.

---

## 14. Native mobile implementation scope

The native application must gain:

- station-first launch routing;
- explicit distinction between full account authentication and POS unlock;
- redesigned first-time enrollment flow;
- removal of ordinary organization switching from the cashier home after
  enrollment;
- native operator unlock route;
- employee selection/search plus numeric PIN entry;
- shared-location PIN mode;
- secure local operator grant;
- lock/switch actions;
- inactivity and app-background locking;
- foreground policy revalidation;
- preserved offline custody and cart state;
- offline operator manifest and verifier;
- state-specific recovery UI;
- phone and tablet layouts;
- TalkBack labels, focus order, large text, and minimum target compliance;
- optional biometric convenience only after the operator identity and station
  policy are established;
- development/release-build physical certification.

Primary areas to inspect before editing:

```text
apps/mobile/app/index.tsx
apps/mobile/app/sign-in.tsx
apps/mobile/app/(app)/_layout.tsx
apps/mobile/app/(app)/index.tsx
apps/mobile/app/(app)/pos.tsx
apps/mobile/src/features/session/
apps/mobile/src/features/business/
apps/mobile/src/features/device/
apps/mobile/src/features/offline/
apps/mobile/src/features/cashier/
apps/mobile/src/lib/secure-storage.ts
apps/mobile/src/lib/tindio-api.ts
apps/mobile/src/db/
```

Before using or changing Expo, EAS, React Native, SecureStore, Local
Authentication, AppState, Router, or native APIs:

1. Confirm the installed Expo major from `apps/mobile/package.json`.
2. Read the matching Expo documentation required by
   `apps/mobile/AGENTS.md`.
3. Use `expo install` for SDK-compatible dependencies.
4. Do not claim Expo Go as release certification when custom native behavior
   requires a development/release build.

Do not add biometric support in the first slice. It is a later convenience
layer and must not obscure the core PIN/operator model.

---

## 15. Offline unlock and custody

Offline capability is required for enterprise POS operation, but it must not
turn a revoked or stolen device into indefinitely valid access.

### 15.1 Preparation while online

While online, an enrolled station may receive a signed, device-bound offline
operator manifest containing only:

- allowed employee IDs and safe display labels;
- store assignment;
- permission snapshot/version;
- encrypted or keyed PIN verifier material;
- expiration;
- policy version;
- revocation/version checkpoint;
- supported offline operations.

Do not download a reusable server credential or plaintext PIN. Do not expose
server password hashes in a form that increases cracking or replay risk.

### 15.2 Storage

- Store encryption keys in secure platform storage.
- Store encrypted manifest/state in SQLite or appropriate bounded web storage.
- Bind the manifest to device ID, organization, location, app compatibility,
  and policy version.
- Persist failed-attempt counters across restarts.
- Do not reset counters by reinstalling, clearing one cache table, or changing
  clocks.

### 15.3 Offline behavior

- Only previously prepared operators can unlock offline.
- Shared mode works offline only if explicitly enabled and prepared.
- New hires, PIN changes, deactivations, store changes, and permission changes
  require synchronization before offline use.
- Offline grants expire after a bounded period.
- Existing accepted transactions remain visible after unlock expiry, but new
  restricted operations stop.
- Manager approval remains online-only unless a separately certified offline
  approval protocol exists.
- Offline electronic/card acceptance remains governed by the existing payment
  risk policy and is not enabled by this campaign.
- Unlock does not bypass final checkout authorization, shift validation,
  inventory policy, idempotency, or outbox custody.

### 15.4 Reconnection

On reconnection:

1. Revalidate station.
2. Revalidate operator and policy.
3. Reconcile outbox and custody using existing order.
4. Refresh the offline manifest only after authoritative checks.
5. Revoke local grants that no longer match server state.
6. Preserve rejected or review-required history.

---

## 16. Permissions and sensitive-action policy

Individual mode derives permissions from the current employee's authoritative
roles and store scope.

Shared mode uses a dedicated shared POS permission profile. It must not inherit
the enrolling administrator's permissions.

Shared mode may ordinarily allow only explicitly configured low-risk tasks,
for example:

- view saleable catalogue;
- build and edit an ordinary cart within policy;
- create ordinary cash sales;
- attach/search permitted customer data if policy allows;
- print or deliver the current receipt within policy;
- save/load tickets if enabled and safe.

Shared mode must require manager step-up or prohibit:

- refunds and exchanges;
- voiding completed transactions;
- cash payouts or drawer adjustments;
- manual inventory adjustment;
- high or exceptional discounts;
- manual price outside policy;
- viewing sensitive reports;
- exporting customer or financial data;
- changing payment, tax, receipt, or security settings;
- device enrollment/re-binding/retirement;
- employee/PIN administration;
- organization switching;
- closing conflicted shifts or overriding custody;
- recovery actions that can discard or supersede durable work.

The final matrix must be expressed as capabilities, never hardcoded role names.

---

## 17. UI convergence requirements

Web and native should feel like the same product without sharing rendering
code.

Required common sequence and terminology:

```text
Preparing station
→ Register identity
→ Unlock register
→ Shift status
→ Cashier workspace
```

Required unlock-screen content:

- TINDIO mark and organization name;
- store and register;
- online/offline/readiness state;
- access-mode label;
- employee selector or shared-access label;
- PIN keypad/input;
- plain-language error and lockout guidance;
- support/recovery action appropriate to permission;
- no internal UUID, token, API, SQLite, or raw stack detail.

Required cashier header after unlock:

- organization/location/register hierarchy;
- current employee or `Shared register operator`;
- shift state;
- connection/readiness state;
- lock/switch action;
- no misleading owner attribution.

The generic register failure screen must be decomposed into the explicit states
in Section 9. A missing business bootstrap, invalid station binding, revoked
device, expired offline grant, and closed shift are not the same problem.

---

## 18. Observability, support, and audit

Record safe structured events for:

- station enrollment/validation/revocation;
- access-policy update;
- PIN creation/rotation/revocation without the PIN;
- unlock success/failure/lockout;
- operator lock/switch/expiry;
- offline grant issuance/use/expiry;
- manager step-up request/approval/rejection;
- shared-mode sensitive-action denial;
- policy-version mismatch;
- shift/operator mismatch;
- device re-binding and retirement.

Metrics should include bounded dimensions such as outcome, operator kind,
client type, connectivity mode, and failure code. Do not use employee email,
PIN, device secret, access token, customer data, or uncontrolled organization
names as metric labels.

Support surfaces may show request ID, device name, app version, last validation,
policy version, and safe error code to authorized staff. Cashier surfaces show
plain language.

---

## 19. Migration and backward compatibility

The campaign must be additive and reversible.

### 19.1 Initial default

Existing organizations remain on the current authenticated-account behavior
behind a temporary compatibility flag until their station access policy is
configured and clients are supported.

Do not silently enable shared mode.

Recommended rollout default for newly configured organizations:

```text
INDIVIDUAL_OPERATOR_PIN
minimum PIN length 6
automatic lock enabled
offline unlock disabled until prepared
```

### 19.2 Existing employee PINs

- Preserve existing 6–12 digit credentials.
- Do not force plaintext re-entry or expose current PINs.
- Mark employees without a credential as `PIN setup required`.
- Manager approval and attendance continue to work during migration.
- If credential semantics need separation later, rotate through an explicit
  versioned migration rather than interpreting old hashes ambiguously.

### 19.3 Client compatibility

Bootstrap must advertise:

- minimum supported web/mobile client version;
- operator-session protocol version;
- access-policy version;
- whether legacy authenticated-account operation is temporarily permitted.

Old clients must fail safely with an upgrade message before they can bypass the
new policy. Forced upgrade must preserve local custody and recovery access.

### 19.4 Rollback

Rollback must be tested before rollout:

- disable operator-session enforcement through a controlled compatibility
  switch only while the legacy window is explicitly open;
- do not delete operator sessions or attribution records;
- preserve newly written audit fields;
- keep database migrations forward-compatible;
- never roll back by clearing devices, SQLite, outbox, receipts, or financial
  records.

---

## 20. Implementation plan

Do not combine this campaign into one broad change. Complete the slices in
order and close each gate before advancing.

### TSO-0 — Re-entry audit and freeze

Deliver:

- verify branch, HEAD, remote, and dirty tree;
- inspect in-progress shift-recovery changes and identify overlap;
- run current targeted baselines without changing data;
- inventory current auth, device, PIN, shift, checkout, audit, and offline
  boundaries;
- confirm applicable Next.js and Expo documentation;
- produce exact affected-file map;
- record a focused starting commit only after existing work is safely resolved
  by its owner/current campaign.

Gate: no unresolved overlap or unknown baseline failure.

### TSO-1 — Product contract and threat model

Deliver:

- final state machine;
- final access-mode and inheritance rules;
- individual/shared capability matrix;
- PIN length and lockout policy;
- operator/shift/custody rules;
- offline trust and expiry rules;
- abuse cases and mitigations;
- privacy and audit model;
- decision on every existing employee-attribution dependency.

Gate: approved architecture with no fake owner attribution and no fake human
shared employee.

### TSO-2 — Database and RLS foundation

Deliver:

- new append-only migration(s);
- access-policy model;
- shared credential store;
- operator-session model;
- additive attribution fields;
- RLS and private-function ownership;
- audit events;
- migration replay and lint tests;
- cross-tenant and cross-store adversarial tests;
- legacy compatibility path.

Gate: clean migration replay, no weakened tenant/store boundary, rollback plan
documented.

### TSO-3 — Shared contracts and backend principal resolver

Deliver:

- framework-neutral contracts;
- stable error codes;
- station bootstrap;
- operator-list endpoint;
- individual/shared unlock endpoints;
- operator-grant issuance, verification, refresh, lock, and revoke;
- permission and policy-version enforcement;
- request-principal resolver;
- audit/telemetry hooks;
- owned backend tests and route compatibility tests.

Gate: an API test can enroll/validate a station, unlock each mode, reject wrong
scope, and preserve honest attribution without any UI.

### TSO-4 — Back Office configuration

Deliver:

- organization default access mode;
- per-location override;
- PIN minimum/timeout/background-lock settings;
- shared permission profile;
- shared PIN create/rotate/revoke;
- employee PIN readiness view/reset flow;
- station session view/revoke;
- warnings explaining accountability loss in shared mode;
- enterprise policy that disables shared mode;
- audit history.

Gate: settings are permission-controlled, accessible, auditable, and cannot
cross organization/store scope.

### TSO-5 — Web trusted-station and operator unlock

Deliver:

- station-first launch;
- individual and shared unlock UI;
- lock/switch behavior;
- operator header;
- inactivity/background handling;
- manager step-up binding;
- explicit recovery states;
- responsive keyboard/touch accessibility;
- browser storage hardening;
- Playwright coverage.

Gate: full browser flow from enrollment through sale attribution, lock, switch,
manager approval, and revocation.

### TSO-6 — Native trusted-station and operator unlock

Deliver:

- native launch-routing changes;
- improved enrollment UX;
- individual/shared unlock UI;
- secure operator grant storage;
- lock/switch behavior;
- operator header;
- AppState inactivity/background handling;
- phone/tablet layouts;
- TalkBack and large-text behavior;
- native tests and export/build checks.

Gate: development/release build proves launch, unlock, lock, switch, and
revocation on a physical Android device without clearing existing app data.

### TSO-7 — Offline operator access

Deliver:

- signed device-bound offline manifest;
- encrypted local verifier;
- persistent lockout counters;
- expiry and policy-version enforcement;
- individual/shared offline boundaries;
- reconnect/revocation behavior;
- process-death and clock-change tests;
- custody-preserving failure UX.

Gate: offline unlock cannot escape scope, outlive policy, reset attempt counts,
or bypass checkout/shift authorization.

### TSO-8 — Attribution and reporting closure

Deliver:

- receipt/operator display;
- sales/refund/cash/shift/audit reports;
- shared-versus-individual filters;
- legacy-record compatibility;
- financial replay and reconciliation;
- export correctness;
- no shared activity attributed to the enrolling owner.

Gate: financial and operational records reconcile across both access modes.

### TSO-9 — Security, accessibility, performance, and release certification

Deliver:

- brute-force/lockout testing;
- tenant/store isolation testing;
- station theft/revocation testing;
- session fixation/replay testing;
- accessibility audit;
- low-end-device performance;
- web compact/desktop screenshots;
- native phone/tablet physical evidence;
- fresh install and in-place upgrade;
- offline/online/restart campaign;
- rollback rehearsal;
- support runbook;
- final go/no-go report.

Gate: exact certified commit and artifact identities recorded before rollout.

### TSO-10 — Controlled rollout and observation

Deliver:

- internal organization pilot;
- individual-mode pilot first;
- shared-mode pilot only after attribution closure;
- canary expansion with stop thresholds;
- observation window;
- incident and support review;
- legacy compatibility-window closure;
- deferred-register update.

Gate: named-owner approval to make operator-session enforcement mandatory.

---

## 21. Verification matrix

At minimum, certification must cover:

### Authentication and station

- one organization auto-select;
- multiple organizations require explicit selection;
- unauthorized organization cannot be selected;
- device enrollment permission;
- wrong store/register rejected;
- revoked device blocked;
- re-binding requires custody clearance and full authorization;
- device secret not exposed;
- old client compatibility behavior.

### Individual PIN

- correct PIN unlock;
- wrong PIN and lockout;
- PIN reset;
- inactive/suspended/archived employee rejected;
- employee assigned to another store rejected;
- permission changes take effect;
- same PIN used by different employees does not confuse explicit selection;
- employee switch preserves attribution;
- manager cannot be impersonated by a cashier PIN.

### Shared PIN

- correct location unlock;
- wrong-location PIN rejected;
- credential rotation/revocation;
- shared permission profile enforced;
- sensitive action requires individual manager;
- receipt/report says shared operator;
- owner/admin is not recorded as cashier;
- enterprise policy rejects shared mode.

### Locking and lifecycle

- inactivity lock;
- background/sleep lock;
- foreground restoration;
- manual lock;
- operator switch;
- unresolved checkout blocks unsafe switch;
- shift remains open when policy allows UI lock;
- revoked operator session stops new mutations;
- app/browser restart restores only permitted state.

### Offline

- prepared individual unlock;
- unprepared employee rejected;
- expired manifest rejected for new work;
- shared offline disabled/enabled policy;
- failed attempts persist through restart;
- device clock manipulation does not extend grant;
- reconnect refreshes policy;
- employee deactivation takes effect after reconciliation;
- accepted local sale remains recoverable after unlock expiry;
- no duplicate checkout on retry.

### Security and isolation

- cross-tenant IDs rejected;
- cross-store IDs rejected;
- device/operator grant swapping rejected;
- replayed grant rejected after revocation;
- manager approval bound to exact action;
- no plaintext PIN in database, logs, telemetry, crash reports, or storage;
- rate limits cannot be bypassed through client restart;
- shared mode cannot access Back Office.

### Accessibility and UX

- touch, mouse, keyboard, and numeric keypad;
- screen reader/TalkBack labels and announcements;
- focus moves to errors and dialogs correctly;
- large text does not clip PIN or recovery actions;
- phone, tablet, compact browser, and desktop;
- offline and lockout messages are understandable;
- no sensitive diagnostic detail on cashier surfaces.

### Financial reconciliation

- individual sale attribution;
- shared sale attribution;
- refund requester and manager approver attribution;
- shift open/close and cash movement attribution;
- receipt snapshot compatibility;
- report totals unchanged by new identity model;
- legacy records still render correctly.

---

## 22. Required command and evidence discipline

Every slice must run the smallest relevant checks first, then the affected
baseline suites. Typical final validation includes, as applicable:

```text
pnpm typecheck
pnpm mobile:typecheck
pnpm lint
pnpm --dir apps/mobile lint
pnpm mobile:export:android
git diff --check
```

Database slices additionally require clean local migration replay, database
lint, owned RPC tests, RLS adversarial tests, and reconciliation checks. Do not
run destructive or remote database operations without confirming the exact
isolated target and authorization.

Web UI slices require Playwright coverage at desktop and compact widths.

Mobile certification requires an identified build artifact and physical
device. Record:

- exact commit SHA;
- package version/version code;
- build profile and artifact checksum;
- device model and Android API;
- fresh install versus in-place upgrade;
- access mode and policy version;
- connectivity mode;
- expected and actual result;
- screenshot/UI hierarchy where useful;
- log/evidence path without secrets.

Screenshots alone do not certify authentication, custody, financial
attribution, or offline correctness.

---

## 23. Non-goals and prohibited shortcuts

This campaign does not authorize:

- turning the native app into a WebView;
- replacing the web application with React Native Web;
- creating a second checkout, shift, permission, or inventory engine;
- using the enrolling owner as the hidden cashier for shared mode;
- creating a fake human employee that pollutes HR/time-clock/commission data;
- trusting organization/store/role/permission values supplied by the client;
- storing plaintext or reversibly encrypted PINs;
- using one shared PIN as manager approval;
- removing device enrollment;
- bypassing shift custody;
- treating a valid PIN as permission for every action;
- resetting SQLite, clearing app data, reinstalling, or deleting outbox work to
  recover a UI state;
- deleting unresolved transactions;
- weakening RLS or tenant/store scope;
- enabling offline electronic/card payments;
- editing historical migrations when an append-only migration is required;
- adding an unverified dependency merely to render a keypad;
- claiming Expo Go visual success as production certification;
- marking a slice complete based only on typecheck or screenshots;
- combining all TSO phases into one commit;
- pushing or deploying without explicit authorization and completed gates.

---

## 24. Risks requiring explicit handling

| Risk | Required mitigation |
| --- | --- |
| Owner account remains hidden actor | Station/operator separation and first-class attribution |
| Shared PIN removes accountability | Clear warnings, shared label, limited permissions, manager step-up |
| PIN brute force | Slow hash, persistent lockouts, layered rate limits, audit |
| Stolen offline device | Device-bound encrypted grants, expiry, revocation on reconnect |
| Policy change during an open session | Policy versioning and grant invalidation rules |
| Operator switch during payment | Custody check and explicit blocking/resume rules |
| Existing shift recovery overlaps | Complete/audit current dirty work before TSO edits |
| Legacy employee columns require non-null | Additive attribution migration and dependency audit |
| Multi-org user opens wrong business | Enrollment choice plus device binding; no routine cashier switching |
| Browser storage weaker than native | Web Crypto/key binding, bounded storage, shorter grants |
| Expo Go differs from production build | Development/release physical certification |
| Four-digit PIN is weak | Six-digit default, rate limits, enterprise minimum, manager PIN remains stronger |
| Shared credential reused everywhere | Organization chooses mode; credentials remain location-scoped by default |

---

## 25. Open product decisions to close in TSO-1

These questions must be answered explicitly before schema implementation:

1. Can one employee operate multiple open drawer shifts, or only switch within
   a shared-drawer policy?
2. Does locking after every completed sale default on for high-risk profiles?
3. What is the exact default inactivity timeout?
4. What is the exact offline unlock lifetime for individual and shared modes?
5. Does shared mode allow ordinary customer search, or only anonymous sales by
   default?
6. Which discount threshold triggers manager approval?
7. Can shared mode open/close a shift, or must an individual manager establish
   drawer custody first?
8. Is biometric convenience in Android v1 scope after PIN certification, or
   deferred?
9. Which web browsers receive trusted-station support in v1?
10. What is the legacy-client compatibility-window duration?

Do not answer these implicitly through code defaults.

---

## 26. First task for the next chat

The next chat must begin with **TSO-0 only**.

Required sequence:

1. Read all authority documents in Section 1.
2. Verify branch, HEAD, remotes, and dirty tree.
3. Inspect and understand the current shift-recovery changes.
4. Inventory the exact existing database constraints and all employee
   attribution dependencies for sales, payments, receipts, refunds, shifts,
   cash movements, tickets, approvals, audit, and reports.
5. Inventory every route that currently assumes the authenticated account is
   the cashier.
6. Inventory web and native storage/session lifecycle.
7. Run non-destructive targeted baseline tests.
8. Produce the TSO-0 audit and exact TSO-1 input matrix.
9. Do not begin database migration or UI implementation in the same slice.

Recommended next-chat opening request:

```text
Continue the TINDIO trusted-station and operator-access campaign from
docs/mobile-program/TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md.
Read the whole handover and every authority listed in Section 1. Start with
TSO-0 only: verify repository state, preserve the existing dirty shift-recovery
work, inventory all current auth/device/PIN/operator/shift/financial
attribution assumptions, run non-destructive baselines, and produce the exact
gap and dependency matrix for TSO-1. Do not implement the database, API, web,
or mobile unlock flow yet, do not create fake shared employees, and do not
weaken tenant, store, custody, or PIN controls.
```

---

## 27. Slice reporting format

Every TSO slice must report:

```text
Campaign slice:
Starting commit:
Working-tree overlap check:
Observed current behavior:
Architecture decision:
Threats addressed:
Changed files:
Database/API/client compatibility:
Tenant/store/RLS impact:
Operator/shift/custody impact:
Offline impact:
Tests and exact results:
Physical evidence, if applicable:
Remaining limitations or blockers:
Commit:
Next smallest safe slice:
```

Use `PASS`, `FAIL`, `BLOCKED`, or `NOT_RUN` for acceptance results. Do not
upgrade a blocked physical, security, signing, deployment, or real-store result
based on static tests.

---

## 28. Completion definition

This campaign is complete only when all of the following are true:

- an owner/admin can enroll a web or native station once;
- the station reliably remembers its organization, location, and register;
- workers do not need daily email/password login;
- both access modes work according to policy;
- individual activity is attributed to the correct employee;
- shared activity is visibly and honestly attributed as shared;
- shared mode never inherits owner/admin power;
- sensitive actions require an identifiable authorized manager;
- web and mobile expose the same state meanings and operating sequence;
- offline unlock is bounded, encrypted, device-scoped, and custody-safe;
- revocation and policy changes take effect predictably;
- reports and financial reconciliation remain correct;
- legacy records and supported clients behave safely;
- accessibility and physical-device evidence pass;
- rollback has been rehearsed;
- the exact release commit and artifacts are frozen;
- controlled rollout and observation finish without unresolved identity,
  tenant, financial, custody, or support incidents;
- final named-owner approval is recorded.
