# TSO-9 release decision — NO-GO

Decision date: 2026-11-19
Source of truth: `TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`
Decision: **NO-GO FOR TSO ROLLOUT**

## What has passed

- TSO-1 through TSO-6 are implemented and their recorded gates are closed.
- TSO-7 server, database, mobile verifier, custody, and replay implementation is complete; automated adversarial and physical process-persistence evidence passed.
- TSO-8 attribution/reporting closure passed on isolated Neon branch `br-super-shape-b5eokdc7`; canonical Neon was not changed.
- Backend station security/ownership suite: 64/64.
- Mobile station suite: 14/14.
- Full backend suite after certification-harness repair: 863/863.
- Corrected Phase 7/21 security boundaries: 13/13.
- Targeted accessibility, responsive layout, rollback evaluator, and performance-instrumentation contracts pass.
- Current dirty-tree synthetic web evidence passes against a local production build at 390×844 and 1280×900 without horizontal overflow; it must be repeated against the frozen release deployment before GO.
- Web/shared TypeScript, mobile TypeScript, and the optimized Next.js production build pass on the current dirty tree; no frozen deployment identity exists yet.
- The repaired static catalogue passes 274/276 commands; only J1 and its aggregate Phase-J command fail on the same deliberately retained performance-baseline drift.
- Existing Realme RMX2189 evidence proves station-first launch, unlock, manual/background lock, switch, revocation, and in-place data preservation for an earlier proof artifact.
- The TSO support runbook is available at `docs/mobile-program/TSO_STATION_SUPPORT_RUNBOOK.md`.

## Release blockers

1. **No exact certified commit.** HEAD is `8970a898db1b8632455f20a9fac3a2597cb8f021`, but the TSO implementation is an uncommitted working tree. The source-of-truth gate requires the exact certified commit.
2. **No exact current artifacts.** There is no frozen web deployment identity or production-signed Android artifact built from the current TSO tree.
3. **Physical station unavailable now.** No Android device is currently visible to ADB, so current phone/tablet screenshots, TalkBack, large-text, low-end performance, fresh install, upgrade, restart, theft/revocation, and rollback cannot be certified against the final artifact.
4. **TSO-7 trusted-time hardware gate blocked.** The connected device used earlier did not provide certified `OFFLINE_POST_REBOOT_TRUSTED_TIME_V1`; production offline operator UI remains disconnected.
5. **Performance baseline requires recertification.** Since the historical J1 baseline, runtime sources grew from 666 to 717, database callsites from 401 to 427, and runtime client factories from 174 to 179. Static instrumentation passes, but this is not low-end-device performance evidence.
6. **Canonical database intentionally unchanged.** TSO migrations `0020` through `0058` have not been deliberately promoted and certified on canonical Neon.

## Conditions to change the decision to GO

- Freeze a clean release commit containing the approved TSO work.
- Build production-equivalent web and Android artifacts and record commit, build IDs, SHA-256 hashes, Android signer certificate, version name/code, and database migration manifest.
- Run compact/desktop browser screenshots and physical phone/tablet accessibility and performance evidence on those exact artifacts.
- Complete fresh-install, in-place-upgrade, offline/online/restart, theft/revocation, session replay, and rollback campaigns without custody or reconciliation failure.
- Resolve the trusted-time hardware gate or keep offline operator unlock disabled in the certified release scope with an explicit approved limitation.
- Re-run static, database, live Neon isolation, and financial reconciliation gates from the frozen commit.
- Deliberately approve and execute canonical migration/rollout steps; do not infer approval from this report.

Until every condition is met, TSO feature flags must remain disabled in production and TSO-10 controlled rollout must not begin.
