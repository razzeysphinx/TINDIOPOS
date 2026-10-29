# TSO-1 — Product contract and threat model (decision draft)

Status: **DRAFT — PRODUCT DECISIONS AND SECURITY DESIGN NOT APPROVED**
Date: **2026-10-30**
Starting commit: `a9b075b`
Inputs: `TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`,
`TSO_0_REENTRY_AUDIT.md`, and the authorities they identify.

This document makes the open choices reviewable. It does not authorize a schema,
API, Web, or Mobile change. The TSO-1 gate remains open until the decisions and
offline verifier design receive review. TSO-0's shift-recovery overlap was
closed separately at `8947c62`.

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

## Proposed policy and capability matrix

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

## PIN and grant policy proposal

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

## Ten product decisions proposed for owner review

These values are **proposals**, not implemented defaults. Each needs an explicit
approval or replacement before the TSO-1 gate closes.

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

Gate result: **BLOCKED — owner product decisions and offline verifier/security
review remain open**. The next step is to review the ten proposals, finalize
the capability and custody model, and approve a secure offline unlock protocol.
TSO-2 schema, grant API, and unlock UI must wait for this gate.
