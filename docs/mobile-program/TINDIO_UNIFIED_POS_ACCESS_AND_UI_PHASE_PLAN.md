# TINDIO unified POS access and UI phase plan

Status: **APPROVED DIRECTION; LOCAL IMPLEMENTATION IN PROGRESS; FORMAL GATES OPEN**
Decision date: 2026-11-28  
Campaign identifier: **UPX — Unified POS Experience**

## 1. Authority and relationship to existing plans

This plan is an additive amendment to:

- `TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`;
- `TINDIO_POS_WEB_MOBILE_UI_SOURCE_OF_TRUTH.md`;
- `TINDIO_UI_CONVERGENCE_IMPLEMENTATION_HANDOFF.md`;
- the existing TSO-0 through TSO-10 implementation and evidence.

It does not erase completed security, custody, attribution, offline, or UI work.
It changes the product contract before the current TSO-9 release candidate is
certified:

1. initial mobile access should be simple for a registered business user;
2. everyday POS protection adapts to owner-only, individual-team, or shared
   operation;
3. an owner-only station may use device biometrics instead of an app PIN;
4. team and shared devices retain PIN protection and honest attribution;
5. Web and native mobile POS must satisfy one complete presentation and
   workflow contract.

The current production-signed Android artifact gate remains paused. Building a
final artifact against the superseded access and UI contract would create
evidence that must immediately be discarded.

## 2. Meaning of 100% Web/mobile similarity

TINDIO will measure 100% parity through a required parity manifest, not by
forcing identical pixels onto different screen sizes.

The following must match across Web and mobile for every supported POS flow:

- information hierarchy;
- terminology and helper text;
- semantic colors, typography, spacing, radii, elevation, and iconography;
- component states and validation;
- permissions and action availability;
- catalogue, cart, checkout, receipt, shift, customer, operator, sync, and
  recovery workflows;
- loading, empty, offline, error, locked, disabled, and success states;
- financial calculations and transaction results;
- accessibility names and action intent.

Only these differences are permitted without being treated as parity defects:

- responsive composition: phone stack/sheet, tablet split view, desktop pane;
- native camera, biometric, secure-storage, notification, and OS-permission UI;
- browser-specific keyboard, printing, and device APIs;
- platform navigation conventions that do not change the workflow or result.

Every permitted difference must be listed in the parity manifest with a reason,
owner, and test. Unlisted differences fail the gate.

Web remains Next.js/React DOM and mobile remains Expo/React Native. The clients
share contracts and semantic tokens, not renderer-specific JSX.

## 3. Target access model

### Initial access

```text
Enter a registered business email
→ prove control with an approved passwordless method
→ resolve the business membership
→ select a business only when more than one is available
→ select a store/register only when more than one valid choice is available
→ bind the device as a trusted POS station
→ choose how the station is used
```

An email address by itself is not authentication. The approved passwordless
method must prove mailbox or account control and must be implemented through
the canonical Auth provider. Public account creation remains separate from
sign-in and invitation policy.

### Protection modes

| Mode | Intended user | Routine unlock | Attribution | Sensitive actions |
| --- | --- | --- | --- | --- |
| Owner quick access | One-person business on an owner-controlled device | Device biometric or optional owner PIN | Named owner | Biometric, owner PIN, or account step-up |
| Individual team PIN | Multiple employees | Personal 4–12 digit PIN; 6 digits recommended | Named employee | Identifiable manager PIN/approval |
| Shared location PIN | Small team accepting reduced attribution | Store/register-specific shared PIN | Honest shared-operator label | Identifiable manager PIN/approval |

Every mode retains a one-tap **Lock POS** action, configurable inactivity lock,
background lock policy, remote revocation, and theft response. “No protection”
is not a separate mode. Owner quick access replaces repetitive app PIN entry
with a device-bound biometric while preserving a lock boundary.

## 4. Phase plan

### UPX-0 — Rebaseline and release freeze

Deliver:

- freeze the current Android production-artifact workflow;
- record the exact repository, deployed Web, canonical Neon, installed Android,
  and evidence state;
- inventory existing TSO and MOB-13 implementation that must be kept;
- identify obsolete email/password and divergent Web/mobile surfaces;
- create the initial screen, state, action, and route parity manifest;
- record protected transaction, SQLite, outbox, custody, and financial paths.

Exit gate:

- no unexplained dirty-tree overlap;
- current release remains explicitly NO-GO rather than silently reclassified;
- every affected surface has an owner and KEEP / HARDEN / EXTEND / REFACTOR /
  REPLACE / REMOVE / NEW decision.

### UPX-1 — Product contract and threat-model amendment

