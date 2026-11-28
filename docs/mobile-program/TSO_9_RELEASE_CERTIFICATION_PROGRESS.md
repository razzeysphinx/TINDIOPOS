# TSO-9 security, accessibility, performance, and release certification

Source of truth: `TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`, TSO-9. This record does not weaken physical or release-freeze gates.

## Slice 1 — certification inventory and automated adversarial baseline, 2026-11-19

Campaign slice: TSO-9 Slice 1
Starting commit: `8970a898db1b8632455f20a9fac3a2597cb8f021` (`TINDIO-PREPRODUCTION`)
Working-tree overlap check: the TSO-6 through TSO-8 implementation remains intentionally uncommitted; no unrelated user change was reverted.
Observed current behavior: station security and accessibility suites pass. ADB currently exposes no connected Android station. The exact certified commit/artifact gate therefore remains open.
Architecture decision: certify the current branch in non-mutating layers first; do not promote migrations to canonical Neon or claim physical/release completion from static evidence.
Threats addressed: brute-force/lockout response contracts, station/device/actor swapping, tenant/store scope drift, revoked/expired grants, replay/idempotency reuse, shared-mode privilege escalation, secret interpolation, and offline authority drift.
Database/API/client compatibility: no database or API migration was added in this slice. Two legacy static checks were updated to follow existing TSO indirection (`PosEntry`) and the named device-validation RPC constant without relaxing their security assertions.
Tenant/store/RLS impact: none.
Operator/shift/custody impact: none.
Offline impact: none.

### Automated results

- Backend station security and ownership: **PASS — 64/64**.
- Mobile station lock, migration, offline authority, custody, and reconnect: **PASS — 14/14**.
- Responsive accessibility, large-text/keyboard reachability, safe-area, live-region, minimum-target, and custody-preservation checks: **PASS**.
- H4 rollback evaluator fail-closed contract: **PASS — 4/4**.
- Phase 22 performance instrumentation/no-payload-logging contract: **PASS — 3/3**.
- Legacy Phase 7 POS boundary assertion: implementation secure; assertion updated to follow `PosEntry` to `PosV2TerminalShell`.
- Legacy Phase 21 device-validation assertion: implementation secure; assertion updated to validate the parameterized `POS_SYNC_DEVICE_RPC` call.
- Repository migration-order check: **PASS** after sorting tracked and untracked migration paths before asserting the canonical `0002`–`0058` sequence.
- Backend workspace dependency boundary: **PASS** with the existing pinned `pg@8.23.1` Neon runtime explicitly certified.
- Full backend build/test after fixing the TSO-8 test's working-directory assumption: **PASS — 863/863**.
- Current web responsive evidence: **PASS** against a local Next.js production build from frozen release candidate `b5e1228ba35d3c4c745dbd9268dc8d74a8c40f3e` at 390×844 compact and 1280×900 desktop, with no horizontal overflow. Captures and manifest are under `test-results/tso-09-web/`; the runner uses synthetic Playwright route interception and performs no backend writes.
- Exact-commit compile gates: **PASS** for web/shared TypeScript, mobile TypeScript, and the optimized Next.js production build (95 static/dynamic page entries generated). This proves buildability, not a deployed or signed artifact identity.
- Frozen release-candidate commit: **PASS — `b5e1228ba35d3c4c745dbd9268dc8d74a8c40f3e`**. Exact-commit recertification passes web/shared TypeScript, mobile TypeScript, backend station 64/64, mobile station 14/14, the optimized Next.js production build, and compact/desktop responsive evidence. No signed Android or deployed web artifact has been certified yet.
- Full static catalogue: **274/276 commands pass after harness recertification**. The two remaining command failures are the same intentional J1 performance-baseline gate (`test:architecture-phase-j1-performance-baseline` and its aggregate `test:architecture-phase-j`). The Docker source-connectivity check is now correctly classified as a local-database integration test rather than an unattended static test.
- Repaired legacy guard set: **PASS — 52/52**, including explicit post-D Auth/TSO route inventory, provider-neutral claims verification, `PosEntry` V2 indirection, TSO-8 operator terminology, IndexedDB v5, and durable active-station enrollment.
- Phase J1 repository-count baseline: **FAIL / requires recertification**. The tracked runtime grew from 666 to 717 source files, database callsites from 401 to 427, and client factories from 174 to 179 during later feature delivery. This is not accepted as low-end-device performance evidence.

