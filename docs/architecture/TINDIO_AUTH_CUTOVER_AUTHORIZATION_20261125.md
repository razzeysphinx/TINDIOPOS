# Controlled Neon Auth cutover authorization — 2026-11-25

Status: **AUTHORIZED TO PROCEED THROUGH CONTROLLED PREPARATION AND ISOLATED CERTIFICATION**  
Production traffic decision: **NO GO**  
Rollback provider: **Supabase retained**

## Authorization record

The workspace owner explicitly authorized beginning the controlled Neon Auth
cutover for the canonical project while retaining Supabase as the rollback
provider. This authorization permits reversible preparation, isolated branch
certification, read-only identity reconciliation, and production-capable code
behind a fail-closed activation gate.

It does not by itself satisfy the remaining evidence gates, authorize Supabase
decommissioning, or convert the Phase H5 decision to `GO`.

## Isolated target created

- canonical project: `divine-sound-41148108`
- canonical parent branch: `br-snowy-heart-b5nf6q3n`
- certification branch: `br-old-sky-b5yjg2lq`
- branch name: `auth-cutover-cert-20261125`
- automatic expiry: `2026-12-02T03:08:19Z`
- canonical branch changed: **no**
- Supabase changed or removed: **no**

The certification branch inherited the canonical schema and a branch-local
Neon Auth integration. Its initial production-readiness inspection found no
trusted origins, localhost allowed, shared email delivery, shared Google OAuth,
and email verification disabled. The isolated branch was then hardened with
the documented production Web alias `https://tindiopos.vercel.app`, application
name `TINDIO`, and localhost disabled. Canonical Auth was not changed. Shared
email/OAuth, open signup, email verification, and password-reset revocation
remain certification gaps rather than approved production settings.

## Repository activation boundary

Web, Backend, and Mobile now recognize Neon in a production runtime only when
the provider is `neon`, the explicit cutover mode is `enabled`, and the managed
Neon endpoint validation passes. Mobile additionally requires an HTTPS Auth
origin. Supabase remains the default and its environment/session custody is
retained for rollback.

## Remaining blockers before traffic change

1. An authorized full Supabase Auth-directory export is still unavailable;
   neither a management credential nor an authenticated Supabase CLI session
   was present on 2026-11-25.
2. The identity collision report and password-reset/account-claim policy are
   not approved.
3. Production trusted origins, application identity, SMTP, verification,
   OAuth, rate limits, and session-revocation settings are not certified.
4. Named operators, cutover/rollback windows, monitoring thresholds, and a
   restore point are not recorded.
5. Real-user Web and signed-Mobile lifecycle campaigns have not passed.

Until those gates close, do not enable the cutover variables in production,
create/import real Neon users, write real identity links, or remove Supabase.
