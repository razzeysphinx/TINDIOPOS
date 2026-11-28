# TINDIO TSO-to-UPX next-chat handover

Status: **PRIMARY OPERATIONAL HANDOFF FOR THE NEXT CHAT**  
Prepared: **2026-11-28, Asia/Shanghai**  
Repository: `C:\Users\peral\Documents\PROGRAMMING\TINDIO POS`  
Branch: `TINDIO-PREPRODUCTION`  
Handoff commit before this document: `5324932182128870a5e8d51ee495cea03638a11c`

## 1. First instruction for the next chat

Read this file completely before planning or changing anything. Then read the
files in the authority list below that apply to the first active phase.

The active campaign is no longer “finish the old TSO-9 Android artifact.” The
user approved a requirements rebaseline named **UPX — Unified POS Experience**.
The immediate task is **UPX-0 — Rebaseline and release freeze**.

Do not:

- resume the final EAS production AAB build;
- mark TSO-9 GO;
- begin TSO-10;
- delete Supabase, a Neon project, a Neon branch, or recovery evidence;
- clear, uninstall, downgrade, or replace the connected Android application;
- invent passwords, support email addresses, approvals, screenshots, or release
  evidence;
- treat the old direct email/password mobile screen as the target experience;
- weaken tenant, store, station, operator, shift, offline, or financial custody
  boundaries for UI convenience.

Start by verifying `git status`, the current commit, live environment identity,
and device availability. Existing evidence is historical truth for what it
tested, not automatic certification of the new UPX contract.

## 2. Authority and precedence

This handoff is the primary operational index. It carries every relevant TSO
result into UPX but does not erase the underlying evidence.

Read in this order:

1. `AGENTS.md` at the repository root.
2. `apps/mobile/AGENTS.md` before changing Expo, React Native, EAS, or native
   Android code.
3. This handoff.
4. `docs/mobile-program/TINDIO_UNIFIED_POS_ACCESS_AND_UI_PHASE_PLAN.md`.
5. `docs/mobile-program/TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`.
6. `docs/mobile-program/TINDIO_POS_WEB_MOBILE_UI_SOURCE_OF_TRUTH.md`.
7. `docs/mobile-program/TINDIO_UI_CONVERGENCE_IMPLEMENTATION_HANDOFF.md`.
8. `docs/TINDIO_MOBILE_NEON_SOURCE_OF_TRUTH.md`.
9. `docs/architecture/ADR-0001-neon-only-auth-and-backend-boundary.md`.
10. TSO progress/evidence files named later in this document.

The downloaded original handover at
`C:\Users\peral\Downloads\TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`
was the original campaign source of truth. The repository copy is the working
reference. UPX is an additive, user-approved amendment to its access-mode and
UI decisions. Security, custody, attribution, offline, and isolation invariants
remain in force unless UPX explicitly strengthens or replaces a product choice.

For Web changes, this repository uses Next.js 16.3.1 with breaking differences.
Read the relevant installed documentation under `node_modules/next/dist/docs/`
before writing Next.js code, as required by `AGENTS.md`.

## 3. User-approved product direction

The user wants the mobile application to prioritize easy operation without
leaving a customer-facing POS unprotected.

### Initial access

- A user begins with an email already registered to a business.
- The email must be verified through a canonical passwordless method such as an
  approved one-time code or magic link. Typing an email alone is not proof.
- When there is exactly one valid business, store, or register choice, the app
  should skip unnecessary selection.
- Multiple valid choices must remain explicit; the client must never guess a
  tenant, store, or register.
- The device becomes a trusted station after authorized binding.
- Optional QR/device-code enrollment remains useful for remotely managed or
  enterprise stations, but it is not the only small-merchant path.

### Protection modes

1. **Owner quick access**
   - for a one-person business on an owner-controlled device;
   - device biometric or optional owner PIN for routine unlock;
   - named-owner attribution;
   - biometric, owner PIN, or account step-up for sensitive actions.
2. **Individual team PIN**
   - personal 4–12 digit PIN, six digits recommended;
   - named employee attribution;
   - identifiable manager approval for sensitive actions.