Deliver:

- finalize owner, team, and shared protection modes;
- define passwordless sign-in, invitation, account-claim, and recovery rules;
- define when store/register selection may be skipped or auto-selected;
- define biometric fallback, lock timing, background behavior, and step-up;
- define owner-only attribution and the exact shared-operator label;
- update the threat model for stolen devices, mailbox compromise, PIN guessing,
  shared secrets, offline expiry, and customer walk-up access;
- update the handover verification matrix and stop conditions.

Exit gate:

- no mode permits anonymous financial activity;
- no short PIN can enroll an unknown device;
- sensitive actions always resolve an identifiable authorized manager;
- the amended contract is reflected in automated architecture assertions.

### UPX-2 — Unified design and parity contract

Deliver:

- one framework-neutral semantic-token package;
- one POS component/state specification;
- one navigation and information-architecture map;
- one cashier-language glossary;
- one machine-readable Web/mobile parity manifest;
- reference frames for phone, tablet, compact Web, and desktop Web;
- explicit platform-exception registry.

Exit gate:

- every supported screen, state, action, and message is mapped on both clients;
- parity manifest coverage is 100%;
- no renderer-specific implementation is falsely shared across platforms.

### UPX-3 — Canonical policy, identity, and station foundation

Deliver:

- audit existing `pos_access_policies`, station credentials, operator sessions,
  identity links, and role permissions before adding schema;
- extend only the missing policy fields for the three protection modes;
- add passwordless enrollment/claim contracts if canonical Auth requires them;
- preserve one organization/store/register station identity;
- maintain append-only access and attribution events;
- add compatible migrations, RLS, grants, and rollback evidence on an isolated
  Neon branch before canonical promotion.

Exit gate:

- cross-tenant, cross-store, replay, and privilege-escalation tests pass;
- existing employees, PIN hashes, sales, shifts, outbox, and device enrollment
  remain intact;
- no Supabase-only identity assumption is introduced.

### UPX-4 — Passwordless onboarding and device binding

Deliver:

- registered-email entry and canonical passwordless verification;
- safe non-enumerating responses for unknown/unavailable accounts;
- automatic organization resolution when exactly one membership is valid;
- automatic store/register selection only when exactly one authorized choice
  exists;
- concise selection UI for multiple valid choices;
- trusted-station confirmation and recovery;
- optional QR/device-code enrollment for remotely managed or enterprise setup;
- clear revoked, retired, offline, and preparation-required states.

Exit gate:

- no password is required for ordinary POS onboarding when the approved
  passwordless provider is available;
- authentication cannot silently enroll the wrong tenant/store/register;
- reinstall and revocation return to a safe enrollment state.

### UPX-5 — Mobile-first protection setup

Deliver:

- a short “How is this device used?” setup step;
- owner quick access configuration with biometric capability/fallback checks;
- individual-team PIN configuration;
- shared-location PIN configuration and accountability warning;
- inactivity/background-lock presets with an advanced override;
- one-tap preview of the resulting lock/unlock experience;
- accessible recovery and manager-help paths.

Exit gate:

- the default path is usable without training;
- lower-accountability choices require explicit acknowledgement;
- secrets never appear in logs, screenshots, analytics, or APIs.

### UPX-6 — Unified lock, unlock, and operator switching

Deliver on both Web and mobile:

- the same station identity header;
- the same individual/shared/owner lock states;
- the same large numeric PIN interaction where PIN applies;
- recent-operator convenience without exposing sensitive employee data;
- one-tap lock and switch-employee actions;
- manager step-up overlay;
- online/offline/expired/revoked/locked-out presentation;
- automatic and background lock behavior;
- consistent audit events and operator-grant lifecycle.

Exit gate:

- parity manifest passes for every access state;
- employee switching does not sign out or re-enroll the station;
- the enrolling account is never silently recorded as every cashier.

### UPX-7 — Unified POS shell and navigation

Deliver:

- identical semantic header, station/store identity, connectivity, shift, and
  operator controls;
- identical navigation destinations and permission visibility;
- phone bottom navigation/sheets, tablet split layout, and desktop panes based
  on the same information hierarchy;
- consistent loading, empty, disabled, offline, error, and recovery states;
- removal of engineering-only language from cashier surfaces.

Exit gate:

- no supported destination exists on one client without a mapped equivalent or
  approved platform exception;
- compact Web and native phone flows require the same conceptual steps.

### UPX-8 — Catalogue, search, scanner, and cart parity

Deliver:

