# Phase 09 — Signature X motion identity

Baseline: a8ca0cc7306dc90c0721a0809a03016911222a6e. Date: 2026-12-02. Source implementation only; rendered and device verification pending.

| Role | Duration | Use |
|---|---:|---|
| None | 0 ms | Reduced motion, printing, static launcher/splash |
| Fast | 120 ms | Existing immediate feedback token |
| Standard | 200 ms | Existing control transition token |
| Deliberate | 320 ms | Optional brand entry reveal |

The approved symbol geometry, wordmark, color tokens, icon files, native splash config and release gates are unchanged. No gradient, rotation, path morph, bounce, or artificial waiting screen. Web auth opts into a one-shot decorative reveal via CSS only when motion is allowed. Native sign-in uses the existing accessibility context and React Native Animated for a short decorative scale/opacity settle, with cleanup on unmount/preference change and no interaction handle. The native provider starts with reduced motion enabled until the preference resolves; a newer event wins over a late initial response. Web auth loading uses a motion-safe spinner and retains existing pending copy; native loading retains its existing spinner or text fallback. No request lifecycle or route changes. Native sign-in reveal may begin after preference resolution; a static image is present beforehand.

References: https://docs.expo.dev/versions/v57.0.0/ and https://reactnative.dev/docs/animated and https://reactnative.dev/docs/accessibilityinfo (RN 0.86). No added dependencies.

Acceptance: verify static fallback, real pending behavior, print fallback, single entry reveal, rapid navigation/unmount and runtime preference toggling; run typecheck, lint, existing mobile accessibility tests and the new source-contract test. No local Next.js dependency docs, full checkout, running browser or physical native device are available through the GitHub connector in this session. These runtime checks remain outstanding. Do not treat this phase as certified.
