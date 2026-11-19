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

## Current gate status

TSO-9 is **IN PROGRESS / NO-GO FOR ROLLOUT**.

Remaining required work:

1. Rebaseline J1 only after low-end hardware performance evidence is collected; do not normalize the current drift from static counts alone.
2. Repeat the passing web compact/desktop capture against the frozen release deployment identity.
3. Measure the current release candidate on low-end phone and tablet hardware, including TalkBack/large-text interaction.
4. Run fresh-install, in-place-upgrade, offline/online/restart, theft/revocation, and rollback campaigns against the exact release candidate.
5. Close or formally retain the TSO-7 trusted-time hardware blocker.
6. Record the deployed web identity, signed Android artifact identity, and database migration identity derived from frozen release candidate `b5e1228ba35d3c4c745dbd9268dc8d74a8c40f3e`.
7. Replace the current evidence-backed **NO-GO** report with **GO** only after every exact-artifact gate passes.

The support runbook and current NO-GO report are now written. Their open items remain the exact-artifact physical, performance, rollback, database-promotion, and release-freeze gates above.