- product/category/search presentation;
- variants, modifiers, pricing, units, availability, and stock signals;
- camera/manual/HID scan entry with platform-appropriate adapters;
- cart line editing, notes, quantities, discounts, taxes, and totals;
- phone cart sheet, tablet/desktop cart pane, and equivalent validation;
- identical unavailable/offline/duplicate-scan behavior.

Exit gate:

- shared golden scenarios produce identical cart and financial results;
- screenshot and interaction parity gates pass across required viewports.

### UPX-9 — Checkout, receipt, and operational workflow parity

Deliver:

- customer selection/creation;
- payment eligibility and tender selection;
- online/offline cash boundaries;
- checkout progress, success, failure, retry, and unknown-result recovery;
- receipt detail, search, delivery, reprint, refund, and exchange boundaries;
- shift, cash movement, time clock, ticket, transfer, and approval workflows;
- the same plain-language messages and permission gates.

Exit gate:

- identical backend contracts and financial results across clients;
- no duplicate charge, sale, stock movement, receipt, shift, or outbox event;
- unsupported hardware/payment paths remain honestly disabled.

### UPX-10 — Offline, recovery, theft, and lifecycle closure

Deliver:

- device-bound encrypted offline operator verification;
- bounded authorization expiry and trusted-time handling;
- restart/process-death recovery;
- reconnect, resnapshot, reconciliation, and exactly-once replay;
- device revocation, employee deactivation, PIN reset, and mode-change behavior;
- source-of-truth decision for offline owner biometric behavior;
- Web offline limitations presented consistently and honestly.

Exit gate:

- offline activity cannot outlive the approved policy window;
- revocation and deactivation converge correctly;
- unresolved financial custody survives upgrade and rollback.

### UPX-11 — Accessibility, visual, and performance certification

Deliver:

- automated component, contract, route, and parity tests;
- screenshot evidence for phone, tablet, compact Web, and desktop Web;
- TalkBack and keyboard-only campaigns;
- large-text, contrast, touch-target, focus, and error-announcement evidence;
- sustained low-end Android performance and Web performance evidence;
- physical rotation, background, lock, switch, and recovery tests;
- zero unapproved parity-manifest differences.

Exit gate:

- all automated gates pass on an exact frozen commit;
- physical evidence uses the exact candidate artifact;
- 100% parity manifest coverage and zero unexplained mismatches.

### UPX-12 — Release re-entry and controlled rollout

Deliver:

- resume TSO-9 from a new frozen candidate;
- produce the production-signed AAB and immutable Web deployment;
- record hashes, build IDs, signer fingerprint, versions, migration manifest,
  and environment identity;
- repeat security, isolation, accessibility, performance, financial,
  fresh-install, upgrade, offline, theft, revocation, and rollback campaigns;
- update the GO/NO-GO decision;
- begin TSO-10 only after GO.

Exit gate:

- exact-artifact evidence is complete;
- no emergency stop condition is present;
- rollout remains staged, observable, and reversible.

## 5. Required implementation order

The phases are sequential at their contract boundaries:

```text
UPX-0 → UPX-1 → UPX-2 → UPX-3 → UPX-4 → UPX-5
      → UPX-6 → UPX-7 → UPX-8 → UPX-9 → UPX-10
      → UPX-11 → UPX-12
```

After UPX-2, independent Web/mobile component implementation may run in
parallel only when both sides consume the same frozen contract and are merged
through the same parity gate. Database promotion, production flags, final EAS
builds, and rollout remain deliberate sequential operations.

## 6. Per-phase evidence discipline

Every phase must record:

- starting and ending commit;
- source-of-truth references;
- KEEP / HARDEN / EXTEND / REFACTOR / REPLACE / REMOVE / NEW decisions;
- changed files and behavior;
- database, Auth, API, SQLite, offline, custody, and financial impact;
- automated commands and exact results;
- Web/mobile visual evidence where presentation changed;
- physical-device evidence where native lifecycle behavior changed;
- canonical-versus-proof environment identity;
- remaining blockers and explicit stop conditions.

## 7. Immediate next action

Start **UPX-0**. Do not continue the final production AAB workflow until UPX-11
has produced a new exact candidate and UPX-12 reopens TSO-9 release
certification.


## 2026-11-29 implementation checkpoint — Batch B

Web and native station selling now have a local implementation of complete,
bounded catalog browsing for the supported fixed-price cash path. The existing
favorites configuration, camera scanner and financial custody are reused.
Migration 0063 is isolated-proof only and the browse service defaults off.
Modifiers, variable-price/fractional workflows and store-price alignment remain
in Batch F before exposure; offline closure is D, iOS is E and certification is G.
No APK/device or release certification was performed in this batch.