### Existing physical evidence accepted as supporting evidence

- TSO-6 physical Android launch, individual unlock, manual/background lock, employee switch, and revocation: **PASS** on Realme RMX2189 / Android 11 without clearing app data.
- Earlier in-place upgrade, fresh-install, binary rollback, offline restart, and custody preservation campaigns remain useful supporting evidence, but they are not an exact artifact certification for the current uncommitted TSO tree.
- TSO-7 trusted-time clock/reboot certification: **BLOCKED** pending supported Android hardware/provider; production offline operator UI remains disconnected.

### Exact Android candidate evidence, 2026-11-24

- Tracked candidate commit: **`917f4b2`**, derived from implementation release candidate `b5e1228ba35d3c4c745dbd9268dc8d74a8c40f3e` with Android `versionCode` 23.
- Local physical-test APK: `com.tindio.pos`, version `1.0.0` (`23`), 75,652,718 bytes, SHA-256 **`7A1F2208B72942771CC5869E505489AF2A9165E3055BC602EC600BCE46FD69BB`**.
- Signing gate: **PASS for in-place physical testing**. The candidate and installed versionCode 22 APK have the same certificate SHA-256, `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. The certificate is Android Debug and is **not** accepted as a production release signer.
- Device: Realme RMX2189 / Android 11, 720×1600 at 320 dpi, normal font scale.
- Data-preserving upgrade: **PASS** using only `adb install -r`. Version advanced from 22 to 23; `firstInstallTime` remained `2026-10-17 11:41:08`; package signature identity remained `[51ed3f60]`. No uninstall, clear-data, or downgrade operation was used.
- Runtime smoke: **PASS**. Cold launch completed in 2,924 ms; hot foreground resume completed in 144 ms; the process remained alive across background/foreground; no fatal Android or React Native error matched the post-launch process log scan.
- UI evidence: **PASS for unauthenticated launch/readability**. The app rendered the TINDIO sign-in screen and explicitly reported `Terminal readiness: PREPARATION REQUIRED` and that offline access was not prepared. The capture and UI hierarchy are retained under `.tmp/tso9-physical-evidence/` on this workstation.
- Authenticated lock, offline/online/restart, theft/revocation, rollback, TalkBack, and large-text campaigns remain open for this exact candidate because the preserved app state is logged out and no certified live manager session was supplied. No credentials were invented or embedded to bypass that gate.

### Finalization audit, 2026-11-25

- Current tracked candidate commit: **`2fb9376f9ea1ea59bebe626666a4961a6fcd86c3`**. The Android APK identity remains `com.tindio.pos` version `1.0.0` (`23`), SHA-256 **`7A1F2208B72942771CC5869E505489AF2A9165E3055BC602EC600BCE46FD69BB`**.
- Web deployment identity: Vercel deployment **`dpl_7QxopiUN1tNL9ZsLLegzY7DDpJFk`**, immutable URL `https://tindiopos-94cly5hby-razzeysphinx.vercel.app`, production alias `https://tindiopos.vercel.app`. The deployment reached `READY` from the current tracked candidate.
- Deployed station capture remains **BLOCKED by the certified production scope**, not by a build failure: `/pos/station` returns 404 while `TINDIO_TSO_5_WEB_ENABLED` remains disabled, and Vercel Authentication protects the deployment. The production flag was intentionally not enabled before GO.
- Realme RMX2189 repeat launch sample: three cold launches completed in **2,078 ms, 2,068 ms, and 2,170 ms**. Post-launch memory was **137,170 KB total PSS**, **250,498 KB total RSS**, and **403 KB swap PSS**. This is supporting logged-out launch evidence only.
- The small initial-frame sample reported **8/13 janky frames (61.54%)**, with p50 **24 ms**, p90 **89 ms**, and p95/p99 **150 ms**. This does not satisfy sustained low-end performance certification and does not justify rebaselining J1.
- The device remained at normal font scale `1.0`. Android/OEM permissions rejected the attempted ADB font-scale change, so no large-text pass is claimed and no device font setting was changed. TalkBack is installed, but the exact-candidate interaction campaign remains open.
- Current repository-count baseline is **735 runtime source files, 430 database query callsites, and 179 runtime client factories**. The J1 baseline remains deliberately failing pending sustained physical evidence.
- Canonical Neon read-only audit: project `divine-sound-41148108`, branch `br-snowy-heart-b5nf6q3n`, database `tindio_r6_recovery` has no migration-ledger table and does not contain the TSO access-foundation objects introduced by migration `0020` (`pos_access_policies`, `pos_operator_sessions`, or `pos_access_events`). Therefore migrations `0020` through `0058` are **not certified as applied to canonical Neon**. No canonical write was performed.
- Isolated migration rehearsal: **PASS — 39/39** on branch `br-spring-truth-b5fuy541` (`tso9-migration-replay-20261125`), cloned from canonical Neon. Migrations `0020` through `0058` were applied in order with one transaction per file. Terminal catalog checks confirm the `0020` access-policy/session/event objects, `0039` shared-mode control, `0057` audit-history function, `0058` organization-export function, and sales/shift attribution columns. Backend station/TSO-8 build and targeted suite pass **80/80** after the replay. Canonical branch `br-snowy-heart-b5nf6q3n` remains unchanged.
- Canonical migration promotion, 2026-11-25: **PASS — 39/39** on project `divine-sound-41148108`, branch `br-snowy-heart-b5nf6q3n`, database `tindio_r6_recovery`, after explicit production authorization. Recovery branch `br-soft-pine-b5ut598c` preserves the pre-promotion state at parent LSN `0/650D578`. The promoted `0020`–`0058` manifest contains 39 files with deterministic SHA-256 **`AE60377363C8B5D702A64F36E5FA124E7C314A4F7AC1B77968A8E163B162DB8D`** from Git commit `7208fe51e15ad7cf16f2ecf81dfa17920b821cca` (migration tree `008599a30d7c27b5047e1521878e67bb19b12d18`). Post-promotion checks match the rehearsal branch for 2 organizations, 2 stores, 2 employees, 1,115 sales, 3 shifts, and zero new policy/session/event rows; all terminal objects are present and there are zero unvalidated public/private constraints.
- Production Android packaging remains **BLOCKED** by `apps/mobile/production-release.json`: canonical Auth hardening, approved branding/listing screenshots, support email, and public-policy evidence are incomplete. The debug-signed APK cannot be promoted as a production artifact.
- EAS project identity, 2026-11-25: **PASS**. Project `@razzeysphinx/tindio-pos` (`5aeaba14-efcb-4a48-a634-fef2e4432bcb`) was created and linked to `apps/mobile/app.json`; `apps/mobile/production-release.json` records the same owner/project.
- EAS-managed Android signing, 2026-11-25: **PASS / CONFIGURED** after separate explicit authorization. EAS generated and retained the production keystore; no private key, password, or keystore file was downloaded or written to the repository. The non-secret verification time is `2026-11-25T08:06:45.703Z`. An actual production AAB and its public signer certificate fingerprint remain to be produced and inspected after the production build environment passes its fail-closed gate.
- Provider-neutral production release gate, 2026-11-25: the stale Supabase-only origin/key requirement was replaced with exact canonical Neon Auth provider, managed base URL, cutover-mode, and public-origin checks. The EAS production environment now contains only the required non-secret public values and keeps `EXPO_PUBLIC_TINDIO_STATION_ACCESS_ENABLED=false`. With those values injected, infrastructure checks pass; manifest approval, branding/listing approval, support email, and truthful phone screenshots remain blocked.
- Canonical Neon Auth hardening, 2026-11-25: **PASS for the explicitly approved controls**. Branch `br-snowy-heart-b5nf6q3n` now trusts only `https://tindiopos.vercel.app`, disallows localhost, disables new public signup, revokes sessions after password reset, and uses application name `TINDIO`. Email verification remains disabled temporarily because both existing Auth users are unverified. Identity readiness remains **BLOCKED**: canonical Auth has 2 users but only 1 Neon identity link. No user or identity row was changed or deleted.
- Deployed Web Auth cutover, 2026-11-28: **ACTIVE on canonical Neon Auth**. Production login and secure-session completion now pass after the cookie-round-trip and full-navigation fixes in commits `fefb819` and `82774d3`, deployed as `dpl_3FMAXFsQh73yk9wXjmLVe8shU8E7` at `https://tindiopos.vercel.app`.
- Workspace authorization defect, 2026-11-28: the linked Owner reaches `/workspace/no-access` because the Web DAL resolves roles and permissions through separate JWT-scoped table reads and treats an RLS-filtered empty intermediate result as a valid empty permission set. The canonical employee, Owner role, and 65 permissions are present; no account or role mutation is required.
- Isolated authorization repair, 2026-11-28: **PASS on branch `br-dawn-scene-b5itgcde`**. Migration `0059_tso_neon_workspace_authorization_context.sql` adds a self-scoped `SECURITY DEFINER` RPC executable only by `tindio_authenticated`; the no-identity path fails closed with `IDENTITY_UNMAPPED`. The DAL now consumes this single provider-neutral authorization boundary and rejects malformed or employee-mismatched results. Architecture, workspace-access, Phase-E4, TypeScript, and optimized production-build gates pass.
- Canonical authorization promotion, 2026-11-28: **PASS / CLOSED**. After exact authorization, migration `0059` was applied transactionally to project `divine-sound-41148108`, branch `br-snowy-heart-b5nf6q3n`, database `tindio_r6_recovery`. Post-promotion checks confirm `SECURITY DEFINER`, execution granted to `tindio_authenticated`, execution denied to public/anonymous roles, and fail-closed `IDENTITY_UNMAPPED` behavior without a JWT. Commit `6dd9da4f147c95e293e48bdcfdb34feb3a70b7e0` is deployed as `dpl_GHFxtj1xnqBhkJxX78m6cWEbg826`, `READY`, at `https://tindiopos.vercel.app`; `/login` returns 200 and unauthenticated workspace routes redirect to `/login`. The authenticated Owner session redirected `/workspace` to `/back-office`; Back Office and POS returned 200 with no warning/error logs in the final session window. Authorized proof branch `br-dawn-scene-b5itgcde` was deleted after verification.