3. **Shared location PIN**
   - store/register-specific shared PIN;
   - honest `Shared register operator · <store>` attribution;
   - never valid for manager approval, Back Office, attendance, enrollment, or
     other sensitive authority.

There is no permanent “unprotected” mode. Every mode retains:

- one-tap **Lock POS**;
- inactivity and background lock policy;
- remote revocation;
- theft response;
- sensitive-action step-up;
- preserved transaction/outbox/recovery custody across locking or switching.

The older TSO-1 decision deferred biometrics. UPX supersedes that product choice
for owner-only convenience, subject to implementation and certification. The
older trusted-time, custody, attribution, and manager-approval requirements are
not weakened.

### Web/mobile parity

The user requires the Web POS to be **100% similar** to the mobile POS.

This means 100% parity-manifest coverage for:

- information hierarchy;
- terminology and messages;
- semantic tokens and component states;
- permissions and actions;
- catalogue, cart, checkout, receipt, shift, customer, operator, sync, and
  recovery flows;
- loading, empty, locked, offline, error, disabled, and success states;
- accessibility intent;
- financial results.

It does not mean identical pixel coordinates. The only normal differences are
responsive layout and real platform capabilities such as native biometrics,
camera permissions, secure storage, browser printing, and OS integrations.
Every difference must be listed in a platform-exception registry and tested.

Web remains Next.js/React DOM. Mobile remains Expo/React Native. Do not turn the
mobile app into a WebView or replace the Web app with React Native Web. Share
semantic contracts and tokens, not renderer-specific JSX.

## 4. UPX phase sequence

The complete approved plan is
`docs/mobile-program/TINDIO_UNIFIED_POS_ACCESS_AND_UI_PHASE_PLAN.md`.

| Phase | Purpose | Current state |
| --- | --- | --- |
| UPX-0 | Rebaseline and release freeze | **NEXT** |
| UPX-1 | Product contract and threat-model amendment | Not started |
| UPX-2 | Unified design and parity contract | Not started |
| UPX-3 | Canonical policy, identity, and station foundation | Not started |
| UPX-4 | Passwordless onboarding and device binding | Not started |
| UPX-5 | Mobile-first protection setup | Not started |
| UPX-6 | Unified lock, unlock, and operator switching | Not started |
| UPX-7 | Unified POS shell and navigation | Not started |
| UPX-8 | Catalogue, scanner, and cart parity | Not started |
| UPX-9 | Checkout, receipt, and operational parity | Not started |
| UPX-10 | Offline, recovery, theft, and lifecycle closure | Not started |
| UPX-11 | Accessibility, visual, and performance certification | Not started |
| UPX-12 | Release re-entry and controlled rollout | Not started |

Required order:

```text
UPX-0 → UPX-1 → UPX-2 → UPX-3 → UPX-4 → UPX-5
      → UPX-6 → UPX-7 → UPX-8 → UPX-9 → UPX-10
      → UPX-11 → UPX-12
```

Do not resume TSO-9 final artifact work until UPX-11 produces a new exact
candidate. UPX-12 re-enters TSO-9 certification and begins TSO-10 only after an
evidence-backed GO decision.

## 5. TSO status carried into UPX

No completed TSO work is discarded. UPX must reuse it rather than reimplement
parallel security or transaction engines.

### TSO-0 — PASS / closed

- Re-entry audit and active shift-recovery overlap were isolated.
- Shift recovery closed at commit `8947c62`.
- Baseline compatibility and focused recovery gates passed.
- Evidence: `docs/mobile-program/TSO_0_REENTRY_AUDIT.md`.

### TSO-1 — architecture decided; UPX product amendment required

- Four identities remain distinct: account, trusted station, current operator,
  and register shift.
- Backend authority, honest shared attribution, safe locking/switching, and
  preserved custody remain mandatory.
- The user explicitly chose **keep offline unlock after full reboot**, requiring
  certified post-reboot trusted time.
- UPX changes the earlier biometric deferral and mandatory-PIN product choice;
  it does not change the need for a protection boundary.
- Evidence: `docs/mobile-program/TSO_1_PRODUCT_CONTRACT_DRAFT.md`.

### TSO-2 — PASS

