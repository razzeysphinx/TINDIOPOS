# TSO-9 release decision — NO-GO

Decision date: 2026-11-19; evidence updated 2026-11-28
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
- Exact-commit synthetic web evidence passes against a local production build at 390×844 and 1280×900 without horizontal overflow; it must be repeated against the deployed release identity before GO.
- Web/shared TypeScript, mobile TypeScript, and the optimized Next.js production build pass on the frozen release candidate; no deployed or signed artifact identity exists yet.
- Release-candidate commit `b5e1228ba35d3c4c745dbd9268dc8d74a8c40f3e` is frozen and passes exact-commit typechecks, station suites, production build, and responsive browser evidence.
- The repaired static catalogue passes 274/276 commands; only J1 and its aggregate Phase-J command fail on the same deliberately retained performance-baseline drift.
- Existing Realme RMX2189 evidence proves station-first launch, unlock, manual/background lock, switch, revocation, and in-place data preservation for an earlier proof artifact.
- Exact local Android candidate commit `917f4b2` produced `com.tindio.pos` version `1.0.0` (`23`), SHA-256 `7A1F2208B72942771CC5869E505489AF2A9165E3055BC602EC600BCE46FD69BB`. Its certificate matches the installed versionCode 22 certificate, and a data-preserving `adb install -r` upgrade passed on the Realme RMX2189 without changing the original first-install timestamp.
- Exact-candidate phone smoke evidence passes: 2,924 ms cold launch, 144 ms hot resume, background/foreground process survival, readable unauthenticated preparation-required screen, and no matched fatal Android or React Native process error. This is local debug-signed physical evidence, not production release approval.
- Current tracked candidate `2fb9376f9ea1ea59bebe626666a4961a6fcd86c3` is deployed as Vercel deployment `dpl_7QxopiUN1tNL9ZsLLegzY7DDpJFk` at `https://tindiopos-94cly5hby-razzeysphinx.vercel.app` and the production alias. The deployment is `READY`; the station route remains intentionally disabled before GO.
- Three repeat Realme cold launches completed in 2,078 ms, 2,068 ms, and 2,170 ms. These are supporting logged-out launch measurements, not sustained operational performance certification.
- Isolated canonical-child branch `br-spring-truth-b5fuy541` passes the complete `0020`–`0058` migration replay **39/39**, terminal schema checks, backend build, and targeted station/TSO-8 tests **80/80**. This proves the migration sequence on a canonical clone; it is not authorization or evidence of canonical promotion.
- Canonical Neon promotion is complete: migrations `0020`–`0058` applied **39/39** to `br-snowy-heart-b5nf6q3n` after explicit authorization. Pre-promotion recovery branch `br-soft-pine-b5ut598c` is retained at LSN `0/650D578`; post-promotion data counts match rehearsal, terminal objects are present, and no public/private constraints remain unvalidated. Manifest SHA-256: `AE60377363C8B5D702A64F36E5FA124E7C314A4F7AC1B77968A8E163B162DB8D`.
- Production EAS project identity is linked as `@razzeysphinx/tindio-pos` (`5aeaba14-efcb-4a48-a634-fef2e4432bcb`), and EAS-managed Android production signing is configured and verified at `2026-11-25T08:06:45.703Z`. No private signing material was downloaded. A production AAB and its public signer fingerprint remain open.
- The mobile production gate and EAS environment now target canonical Neon Auth without requiring Supabase configuration; station access remains disabled. Canonical Neon Auth now trusts the production origin, rejects localhost, disables public signup, and revokes sessions after password reset. Email verification remains temporarily disabled, and only 1 of 2 Auth users has a Neon identity link. Production Web/API Auth cutover remains off.
- The TSO support runbook is available at `docs/mobile-program/TSO_STATION_SUPPORT_RUNBOOK.md`.
- Production Web now authenticates with canonical Neon Auth. Secure-session completion passes on deployment `dpl_3FMAXFsQh73yk9wXjmLVe8shU8E7`; the linked Owner then reaches `/workspace/no-access` because the Web DAL treats an RLS-filtered intermediate role query as an empty permission set.
- The authorization repair passes on isolated canonical child `br-dawn-scene-b5itgcde`: migration `0059` exposes a self-scoped, authenticated-only workspace authorization RPC, and the matching DAL, architecture, workspace-access, Phase-E4, TypeScript, and production-build gates pass.
- Migration `0059` is promoted to canonical Neon after exact authorization, with authenticated-only execution and fail-closed no-identity behavior verified. Matching commit `6dd9da4f147c95e293e48bdcfdb34feb3a70b7e0` is deployed as `dpl_GHFxtj1xnqBhkJxX78m6cWEbg826` and is `READY` at the production alias. Public login and unauthenticated redirect checks pass; authenticated Owner workspace verification is still required.