Evidence and next-phase prerequisites are in the user-adopted workspace handover
and outputs/TINDIO_CATALOG_WORKSPACE_BATCH_REPORT.html in the Codex workspace.
Next: Batch C / UPX-3–6 startup and team onboarding, with public signup disabled,
email-code setup gated by its outstanding session proof, and custody retained.
Formal UPX gates and TSO-9 NO-GO remain unchanged.


## 2026-11-30 implementation checkpoint — Batch C / startup and team access

Prepared, enrolled Web and native stations open to TINDIO branding, “Enter PIN,” masked dots and a flat number pad. Register/employee selection and a separate Unlock action are absent from the normal lock screen. Correct completion opens POS automatically. An explicitly configured four-digit individual policy uses a separate, unique POS-only credential and server-owned employee resolution. Existing stronger approval/attendance PINs and owner quick-access policy remain separate. Legacy unknown-length PIN recovery is behind Help; never guess credential prefixes.

Account/team onboarding is implemented behind default-off flags. Existing identity mapping, invitation acceptance, business bootstrap and assigned permissions remain authoritative; public signup stays disabled. Existing financial custody blocks account/setup changes. Unreadable station storage goes to recovery rather than fresh enrollment. C02 controlled-inbox valid-session proof is pending.

Local proof includes actual Next Web and installed Realme preview execution with synthetic station data, focused backend/native checks, rollback-only isolated SQL and source/privilege checks. This does not certify live auth, concurrent sessions, offline closure, iOS or production readiness. Formal UPX-2/TSO-9 gates remain open; release is NO-GO.

Next implementation batch: D / UPX-10, offline capability and recovery closure. Reuse existing manifests, SQLite/IndexedDB outboxes and same-key reconciliation; preserve unknown results, original employee/device/register custody and current permissions. C02 activation proof remains a separate gate. iOS E; workflow completeness F; comprehensive certification G; approved release H. The full evidence index is TINDIO_STARTUP_ONBOARDING_BATCH_EVIDENCE.json beside the adopted handover.

## 2026-11-30 implementation checkpoint — Batch D recovery

Web/native prepared stations now bound the complete station request and response-body read to 15 seconds. Transport loss locks the local view, preserves saved cart/payment custody and offers a connection check. Browser online/offline hints do not grant authority. Reconnect verifies current station policy and requires a fresh PIN. Normal online startup retains the PIN-only screen.

Android reconnect now calls the existing offline-manifest revalidation path. Policy/permission/revocation mismatches retire authority metadata before native verifier cleanup; a four-digit, owner/shared or disabled-offline policy cannot retain an earlier eligible offline manifest. Uncertain transport preserves the original bounded metadata without extending it. Corrupt storage fails closed. Financial storage inspection failure cannot prevent known authority revocation, and no financial record is deleted by revocation.

Prepared-station replay reuses the existing single-flight outbox, original event/key/employee/sequence and server replay endpoint. It processes at most three consecutive station events per recovery pass, stops at earlier legacy account work, and cannot adopt a replacement device credential. Permanent denials require review; transient/unknown delivery retains the same retry identity and backoff. Unresolved legacy sales block new station payments/drawer changes and local reservations. Native guards share the SQLite transaction for cart/checkout/pay-in reservation; Web retains a read-only IndexedDB inspection, with cross-database/tab atomicity still a certification gate.

**Batch D is not complete for offline selling.** The Android certified post-reboot trusted-time/counter provider remains unavailable; no phone clock substitute, offline card processing, four-digit offline exception or owner/shared offline authority was enabled. Prepared-station offline selling UI and scoped catalog/shift/inventory snapshot handoff are not wired to the retained engine. The capability matrix is TINDIO_PREPARED_STATION_OFFLINE_CAPABILITIES.json in this directory. Current prepared-station sale acceptance remains online-only.

Actual local Next and Realme preview checks cover connection loss, original cart preservation and fresh-PIN recovery. The phone also survives process death while disconnected; it takes no payment. The Web synthetic lost-response sale is recovered by outcome lookup without resubmission. These are focused implementation proofs, not live financial, trusted-hardware, iOS, reboot/theft/rollback or comprehensive certification. SQLite 17 and IndexedDB 3/5 remain unchanged; no database migration, provider change or canonical mutation was made.

Next phase: finish D's offline authorization prerequisites and the cached station-selling bridge. First resolve the unavailable secure-time provider or explicitly approve a revised offline contract, settle four-digit offline eligibility, and reuse the existing scoped catalog/shift/inventory, custody and replay logic. Then continue E / iOS implementation; F / workflow completeness; G / comprehensive certification; H / approved release. C02 account/email session proof and TSO-9 NO-GO remain open.