- Additive database/RLS foundation passed on isolated Neon branches.
- Migration `0020` begins the TSO access foundation.
- Evidence: `docs/mobile-program/TSO_2_DATABASE_FOUNDATION_PROGRESS.md`.

### TSO-3 — PASS

- Backend principal resolver, PIN/grant flows, station APIs, ownership, and
  security gates passed.
- It was not by itself a production-enablement gate.
- Evidence: `docs/mobile-program/TSO_3_BACKEND_PROGRESS.md`.

### TSO-4 — PASS

- Back Office policy configuration, shared-mode controls, permission profile,
  event history, secure PIN submission, and responsive browser proof passed.
- Proof data was removed and append-only protections restored.
- Evidence: `docs/mobile-program/TSO_4_BACK_OFFICE_PROGRESS.md`.

### TSO-5 — COMPLETE

- Web trusted-station, lock/unlock, operator switching, session behavior,
  checkout/recovery, and browser gates passed.
- Production station route/feature remains controlled by release scope.
- UPX will redesign its access and presentation surfaces without weakening the
  existing server boundary.
- Evidence: `docs/mobile-program/TSO_5_WEB_PROGRESS.md`.

### TSO-6 — PASS / closed

- Native station-first launch, individual unlock, manual/background lock,
  employee switch, revocation, custody, recovery, and data-preserving physical
  Android evidence passed.
- The retained October financial conflict was manager-reviewed and reconciled
  without clearing local data or fabricating a result.
- The physical phone retained its original install time and app data through
  same-signer upgrades.
- Evidence: `docs/mobile-program/TSO_6_NATIVE_PROGRESS.md`.

### TSO-7 — implemented; physical gate blocked

- Signed offline authority, server preparation/reconnect, Android verifier,
  durable storage, process persistence, replay, and exactly-once cash replay
  are implemented and passed automated/isolated proof.
- Realme RMX2189 does not expose certified
  `OFFLINE_POST_REBOOT_TRUSTED_TIME_V1`.
- Unsupported hardware must deny new offline work after reboot while preserving
  receipts, outbox entries, and recovery data.
- Do not silently mark this closed. UPX-10 must preserve or explicitly resolve
  it on supported hardware.
- Evidence: `docs/mobile-program/TSO_7_OFFLINE_OPERATOR_PROGRESS.md`.

### TSO-8 — COMPLETE; later promoted to canonical

- Receipt, sales, refund, cash, shift, audit, filters, export, shared/individual
  attribution, and exact financial reconciliation passed on proof.
- The original progress file ends before canonical promotion. TSO-9 later
  promoted migrations `0020`–`0058` to canonical Neon.
- Evidence: `docs/mobile-program/TSO_8_ATTRIBUTION_REPORTING_PROGRESS.md` and
  `docs/mobile-program/TSO_9_RELEASE_CERTIFICATION_PROGRESS.md`.

### TSO-9 — IN PROGRESS / formal NO-GO; paused for UPX

Passed evidence includes:

- backend station security/ownership 64/64;
- mobile station suite 14/14;
- full backend suite 863/863 at its recorded candidate;
- compact/desktop Web evidence;
- data-preserving Android upgrade and launch/resume evidence;
- canonical Neon migration promotion;
- EAS project/signing setup;
- canonical Neon Auth Web cutover;
- production Owner workspace authorization repair.

Still open before UPX rebaseline:

- trusted-time physical hardware gate;
- sustained low-end performance and J1 rebaseline;
- tablet, TalkBack, and large-text evidence;
- exact-candidate fresh install, authenticated lock, offline/online/restart,
  theft/revocation, rollback, and reconciliation;
- production-signed AAB and exact signer/hash evidence;
- deployed station certification scope;
- final GO decision.

UPX adds new access/UI requirements, so the old candidate must not be released.
Evidence: `docs/mobile-program/TSO_9_RELEASE_CERTIFICATION_PROGRESS.md` and
`docs/mobile-program/TSO_9_GO_NO_GO_REPORT.md`.

### TSO-10 — not started

- Controlled rollout and observation remain prohibited until TSO-9 is reopened
  by UPX-12 and reaches GO.

## 6. Canonical Neon production state

Canonical business authority:

