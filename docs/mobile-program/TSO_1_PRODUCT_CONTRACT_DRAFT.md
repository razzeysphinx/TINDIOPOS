# TSO-1 — Product contract and threat model

Status: **TSO-1 ARCHITECTURE DECIDED; HARDWARE CERTIFICATION DEFERRED TO TSO-7/9**
Date: **2026-10-30**
Starting commit: `a9b075b`
Inputs: `TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`,
`TSO_0_REENTRY_AUDIT.md`, and the authorities they identify.

This document records the architecture choices. After being asked to approve
or revise the ten proposals, the user replied `PROCEED` on 2026-10-30. This is
recorded as acceptance in principle of the ten proposed product values. When
asked about offline unlock after a full Android reboot, the user explicitly
chose **Keep offline unlock after reboot**. The architecture below requires a
certified trusted-time capability for that feature. This design decision does
not certify any existing device or authorize rollout.
TSO-0's shift-recovery overlap was closed separately at `8947c62`.

## Invariants

1. An account authorizes enrollment and Back Office administration. The station
   credential identifies one organization, store, register, and device. The
   operator grant identifies the current POS actor. A shift identifies register
   custody. None substitutes for another.
2. Every protected mutation is authorized by the backend using authoritative
   station binding, operator grant, policy version, permissions, and shift
   context. Client-supplied actor, scope, or permission fields are never trusted.
3. Individual mode records the real employee. Shared mode records
   `SHARED_LOCATION` and a location-scoped session. Neither mode silently records
   the enrolling administrator as cashier.
4. Shared access has no Back Office, manager approval, attendance, credential
   management, device management, refund, or custody override power.
5. Locking or switching does not erase accepted sales, receipts, checkout
   intents, outbox entries, shift history, or recovery state.
6. Existing 6–12 digit employee PIN credentials and manager verification remain
   valid. Routine unlock cannot weaken manager approval.
7. Legacy account-based POS operation remains only behind an explicit,
   versioned compatibility window. An old client must fail safely before it can
   bypass operator enforcement.

## Principal and state contract

The backend principal is one of `HUMAN_ACCOUNT`, `INDIVIDUAL_OPERATOR`, or
`SHARED_LOCATION_OPERATOR`. Back Office requires `HUMAN_ACCOUNT`; a protected
POS mutation requires a valid station plus a short-lived operator grant. A
manager step-up adds a separate identifiable approver bound to one operation.

Station flow:

```text
NOT_ENROLLED → VALIDATING → OPERATOR_LOCKED → SHIFT_CLOSED → READY
                    │                 │             │
                    ├→ REVOKED        ├→ PIN_LOCKED ├→ SHIFT_CONFLICT
                    ├→ BINDING_INVALID├→ UNAUTHORIZED
                    └→ UPGRADE_REQUIRED

READY → OPERATOR_LOCKED (manual/inactivity/background/post-sale policy)
READY → SYNC_REVIEW (durable work needs reconciliation)
OPERATOR_LOCKED → OFFLINE_UNLOCK_UNAVAILABLE / OFFLINE_GRANT_EXPIRING
```

`VALIDATING` is bounded. Every failure state has a stable code, safe cashier
message, authorized recovery action, and support telemetry. Lock and switch
must check checkout intent, unresolved payment, cart transfer, approval, and
shift custody before changing actor; unresolved financial work remains under
its original actor and operation IDs.

| State | Machine code | Cashier action | Support event |
| --- | --- | --- | --- |
| Station not enrolled | `STATION_NOT_ENROLLED` | Ask an authorized manager to prepare this station. | `station.enrollment_required` |
| Station validating | `STATION_VALIDATING` | Wait for a bounded validation; retry on timeout. | `station.validation_started` |
| Station revoked | `STATION_REVOKED` | Stop use and request admin recovery. | `station.revoked` |
| Binding invalid | `STATION_BINDING_INVALID` | Request manager re-binding after custody review. | `station.binding_invalid` |
| Upgrade required | `CLIENT_UPGRADE_REQUIRED` | Update without clearing saved work. | `station.client_unsupported` |
| Operator locked | `OPERATOR_LOCKED` | Enter the configured individual or shared PIN. | `operator.locked` |
| PIN temporarily locked | `PIN_LOCKED` | Wait for the stated interval or request recovery. | `operator.pin_locked` |
| Operator unauthorized | `OPERATOR_UNAUTHORIZED` | Choose an eligible employee or contact a manager. | `operator.unauthorized` |
| Offline unlock unavailable | `OFFLINE_UNLOCK_UNAVAILABLE` | Reconnect; saved work remains available for review. | `operator.offline_unavailable` |
| Offline grant expiring | `OFFLINE_GRANT_EXPIRING` | Reconnect soon; finish only permitted work. | `operator.offline_expiring` |
| Shift closed | `SHIFT_CLOSED` | Authorized employee/manager opens the matching shift. | `shift.closed_gate` |
| Shift conflict | `SHIFT_CONFLICT` | Resolve the register/shift conflict with a manager. | `shift.custody_conflict` |
| Ready | `READY` | Use the cashier workspace. | `station.ready` |
| Sync review | `SYNC_REVIEW` | Open recovery review without deleting accepted work. | `sync.review_required` |

