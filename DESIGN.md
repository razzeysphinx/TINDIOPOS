# TINDIO Design System — Signature X v2

**Brand campaign Phase 07 | 2026-12-02 | implementation standard, not release certification**

Read this file before editing any user-facing screen. See [brand guidelines](docs/branding/BRAND_GUIDELINES.md) for assets, print and communications; [design contract](packages/contracts/src/ui.ts) for executable tokens; [web adapters](src/app/globals.css) and [native adapters](apps/mobile/src/ui/theme.ts) for platform rendering.

## Authority and scope
This is the visual identity overlay for the approved Signature X brand. The [existing Web/Mobile UI Source of Truth](docs/mobile-program/TINDIO_POS_WEB_MOBILE_UI_SOURCE_OF_TRUTH.md) remains authoritative for cashier workflows, state presentation, platform architecture, accessibility and certification. Its older candidate palette is superseded for the branding campaign by the v2 token values, not by any release-approval claim. Read the full existing workflow contract and relevant phase evidence before touching a workflow. Security, tenant isolation, transaction custody, offline eligibility, accessibility, and recovery always take precedence. Keep the canonical Mobile Phases 00–26 and MOB-13 slice numbering intact; brand campaign Phases 01–20 are separate. Preserve both platform AGENTS.md instructions.

## Product character
Structured Modern, calm, operationally dependable, compact where useful. Guide users through the next valid task. Prioritize readable totals, fast scanning, and predictable behavior over decorative effects. Avoid gradients, glass panels, excessive shadows, oversized headings, arbitrary accent colors and ornamental icons in the cashier flow. Marketing can use bolder contrast without altering the master identity.

## Color roles
| Role | Value | Use |
|---|---|---|
| Signature green | #00D37E | Logo frame, selective decorative emphasis; not normal text on white |
| Signature forest | #022620 | Dark logo backdrop, brand panels |
| Primary | #064E3B | Light-mode primary control, white text |
| Action | #087A56 | Focus accent where contrast is sufficient |
| Emerald accent | #10B981 | Dark-mode primary with forest text; selective highlights |
| Ink | #0F172A | Primary text |
| Warm white | #FAFAF7 | Light app canvas |
| Card | #FFFFFF | Light surfaces |
| Mint mist | #EAF8F2 | Secondary surface |
| Slate | #64748B | Secondary text on suitable backgrounds |
| Border | #DDE6E1 | Decorative separators; strengthen when required to identify controls |

Use semantic variables and shared roles. Do not replace status colors with brand green. Success, warning, danger, information, recovering and review must have distinct labels and appropriate icons. Check dark mode independently; web dark tokens currently live in CSS. Native dark-mode and Geist parity require separate verification, not an assumption. Charts must remain distinguishable and readable without color alone.

## Typography and layout
Geist Sans on web, Geist Mono for selected identifiers; tabular numerals for money and counts. Mobile uses current font fallback until loading and scaling are verified. Never rebuild the wordmark with text. Use shared display/title/section/body/label/caption/numeric roles: 32/38, 24/30, 18/24, 16/24, 14/20, 12/18, 20/26 (size/line height). Use the existing role weights. Respect native accessibility font scaling and reflow.
Spacing: 0, 4, 8, 12, 16, 24, 32, 40. Radius: 0, 8, 12, 16, pill. Web maps its own current CSS radius scale; do not assert exact cross-platform pixel parity. Use subtle card and overlay elevation only when hierarchy requires it. Icon sizes: 16/20/24/32; consistent stroke, accessible labels for icon-only controls.

## Components and interaction
Reuse src/components/ui and apps/mobile/src/ui before adding primitives. One clear primary action per task region, explicit secondary actions, quiet tertiary actions, destructive confirmation where appropriate. Preserve keyboard access, focus visibility, labels, errors, loading, disabled, pressed, and recovery states. Keep 48 px/dp minimum target for cashier-critical touch controls per shared contract; audit compact web controls separately. Never hide a safety or authorization restriction behind a tooltip or color. Motion tokens: 0/120/200/320 ms; respect reduced motion and avoid blocking animations. Never simulate payment success.

## Motion identity (Phase 09)
The opt-in Signature X reveal is 320 ms, ease-out, using opacity 0.85–1 and scale 0.97–1. Web adds a 2 px settling offset. Apply to entry branding only, not persistent cashier headers or every navigation. Static is the default for reduced motion and print; native remains static until its motion preference is known. The native splash is static and must never be extended for branding. Loading indicators reflect real pending state, with readable labels; never display simulated progress or delay a valid action. See [motion identity](docs/branding/PHASE_09_MOTION_IDENTITY.md).

## Responsive behavior
Phone: prioritize search, product choice, cart total and next valid action; avoid horizontal scrolling of primary workflow. Tablet: use existing adaptive panes and preserve reachable controls. Desktop: structured catalogue/cart and back-office navigation; dense tables need readable columns and keyboard navigation. Keep the existing platform-specific layout policy; do not hardcode new breakpoints without checking the relevant screen. Verify narrow phones, larger font scale, tablet portrait/landscape, desktop, and long labels. Use stable order and status affordances.

## Accessibility and validation
Target WCAG AA for web contrast and keyboard use; native controls need platform accessibility checks and physical evidence. Proposed contrast thresholds: normal text 4.5:1, large text 3:1, essential non-text control indicators 3:1 against adjacent colors. Validate actual rendered combinations, including opacity, focus, selected states, and status badges. The decorative border token is not sufficient by itself for a required control boundary. Do not use brand-green text on white. See the brand guidelines for calculated solid-color examples. Do not interpret a token table as accessibility certification.

## Agent implementation workflow
1. Read AGENTS.md (and apps/mobile/AGENTS.md for native), this file, executable tokens and full relevant product contracts.
2. Audit current routes, component consumers, states and tests; capture before evidence from real running screens with synthetic data.
3. Plan a narrow, reviewable change and use existing primitives/tokens. Never change backend, payment, inventory, identity, receipt snapshot, sync or offline rules to fit visuals.
4. Verify relevant tests, typechecks, build, keyboard/focus, responsive states and real device screenshots; retain release gates. Record commands, actual outcomes, source commit, device/viewport and unresolved evidence.
5. Commit on a review branch; do not merge or mark production approved solely because artwork or documents exist.

## Definition of done
Approved master reference and reviewed derivative artwork; no unexplained old branding on scoped screens; consistent semantic tokens; no functional regression; real visual and accessibility evidence; no premature production approval. Mockups are not release screenshots. Report what was not run.