- project: `divine-sound-41148108`;
- project name: `TINDIO R6 RECOVERY 2026-10-02`;
- canonical branch: `br-snowy-heart-b5nf6q3n`;
- branch name: `r6-clean-canonical-20261002`;
- database: `tindio_r6_recovery`;
- canonical Web origin: `https://tindiopos.vercel.app`.

Canonical migration state:

- migrations `0020`–`0058` promoted 39/39 on 2026-11-25;
- migration manifest SHA-256:
  `AE60377363C8B5D702A64F36E5FA124E7C314A4F7AC1B77968A8E163B162DB8D`;
- migration `0059_tso_neon_workspace_authorization_context.sql` promoted on
  2026-11-28;
- no migration-ledger table was introduced; verify objects directly;
- canonical has TSO policy/session/event, shared mode, attribution, audit,
  export, and the authenticated-only workspace authorization RPC.

Migration `0059`:

- function: `public.get_current_workspace_authorization_v1(uuid)`;
- `SECURITY DEFINER`, fail closed, self-scoped through canonical identity;
- execute allowed only to `tindio_authenticated`;
- public and anonymous execution denied;
- production Owner route verified after deployment.

Retained canonical branches, read-only inventory on 2026-11-28:

- `br-soft-pine-b5ut598c` — pre-TSO-9 `0020`–`0058` recovery state; retain;
- `br-spring-truth-b5fuy541` — TSO-9 migration replay; no expiry recorded;
- `br-old-sky-b5yjg2lq` — Auth cutover certification; scheduled to expire
  2026-12-02T03:08:19Z;
- `br-solitary-wind-b5dqy02i` — archived partial baseline;
- `br-lucky-sunset-b553a678` — historical root branch.

Deleted proof branch:

- `br-dawn-scene-b5itgcde` was deleted after canonical `0059` promotion and
  successful authenticated production verification. Do not reference it as a
  live environment.

### Current Neon project inventory

Three active projects existed in the read-only 2026-11-28 inventory:

1. `divine-sound-41148108` — canonical production business authority.
2. `billowing-night-36088699` — historical Phase-E Auth proof project; its
   `main` branch is archived.
3. `noisy-violet-27747237` — retained historical preproduction/source project;
   all listed branches are archived.

The earlier R9 project `morning-silence-91604301` was explicitly selected for
deletion and is no longer in the active inventory.

The user wants one Neon business database. UPX-0 must re-audit the two historical
projects and every retained canonical child branch. Do not delete or merge them
merely because they are archived. Classify recovery/evidence dependencies and
obtain exact destructive authorization for every deletion target.

## 7. Auth and provider state

Target architecture:

- Neon Auth is the sole intended production identity/session provider;
- canonical Neon PostgreSQL is the sole business authority;
- mobile SQLite is a device-local offline cache and custody store, not a second
  business database.

Current confirmed Web state:

- production Web Auth cutover to canonical Neon Auth is active;
- canonical Auth trusts `https://tindiopos.vercel.app`;
- localhost is not trusted in production;
- public signup is disabled;
- password reset revokes sessions;
- production login and secure session completion pass;
- user reported both target accounts claimed and both canary checks passed;
  treat that as user-reported evidence unless reverified.

The canonical public Auth base URL recorded in release configuration is:

`https://ep-wandering-voice-b5w9m9db.neonauth.c-7.us-east-2.aws.neon.tech/tindio_r6_recovery/auth`

Recent Web Auth commits:

- `0848b09` — redirect Neon cutover users to login;
- `97fd864` — complete Neon login after cookie round trip;
- `46cc756` — complete Neon login in route handler;
- `fefb819` — harden Neon session completion;
- `82774d3` — use full navigation for Neon login;
- `6dd9da4` — fix Neon workspace authorization context.

### Supabase boundary

Supabase project `srusdyalbknfkxckfqqo` was restored by the user during the
transition. It was not deleted in this campaign.

Do not claim “Supabase is fully gone” merely because the primary database and
Web Auth are on Neon. Historical code, compatibility paths, rollback evidence,
the PostgREST-shaped SDK adapter, and any remaining Realtime/storage behavior
must be audited first. The user does not want two business databases; canonical
business writes must remain Neon-only. Supabase retirement is permitted only
after verified feature parity, dependency removal, rollback evidence, and exact
owner authorization. Never copy canonical business data back into Supabase as
a second authority.