Support detail may include request ID, app version, device name, policy version,
and bounded reason code. Cashier text excludes UUIDs, tokens, PINs, database
terms, and raw stacks. A state transition is driven by authoritative station,
operator, shift, and sync results, not by a client-selected label.

## Accepted policy and capability matrix, subject to final security gate

The organization policy supplies defaults; a location may override only fields
the organization permits. Enterprise/strict policy is a ceiling: a location
cannot enable shared mode or shorten a security minimum that the organization
forbids. Register and device binding do not choose an access mode on their own.

| Capability | Individual operator | Shared location | Manager step-up |
| --- | --- | --- | --- |
| Browse catalogue, build ordinary cart, ordinary cash sale | Employee permission and store scope | Explicit shared profile and store scope | No |
| Customer search/attachment | Employee permission and privacy policy | Proposed default: off | Required if shared policy permits exceptional access |
| Save/load ordinary ticket | Employee permission | Only if explicitly enabled with safe custody | Required for reassignment/override |
| Refund, completed void, cash payout, drawer adjustment | Employee permission plus existing rule | Denied until identifiable manager approves exact operation | Yes |
| Exceptional discount/manual price | Employee permission plus threshold | Denied until identifiable manager approves exact operation | Yes |
| Open/close shift | Employee permission and matching custody | Proposed default: denied | Individual manager opens/closes shared drawer |
| Attendance, manager approval, Back Office, export, device/PIN/settings management | Relevant human account/employee permission | Never | Identifiable human only; no shared credential |

The final implementation matrix must map these capabilities to existing
permission codes and the authoritative RPC checks. UI hiding is never a grant
or denial. Shared permissions should be an allowlist rather than a copy of the
enrolling account's roles.

Initial mapping for TSO-3: ordinary sale uses `pos.access`, `sales.create`,
and payment acceptance; ticket changes use `tickets.manage`; refunds use
`sales.refund`; shift open/close use `shifts.open`/`shifts.close`; cash movement
uses `cash.pay_in`/`cash.pay_out`; receipts use `receipts.view` and
`receipts.reprint`; manager-gated exceptions use the existing approval
operation codes. TSO-2/3 must verify every RPC's actual permission check
against this matrix before exposing shared access.

## PIN and grant policy

- Individual and shared unlock: numeric 4–12 digits, default and enterprise
  minimum six. Four digits needs a visible lower-security choice outside strict
  profiles. Existing 6–12 digit employee PINs remain accepted.
- Manager approval: existing 6–12 digit policy; no four-digit downgrade and no
  shared credential. PIN creation, reset, and verification never return or log
  the PIN.
- Five failures begin a short lockout. Repeated windows increase delay;
  persistent abuse requires manager/Back Office recovery. Server counters are
  keyed to credential and layered with device, location, and organization rate
  limits. Offline attempt state must survive restart and clock changes.
- Online grants are short-lived, station-bound, policy/version-bound, and
  revocable. A lock revokes or disables further mutations without deleting
  session history. Policy or permission changes invalidate affected grants.
- Offline unlock needs a separately reviewed, device-bound cryptographic
  design. Exporting server PIN hashes or a reusable verifier for a 4–6 digit PIN
  would permit cheap offline guessing after theft. Until that design is tested,
  offline operator unlock is disabled even though the existing account-based
  offline grant remains available during the compatibility window.