## Release blockers

1. **No production-signed Android release artifact.** The Web candidate now has a deployed identity, but the station route remains flag-off and protected pending certification. The EAS project, signing, and non-secret Neon build environment are configured, but canonical Auth hardening, listing approval, support email, screenshots, and public-policy evidence remain incomplete.
2. **Physical matrix incomplete.** The current Realme phone is connected and its exact-candidate in-place upgrade, launch, and resume gates pass. Tablet, TalkBack, large-text, sustained low-end performance, fresh install, authenticated lock, offline/online restart, theft/revocation, and rollback remain uncertified against the final artifact.
3. **TSO-7 trusted-time hardware gate blocked.** The connected device used earlier did not provide certified `OFFLINE_POST_REBOOT_TRUSTED_TIME_V1`; production offline operator UI remains disconnected.
4. **Performance baseline requires recertification.** Current counts are 735 runtime sources, 430 database callsites, and 179 runtime client factories. The repeat launch timings are acceptable supporting data, but the small initial-frame sample reported 61.54% jank and is not sustained low-end operational evidence.
5. **Deployed Web station evidence is still closed by release controls.** Deployment `dpl_7QxopiUN1tNL9ZsLLegzY7DDpJFk` is healthy, but `/pos/station` is 404 while `TINDIO_TSO_5_WEB_ENABLED` is off and Vercel Authentication is enabled. Turning the production feature on before the remaining gates pass would contradict this report.
6. **Authenticated Owner workspace verification remains open.** Migration `0059` and matching deployment `dpl_GHFxtj1xnqBhkJxX78m6cWEbg826` are promoted and their unauthenticated route checks pass, but the linked Owner must still prove the deployed authorization path no longer reaches `/workspace/no-access`. The proof branch remains retained until this succeeds.

## Conditions to change the decision to GO

- Build production-equivalent web and Android artifacts and record commit, build IDs, SHA-256 hashes, Android signer certificate, version name/code, and database migration manifest.
- Run compact/desktop browser screenshots and physical phone/tablet accessibility and performance evidence on those exact artifacts.
- Complete fresh-install, in-place-upgrade, offline/online/restart, theft/revocation, session replay, and rollback campaigns without custody or reconciliation failure.
- Resolve the trusted-time hardware gate or keep offline operator unlock disabled in the certified release scope with an explicit approved limitation.
- Re-run static, database, live Neon isolation, and financial reconciliation gates from the frozen commit.
- Verify the linked Owner's effective roles and permissions through deployment `dpl_GHFxtj1xnqBhkJxX78m6cWEbg826`, confirm `/workspace/no-access` is no longer reached for that authorized account, and then delete proof branch `br-dawn-scene-b5itgcde`.
- Retain recovery branch `br-soft-pine-b5ut598c` through the controlled rollout and use it only under an explicitly approved rollback decision.

Until every condition is met, TSO feature flags must remain disabled in production and TSO-10 controlled rollout must not begin.
