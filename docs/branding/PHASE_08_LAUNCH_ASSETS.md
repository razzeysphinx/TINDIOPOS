# Phase 08 — Native launch artwork and PWA verification

Date: 2026-12-02. Baseline: 5fc96cde0cac40eea2a8d9e425e051b1578728c1. Branding campaign, not mobile release certification.

## Actual remote-file inspection
Fetched the seven committed binary files and decoded indexed PNG pixel data, verified PNG chunk CRCs and zlib Adler-32 checksums, dimensions, palettes and transparency. Native launcher and PWA standard icons are opaque. Adaptive foreground and splash are transparent. The favicon is an ICO containing a 32x32 PNG. The PWA maskable artwork occupied a normalized radius of 0.3798, within its 0.4 safe circle. The previous Android adaptive foreground occupied radius 0.4233, exceeding the conservative circular radius of 33/108 (0.3056). Re-exported the same polygons at 42% canvas width, with radius 0.29624 and nontransparent bounds 297–726 on the 1024 canvas. This preserves all corner tips inside the guaranteed circle. The new blob was generated with checksum construction; post-commit retrieval and inspection remain separate.

References: https://developer.android.com/codelabs/basic-android-kotlin-compose-training-change-app-icon (see also https://developer.android.com/develop/ui/compose/system/icon_design_adaptive); https://web.dev/articles/maskable-icon; https://docs.expo.dev/versions/v57.0.0/config/app/; https://docs.expo.dev/versions/v57.0.0/sdk/splash-screen/. Android and PWA use different safe-zone calculations.

## Configuration
Expo SDK 57 app config references v2 assets for iOS, Android, web and both splash appearances. Manifest uses 192/512 standard and 512 maskable icons. The dark and light startup background is intentionally the same forest brand panel. App package, version, permissions, signing, and release status are unchanged. Old Play feature graphic is a separate Phase 18 task; no new screenshots were fabricated. Added a scoped Node test for the current indexed export format and config linkage. Test command: node --test scripts/brand-v2-launch-assets.test.mjs. Full repository checkout/build and this Node test have not been run in the current connector environment.

## Pending acceptance
Actual standalone preview/release builds, native launcher masks, cold/warm launches, splash in light/dark system settings, installed PWA and browser favicon legibility at 16–32 px, owner comparison, physical evidence. Expo Go is not sufficient to certify splash behavior. Keep production gates blocked. The generated artwork is a manual reconstruction, not an exact original vector trace.