Expo SDK 57 SecureStore encrypts Android values using Android Keystore and
persists them across ordinary restarts/updates, but Android uninstall removes
the Keystore entries. It is a storage primitive, not by itself a proof that a
short PIN verifier cannot be extracted or brute-forced. The proposed offline
protocol therefore needs a physical-device security spike covering key
binding, verifier construction, persistent counters, backup/restore,
process death, uninstall, clock changes, and loss of Keystore access before
TSO-7 implementation:
[Expo SDK 57 SecureStore](https://docs.expo.dev/versions/v57.0.0/sdk/securestore/).

### Native offline verifier protocol for TSO-7 review

1. An online employee unlock first verifies the actual PIN at the server. The
   server issues a signed manifest for this station, employee, store, register,
   policy version, permissions, and bounded expiry. It sends no server PIN hash
   or reusable credential to the device.
2. In the same online preparation, a dedicated native component derives a
   *local-only* slow verifier from the PIN entered for that unlock and a random
   per-operator salt. It seals the verifier under a device Keystore key. Expo
   SecureStore may hold bounded metadata, but an exportable Expo Crypto AES key
   alone is not the device root. The PIN is discarded after preparation.
3. A later offline unlock checks the server signature and station scope,
   validates the local expiry/policy, then verifies the entered PIN in the
   native component. The component persists a sealed attempt counter before
   returning a result. Missing, rollback-inconsistent, or unreadable counter
   state fails closed. Clearing SQLite alone cannot reset attempts; clearing
   app data or reinstalling loses the station key and requires online
   re-enrollment.
4. Each successful offline unlock creates a local operator session bound to the
   manifest and device sequence. It permits only certified offline operations;
   manager step-up, card acceptance, settings, enrollment, and other online
   actions remain unavailable. The final checkout guard still checks shift,
   expiry, operation ID, and custody. Accepted transactions remain readable
   after expiry and retain the originating operator ID for reconciliation.
5. On reconnect, the backend validates the station, employee/shared policy,
   versions, and outbox in the existing order. A changed/deactivated employee
   cannot start new work; previously accepted local work remains visible for
   review and is never silently deleted or reassigned.

Only a certified native Android build may enable this path. Four-digit PINs
remain online-only; offline preparation requires at least six digits. Shared
offline access remains disabled until its separate certification. Web offline
unlock remains disabled in v1 until browser key and rollback resistance are
proved. Android Keystore keys are non-exportable, but a compromised app process
may still invoke them; this design assumes a supported, uncompromised Android
device and does not claim resistance to a rooted OS or runtime instrumentation:
[Android Keystore](https://developer.android.com/privacy-and-security/keystore),
[Expo Crypto](https://docs.expo.dev/versions/v57.0.0/sdk/crypto/).

The expiry design uses a server-time anchor plus Android
`SystemClock.elapsedRealtime()` and boot identity in native code, so wall-clock
changes during one boot cannot extend a grant, including across app process
death. Android documents `elapsedRealtime()` as monotonic since boot and
including sleep; it resets on device reboot. The user requires offline unlock
after reboot, so a supported station must obtain a separately certified,
tamper-resistant time source that survives reboot. A native capability check
must fail closed when that proof is unavailable. The existing Realme RMX2189
Android 11 evidence does not establish such a source. Android's network-time
API is explicitly unsuitable for security decisions, and ordinary Keystore
expiration is generally enforced using untrusted system time. These platform
facts rule out treating wall clock, boot count, generic Expo SecureStore, or
ordinary Keystore expiry as the missing proof:
[Android SystemClock](https://developer.android.com/reference/android/os/SystemClock),
[Android Keystore](https://developer.android.com/privacy-and-security/keystore),
[AOSP Keystore enforcement](https://source.android.com/docs/security/features/keystore/features).

The station protocol therefore has a required capability
`OFFLINE_POST_REBOOT_TRUSTED_TIME_V1`. A native `TrustedTimeProvider` must return
an authenticated current-time lower bound with a monotonic sequence, device
binding, and evidence of the source; it cannot use the user-adjustable wall
clock. The backend records the attested capability at enrollment and signs the
offline manifest against it. The client verifies this capability and the
manifest before every post-reboot unlock and final offline checkout. A missing,
stale, rolled-back, or unverifiable time proof denies **new** offline work while
leaving accepted receipts/outbox/recovery visible. No client field can assert
the capability without server enrollment proof.

TSO-7 must identify and certify supported POS hardware with a trusted clock
that survives a disconnected reboot, or an authenticated external clock that
meets the same isolated-device requirement. A Store Hub alone is insufficient
for isolated-device mode, and an unverified GNSS fix cannot be assumed indoors.
Until certification, this feature remains off on the general Android fleet,
including the current Realme evidence device. This preserves the user's
post-reboot offline requirement for **certified supported stations** and the
handovers' clock-safety rule without claiming generic Android can provide it.
If no suitable hardware is available, TSO-7 is blocked and rollout cannot
claim offline operator access.

NIST's current digital identity guidance recommends at least six characters
for activation secrets and retry limits; OWASP recommends layered throttling
and account lockout. These are design inputs, not a claim of certification:
[NIST SP 800-63B](https://pages.nist.gov/800-63-4/sp800-63b.html),
[OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).

## Shift and transaction custody proposal

One employee may own one open drawer shift at a time under the existing unique
index. A locked UI leaves the shift open. Another individual may operate the
same register only if the organization enables a shared-drawer policy; the
original shift custodian remains explicit while each mutation records its own
operator session. Shared-location access may transact only under a shift opened
by an identifiable manager. Shared access cannot close or override it.

No switch is allowed while an electronic payment, checkout intent, unresolved
approval, or outbox item is being edited in a way that would change its actor.
Accepted work remains viewable for reconciliation after grant expiry. The
existing checkout idempotency key and device sequence are preserved on retry.
The shift-recovery codes committed at `8947c62` remain the baseline and must
not be merged into a generic unlock error.

## Attribution and compatibility plan

TSO-2 must add operator kind, nullable individual employee, and operator
session references additively. Do not make existing employee columns nullable
until every FK, trigger, RPC, report, receipt mapper, export, RLS policy, and
reconciliation path in the TSO-0 matrix has a tested replacement. Individual
records continue populating legacy employee fields during the compatibility
window. Shared records get an honest shared label; no fake employee enters
attendance, commission, scheduling, or lifecycle tables. Historical receipt
snapshots remain immutable and use legacy display fallback.

| Existing dependency | Individual-mode decision | Shared-mode decision |
| --- | --- | --- |
| `sales.cashier_employee_id` and name snapshot | Populate real employee and operator session. | New shared kind/session/label; relax legacy employee requirement only after checkout, trigger, FK, and report replacement. |
| `payments` and `receipts` via sale | Preserve sale link and immutable history. | Derive shared operator display from sale/session and store a compatible new snapshot for new receipts. |
| `refund_requests.actor_employee_id`, `refunds.refunded_by_employee_id` | Real requester and approver remain distinct. | Shared actor cannot refund alone; exact-operation manager approval records requesting shared session and human approver. |
| `shifts.opened_by_employee_id`, `cash_movements.employee_id` | Named custodian and actual acting operator recorded separately. | Human manager owns shift; shared activity records operator session; cash payout remains manager-gated. |
| `open_tickets.opened_by_employee_id` and `assigned_employee_id` | Preserve human ownership where appropriate. | Introduce shared creator/session and explicit ticket custody; no synthetic assignee. |
| `approval_requests.requested_by_employee_id` | Keep employee requester and separate approver. | Add shared requester session; approver must still be a real authorized employee. |
| Attendance and commissions | Continue using the human employee only. | No shared attendance, commission, or employee performance row. |
| Device/sync/audit and reports | Record account, device, operator, and manager as separate roles. | Report shared activity as its own group and retain legacy employee-based fallback. |

TSO-2 should stage new attribution fields and compatibility reads first, then
update authoritative writes and constraints in append-only migrations. It
must prove old-client behavior and financial reconciliation before removing a
legacy `NOT NULL` requirement. Existing records and their totals are never
rewritten.

## Threat model

| Threat | Required control and proof |
| --- | --- |
| PIN guessing or lockout evasion | Slow salted server hash, layered rate limits, persistent counters, increasing lockout, audit; restart and cross-device tests. |
| Stolen station/offline verifier | Device binding, secure key storage, bounded expiry, remote revocation on reconnect; extraction and clock rollback tests. |
| Grant replay/swapping | Signed opaque grant ID or equivalent, station and scope binding, expiry, nonce/revocation version; cross-device/store replay tests. |
| Client changes organization, employee, mode, or permissions | Server principal resolution and RLS using authoritative memberships/binding; adversarial tenant/store tests. |
| Owner becomes hidden cashier | Separate enrolling account and operator session; financial attribution and receipt/report tests in both modes. |
| Shared PIN escalates to manager | Shared allowlist, no manager identity, exact-operation step-up with real manager; denial tests for sensitive routes. |
| Switch during payment or unsynced work | Custody gate and original actor on durable operations; process-death and retry tests. |
| Stale employee, role, or policy | Versioned grants, online revalidation, bounded offline window; deactivation/revocation tests. |
| Browser key theft or XSS | Browser storage review, non-exportable key where feasible, short grants, CSP/security review; browser-specific proof before Web offline unlock. |
| Leaky audit or telemetry | Structured event codes and bounded dimensions; no PIN, tokens, device secret, email, or customer data in logs. |

## Ten product decisions accepted in principle

These values were proposed for review and accepted in principle by the user's
`PROCEED` reply on 2026-10-30. For decision 4, the user additionally chose to
retain offline unlock after reboot; the trusted-time mechanism remains open.
None has been encoded as a default yet.

| # | Open question | Proposed decision | Rationale |
| --- | --- | --- | --- |
| 1 | Multiple open drawer shifts per employee? | One, matching the current unique index. Shared-drawer policy permits multiple operators on one shift while preserving its named custodian. | Avoids ambiguous cash accountability. |
| 2 | Lock after every completed sale in high-risk profile? | Yes; off by default for ordinary individual mode, configurable by policy. | Limits walk-up access without slowing every low-risk sale. |
| 3 | Inactivity timeout? | Five minutes ordinary, one minute strict/high-risk, maximum 15 minutes owner-only. Background lock on by default. | Bounded unattended access. |
| 4 | Offline unlock lifetime? | Individual: at most eight hours after last online preparation; shared: disabled by default and at most two hours if later certified. Never renew offline. | Limits stolen-device exposure. |
| 5 | Shared customer search? | Off by default; allow only store-scoped, minimum-data search under explicit privacy policy. | Shared PIN has no individual accountability. |
| 6 | Discount step-up threshold? | Manager step-up above 10% or for any manual price, with a stricter organization override; shared mode needs step-up for any discretionary discount. | Simple starting rule pending merchant review. |
| 7 | Shared shift open/close? | No. Identifiable manager opens/closes and owns custody; shared operator can transact only under that active shift. | Keeps drawer accountability human. |
| 8 | Android biometric in v1? | Deferred until PIN and station certification. | Does not obscure operator identity or weaken recovery. |
| 9 | Web browsers in v1? | Current Chrome and Edge on managed desktop/tablet stations; certify exact versions. Web offline unlock stays off until key/storage proof. | Narrows browser security and lifecycle testing. |
| 10 | Legacy-client window? | Proposed 30-day maximum after pilot activation, with supported-version and unresolved-custody checks before enforcement. | Allows staged upgrades without indefinite bypass. |

## TSO-1 gate and next step

Gate result: **PASS — product choices and architecture are explicit**. The
trusted-time capability is a required design constraint, not a certification
claim. Hardware selection and physical proof remain **BLOCKED/NOT_RUN** for
TSO-7/9; unsupported devices fail closed for rebooted offline unlock. TSO-2
may begin with additive schema and compatibility work. Grant API and unlock UI
wait for their ordered slices.

## Slice report

| Field | Result |
| --- | --- |
| Campaign slice | TSO-1 |
| Starting commit | `a9b075b` |
| Working-tree overlap check | **PASS** — shift recovery isolated at `8947c62`; no implementation files changed in TSO-1 |
| Observed current behavior | Account-linked employee is current POS actor; no routine operator grant or shared attribution |
| Architecture decision | Four separate identities, first-class shared operator, capability-gated post-reboot offline unlock |
| Threats addressed | PIN guessing, stolen station, grant replay, scope swapping, hidden owner attribution, unsafe switching, stale policy, telemetry leakage |
| Changed files | This document only |
| Database/API/client compatibility | Additive and versioned design; no implementation yet |
| Tenant/store/RLS impact | Must preserve authoritative scope and adversarial tests in TSO-2/3 |
| Operator/shift/custody impact | Named custodian remains distinct from current operator; unsafe switches blocked |
| Offline impact | Certified trusted-time capability required after reboot; unsupported stations deny new offline work without deleting custody |
| Tests and exact results | **NOT_RUN** — documentation-only design; `git diff --check` **PASS** |
| Physical evidence | **NOT_RUN** — required in TSO-7/9 |
| Remaining limitations | No certified cross-reboot trusted-time hardware; no production rollout claim |
| Next smallest safe slice | TSO-2 additive schema and RLS foundation |