## 8. Production Web deployment and authorization repair

Current production deployment:

- Vercel project: `tindiopos`;
- production deployment: `dpl_GHFxtj1xnqBhkJxX78m6cWEbg826`;
- immutable URL: `https://tindiopos-4vuot78i3-razzeysphinx.vercel.app`;
- production alias: `https://tindiopos.vercel.app`;
- state: `READY`;
- deployed code commit: `6dd9da4f147c95e293e48bdcfdb34feb3a70b7e0`.

The defect was:

- the DAL read roles, permissions, stores, and features through separate
  JWT-scoped queries;
- an RLS-filtered intermediate empty result was treated as a legitimate empty
  permission set;
- a valid Owner was sent to `/workspace/no-access`.

The repair:

- migration `0059` added one provider-neutral authorization RPC;
- `src/lib/auth/dal.ts` consumes and validates the returned context;
- malformed results or employee mismatch fail closed;
- production session verification showed `/workspace` redirecting to
  `/back-office`, with Back Office and POS HTTP 200;
- the final verification window had no warning/error logs.

Evidence commits:

- `d9c0f4f` — record TSO-09 authorization promotion;
- `d5c2415` — close TSO-09 workspace authorization proof.

## 9. Android device and installed application state

Connected physical station at handoff preparation:

- serial: `TWIJVGS869RWBUGU`;
- model: Realme RMX2189;
- Android API: 30 / Android 11;
- display: 720×1600 at 320 dpi;
- font scale: 1.0;
- package: `com.tindio.pos`;
- version: `1.0.0`;
- versionCode: 23;
- first install: `2026-10-17 11:41:08`;
- last update: `2026-11-24 21:32:05`;
- camera permission currently denied;
- app data was not cleared, uninstalled, or replaced during the latest review.

ADB binary available on this workstation:

`C:\Users\peral\AppData\Local\Temp\tindio-platform-tools-20261116\platform-tools\adb.exe`

The device is authorized. Sandbox execution may fail trying to create
`\.android`; run the exact ADB binary with the required external permission so
it can use the existing user ADB key. Do not repurpose `$HOME` to work around
that failure.

Latest read-only/open-and-capture review:

- the existing app was already on the TINDIO sign-in screen;
- it displayed `Terminal readiness: PREPARATION REQUIRED`;
- it displayed direct email and password fields;
- no credential was entered;
- no device enrollment or app-data mutation was performed;
- capture paths are ignored test artifacts under
  `test-results/tso-09-android/01-current-installed-screen.*`.

This screen is not an acceptable target Play screenshot. It represents the old
enrollment fallback and directly motivated the UPX passwordless/adaptive access
rebaseline. Do not ask an ordinary cashier to use an account password. Under
UPX, account proof is initial setup; routine operation uses owner biometric,
individual PIN, or shared PIN according to policy.

## 10. Android/EAS release state

EAS identity:

- owner/project: `@razzeysphinx/tindio-pos`;
- project ID: `5aeaba14-efcb-4a48-a634-fef2e4432bcb`;
- Android package: `com.tindio.pos`;
- production build type: AAB;
- credential source: EAS remote;
- remote signing status: verified;
- signing verification time: `2026-11-25T08:06:45.703Z`;
- no private keystore, signing password, or private key was downloaded.

The current EAS production environment audit passed for:

- EAS identity;
- canonical HTTPS API origin;
- Neon Auth provider and cutover mode;
- managed Neon Auth base URL;
- public Auth origin;
- remote signing;
- candidate branding asset existence;
- listing copy existence;
- feature graphic existence;
- public-policy evidence file inventory.

Before UPX, the fail-closed release manifest remained blocked by:

- manifest approval;
- explicit branding approval;
- explicit listing approval;
- a real monitored support email;
- truthful phone screenshots.

The full Phase 24 evidence gate also remains intentionally incomplete for the
signed AAB, Play reviewer access, public policy verification, device/internal/
closed/pilot testing, scenarios, and production owner approval.