## Current gate status

TSO-9 is **IN PROGRESS / NO-GO FOR ROLLOUT**.

Requirements rebaseline, 2026-11-28: final Android artifact work is paused by
the approved Unified POS Experience direction. The new additive plan is
`TINDIO_UNIFIED_POS_ACCESS_AND_UI_PHASE_PLAN.md`. It introduces registered-email
passwordless onboarding, adaptive owner/team/shared protection, and a 100%
covered Web/mobile POS parity manifest. Existing TSO security, custody,
attribution, offline, and migration evidence remains valid for what it tested,
but a final release artifact must use the amended access and UI contract.

Remaining required work:

1. Rebaseline J1 only after sustained low-end hardware performance evidence passes; do not normalize the current drift or the high-jank initial-frame sample from static counts alone.
2. Repeat the passing web compact/desktop capture against the current deployed release after the station route is deliberately enabled in a protected certification scope.
3. Complete tablet, TalkBack, large-text, and sustained low-end performance evidence. The exact phone candidate now has launch and foreground/background evidence only.
4. Run fresh-install, authenticated lock, offline/online/restart, theft/revocation, and rollback campaigns against the exact release candidate. The data-preserving phone in-place-upgrade gate is now closed.
5. Close or formally retain the TSO-7 trusted-time hardware blocker.
6. Produce and record a production-signed Android artifact. The deployed web identity and canonical database migration identity are now recorded and certified; the local debug-signed Android candidate is not deployable release proof.
7. Replace the current evidence-backed **NO-GO** report with **GO** only after every exact-artifact gate passes.

The support runbook and current NO-GO report are now written. Their open items remain the exact-artifact physical, performance, rollback, database-promotion, and release-freeze gates above.
