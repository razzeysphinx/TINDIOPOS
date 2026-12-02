# Phase 10 — Web application branding foundation

Baseline: 2b36cc97dd12da17f61f199bf91ad4c9150d13c2. Two source commits: shared controls and entry forms (10A); branded restriction/public/entry screens (10B).

## Scope
Reviewed source for homepage, auth, onboarding, invitation, workspace routing and no-access, maintenance, offline, organization paused, public legal/support shell and shared UI primitives. Also inspected the route wrappers for kitchen, smart menu and loyalty verification. Those feature surfaces, merchant-specific branding and POS/customer-display stay for Phase 13 or subsequent scoped audit; Back Office remains Phase 12; commercial landing page Phase 17. The full route and screen audit is not complete.

- 48px entry-form controls, pending semantics, password toggle hit area, reduced-motion transitions.
- Stronger light/dark input border tokens (decorative dividers unchanged). Solid-color calculations: #83958C on #FFFFFF: 3.16:1; #83958C on #FAFAF7: 3.02:1; #71859A on #0F172A: 4.70:1; #71859A on #182433: 4.13:1. These do not establish rendered contrast for tinted, opacity or disabled states.
- Branded offline, maintenance, auth error and no-access screens; logo is inline and not reliant on an extra image request. Existing authorization and recovery wording/actions retained. Existing branded organization-paused screen retained.
- Public legal/support shell and homepage header refined; removed readiness badge wording and readiness icon to avoid implying certification. Public policy content and package identity unchanged. Major landing redesign deferred.
- Shared component styling changes affect their consumers, including POS/Back Office; preserve default density, variants, props, handlers and dialog behavior. Dedicated workflow and rendered verification remain outstanding.

## Validation
New source-contract test: node --test scripts/brand-v2-web-entry.test.mjs. Existing Next.js dependency documentation and a runnable checkout/browser are not available through the connector. No build, lint, typecheck or rendered evidence claimed. Check actual keyboard focus, 320/360/390 px phone widths, tablets, desktop, reduced motion, dark/light, invalid and pending forms, invitation and blocked states, legal/support pages, and shared component consumers. Re-run certification and release gates. No deployment or merge; release status unchanged.