These are now secondary to UPX. Do not fill them using the obsolete UI. The
user was shown the candidate icon, adaptive mark, and feature graphic but did
not explicitly approve them and did not provide a support email. Never infer
those approvals from a generic “proceed.”

Files:

- `apps/mobile/production-release.json` — `status: BLOCKED`;
- `apps/mobile/eas.json`;
- `apps/mobile/app.json`;
- `docs/mobile-program/evidence/PHASE_24_GOOGLE_PLAY_RELEASE_EVIDENCE.json`;
- `docs/mobile-program/PHASE_24_GOOGLE_PLAY_RELEASE_RUNBOOK.md`.

## 11. Repository state and recent commits

Expected working tree at handoff creation: clean except for this new handoff
until it is committed.

Recent commits:

```text
5324932 plan unified POS access and UI campaign
d5c2415 close TSO-09 workspace authorization proof
d9c0f4f record TSO-09 authorization promotion
6dd9da4 fix Neon workspace authorization context
82774d3 use full navigation for Neon login
fefb819 harden Neon session completion
46cc756 complete Neon login in route handler
97fd864 complete Neon login after cookie round trip
0848b09 redirect Neon cutover users to login
685ab24 route web data access through Neon auth
97e71e9 add Neon account canary verification
18f7a20 record Neon account claim delivery
```

Do not reset, checkout over, or discard user changes. Inspect overlap first.

## 12. Verification already passed for the latest workspace repair

The `0059` authorization repair passed:

- isolated Neon function and privilege verification;
- fail-closed no-identity invocation;
- `pnpm.cmd test:architecture-neon-account-claim`;
- `pnpm.cmd web:typecheck`;
- `pnpm.cmd test:workspace-access`;
- `pnpm.cmd test:architecture-phase-e4-neon-web`;
- optimized `pnpm.cmd web:build` after allowing configured Google Font access;
- canonical migration verification;
- Vercel production deployment;
- authenticated production route/log verification.

The latest Android production hardening check passed 6/6. The mobile release
readiness and Phase 24 production evidence gates correctly failed closed; do not
turn those failures into PASS by entering invented data.

## 13. UPX-0 exact scope

UPX-0 is an audit/freeze phase. It should not begin by changing production
behavior.

Deliver:

1. Record starting commit, branch, dirty tree, deployment, canonical Neon, EAS,
   Supabase compatibility, and connected-device identity.
2. Inventory every existing mobile and Web POS screen, route, state, action,
   permission, component, and user-visible message.
3. Build the first parity matrix with columns for Web, mobile, backend contract,
   current difference, intended UPX behavior, and platform exception.
4. Inventory shared design tokens and divergent hard-coded presentation.
5. Identify all direct email/password enrollment surfaces and all existing
   Neon Auth capabilities without assuming a passwordless method exists.
6. Inventory owner, individual, shared, manager-approval, lock, switch,
   biometric, offline, revoked, expired, and preparation-required states.
7. Classify affected code and behavior as KEEP / HARDEN / EXTEND / REFACTOR /
   REPLACE / REMOVE / NEW.
8. Identify protected transaction, payment, receipt, inventory, shift, SQLite,
   outbox, custody, recovery, and idempotency paths that presentation changes
   must not alter.
9. Re-audit the three Neon projects, retained branches, and remaining Supabase
   dependencies without deleting anything.
10. Write the UPX-0 evidence report and architecture assertions that freeze the
    new starting boundary.

UPX-0 exit criteria:

- no unexplained dirty-tree overlap;
- current TSO-9 remains explicit NO-GO;
- the obsolete AAB workflow remains paused;
- every affected surface has a disposition and owner;
- security/custody invariants are enumerated;
- UPX-1 has a concrete, evidence-backed decision list.

## 14. Important implementation boundaries

- Do not create a second checkout, inventory, shift, reconciliation, or
  authorization engine for UPX.
- Do not make clients authoritative for tenant, store, permissions, employee,
  operator, shift, price, totals, or financial result.
- Do not store PINs, passwords, tokens, or offline verifiers in plaintext.
- Do not log credentials or interpolate them into screenshots/test reports.
- Preserve existing employee PIN hashes and manager PIN strength.
- Keep shared operator attribution honest.
- Locking/switching cannot erase accepted sales, carts, intents, receipts,
  outbox entries, conflicts, or recovery state.
