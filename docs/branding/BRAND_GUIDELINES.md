# TINDIO Brand Guidelines v2.0

Date: 2026-12-02. Status: repository implementation guidelines; source logo approved by owner, derivative geometry/lettering and deployment certification remain subject to verification. The prior candidate artwork is not the current visual reference. No trademark clearance is represented.

## Identity
Master brand TINDIO; flagship product TINDIO POS. Tagline: Sell simple. Grow smarter. Positioning: Simple now. Capable as you grow. Personality: clear, dependable, practical. Voice: Direct Clarity. Use uppercase TINDIO and TINDIO POS in display branding; use sentence case for ordinary instructions. Avoid unsupported feature claims or promises about offline payments, hardware or release readiness.

## Logo source and variants
The approved raster reference is the visual authority; current repository paths are manually reconstructed production candidates, not a pixel-exact original vector. Master symbol: [dark](../../public/brand/tindio-symbol-dark.svg), [light](../../public/brand/tindio-symbol-light.svg). Wordmark: [dark](../../public/brand/tindio-wordmark-dark.svg), [light](../../public/brand/tindio-wordmark-light.svg). Every family has dark/light/mono-ink/mono-white variants: symbol, wordmark, horizontal, stacked, tagline, pos-horizontal, pos-stacked, powered-by. Use the dark version on dark forest and light on warm white, never reverse the frame/stems arbitrarily. The wordmark and descriptor paths are not editable type. Use fixed geometry, transparent negative space, and flat fills; no gradient, shadow, glow, stretching, recoloring outside the provided variants, or retyping.

| Use | Asset prefix under public/brand | Proposed minimum width |
|---|---|---|
| Compact header | tindio-horizontal | 160 px |
| Brand display | tindio-stacked | 160 px |
| Full tagline | tindio-tagline | 320 px |
| Product | tindio-pos-horizontal / tindio-pos-stacked | 220 px horizontal; test stacked in context |
| Merchant endorsement | tindio-powered-by | test in context |
| Symbol | tindio-symbol | 32 px |
| Receipt | tindio-receipt.svg | 35–45 mm after physical verification |

Clear space: one tenth of symbol width around lockup. Omit tagline rather than squashing it. Test the central X at small sizes. App icon and maskable exports are already available; do not crop adaptive foreground to full bleed. Preserve platform safe zones; native certification still required. See [Phase 05](PHASE_05_WORDMARK_TYPOGRAPHY.md) and [Phase 06](PHASE_06_LOGO_FAMILY.md).

## Palette and contrast
Refer to root [DESIGN.md](../../DESIGN.md) and executable tokens. Artwork colors: #00D37E, #022620, #FFFFFF. Functional colors are separate. Computed relative-luminance ratios for opaque solid colors (not rendered state measurements):

| Foreground | Background | Contrast |
|---|---|---:|
| #FFFFFF | #064E3B | 9.72:1 |
| #FFFFFF | #087A56 | 5.35:1 |
| #64748B | #FAFAF7 | 4.55:1 |
| #00D37E | #FFFFFF | 1.98:1 |
| #00D37E | #022620 | 8.16:1 |
| #10B981 | #022620 | 6.36:1 |
| #0F172A | #FAFAF7 | 17.07:1 |
| #CBD5E1 | #263344 | 8.63:1 |
| #DDE6E1 | #FFFFFF | 1.27:1 |

The white-on-forest primary and white-on-action combinations are suitable starting points for normal text. Bright signature green on white is decorative only. Verify secondary text on each actual background, and strengthen low-contrast borders when they are essential to identify controls. Never convey payment or sync status through color alone.

## Voice and content
Use concise actions, e.g. "Sign in", "Review sale", "Retry sync". Explain restriction and next valid step in plain language. Use domain-approved terminology and genuine state; never describe pending/offline work as confirmed or synced. Preserve merchant identity on receipts and invoices. Brand endorsement is secondary and optional until implementation and printer evidence are available.

## Marketing and print
Use approved lockups and warm-white/forest palette. Product screenshots must come from real approved builds; do not fabricate Play listing evidence. Marketing graphics may use decorative signature green and strong hierarchy; check small text contrast and platform crop. Print pure black for thermal receipts; test 58/80 mm devices at actual printer resolution; preserve tax information, totals, merchant legal name and immutable historical receipt records. Keep claims consistent with actual release scope. Business cards, social templates, feature graphics, and merchant signage remain later deliverables.

## Ownership and change control
Root DESIGN.md governs application visual execution, shared tokens remain framework-neutral, and web/native adapt independently. Proposed changes to logo geometry or color must be reviewed against the owner-approved raster. Retain old candidate files only as historical evidence when necessary; do not reference them in new surfaces. Record version, source and intended background in asset handovers. No changes to release gates, approval flags or certification without actual evidence.