- Preserve exactly-once transaction and inventory semantics.
- Mobile SQLite remains durable offline custody.
- Use Neon branches for migration proof before canonical promotion.
- Canonical schema changes must be represented in migration files.
- Production changes, destructive cleanup, Auth deletion, provider deletion,
  branch deletion, and release submission require exact authorization.
- Do not use Docker merely because older Supabase-local tests used it. Use it
  only when a still-required local integration gate explicitly needs it.

## 15. Evidence files to preserve

Core TSO:

- `docs/mobile-program/TSO_0_REENTRY_AUDIT.md`
- `docs/mobile-program/TSO_1_PRODUCT_CONTRACT_DRAFT.md`
- `docs/mobile-program/TSO_2_DATABASE_FOUNDATION_PROGRESS.md`
- `docs/mobile-program/TSO_3_BACKEND_PROGRESS.md`
- `docs/mobile-program/TSO_4_BACK_OFFICE_PROGRESS.md`
- `docs/mobile-program/TSO_5_WEB_PROGRESS.md`
- `docs/mobile-program/TSO_6_NATIVE_PROGRESS.md`
- `docs/mobile-program/TSO_7_OFFLINE_OPERATOR_PROGRESS.md`
- `docs/mobile-program/TSO_8_ATTRIBUTION_REPORTING_PROGRESS.md`
- `docs/mobile-program/TSO_9_RELEASE_CERTIFICATION_PROGRESS.md`
- `docs/mobile-program/TSO_9_GO_NO_GO_REPORT.md`
- `docs/mobile-program/TSO_STATION_SUPPORT_RUNBOOK.md`

UPX and UI:

- `docs/mobile-program/TINDIO_UNIFIED_POS_ACCESS_AND_UI_PHASE_PLAN.md`
- `docs/mobile-program/TINDIO_POS_WEB_MOBILE_UI_SOURCE_OF_TRUTH.md`
- `docs/mobile-program/TINDIO_UI_CONVERGENCE_IMPLEMENTATION_HANDOFF.md`

Architecture and migration:

- `docs/TINDIO_MOBILE_NEON_SOURCE_OF_TRUTH.md`
- `docs/architecture/ADR-0001-neon-only-auth-and-backend-boundary.md`
- `docs/architecture/TINDIO_IDENTITY_MAPPING_PLAN.md`
- `docs/architecture/TINDIO_TARGET_ARCHITECTURE.md`
- `docs/architecture/TINDIO_DEFERRED_COMPLETION_REGISTER.md`
- `database/migrations/0020_tso_access_foundation.sql` through
  `database/migrations/0059_tso_neon_workspace_authorization_context.sql`

## 16. Required reporting format for the next chat

For each UPX phase or slice, record:

- phase/slice and date;
- starting/ending commit;
- authority documents read;
- dirty-tree/overlap result;
- observed current behavior;
- KEEP / HARDEN / EXTEND / REFACTOR / REPLACE / REMOVE / NEW matrix;
- files and behavior changed;
- Auth, database, API, RLS, SQLite, offline, custody, and financial impact;
- Web/mobile parity impact;
- tests and exact results;
- screenshots/physical evidence when relevant;
- live environment identity when relevant;
- cleanup performed;
- open blockers and next smallest safe slice.

## 17. Completion truth

At this handoff:

- TSO-0 through TSO-6 are passed/closed for their recorded scope;
- TSO-7 implementation is present but the trusted-time physical gate is open;
- TSO-8 is complete and migrations are promoted to canonical;
- TSO-9 remains NO-GO and is paused for the UPX requirements rebaseline;
- TSO-10 has not started;
- canonical Neon business data and Web Auth are live;
- production Web Owner workspace access is repaired and verified;
- Supabase is not yet fully retired or deleted;
- three active Neon projects exist, only one is canonical;
- the Android phone is connected with the old versionCode 23 preparation/login
  experience and preserved data;
- no production-signed AAB has been built;
- UPX-0 is the only correct next phase.

The next chat must continue from this state. It must not restart the project,
repeat completed TSO implementation, or skip directly to UI coding without the
UPX-0 inventory and UPX-1 contract amendment.
