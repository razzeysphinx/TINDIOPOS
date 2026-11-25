# TINDIO production cutover checklist

Status: **CONTROLLED PREPARATION AUTHORIZED — PRODUCTION TRAFFIC NOT READY — OWNER APPROVAL REQUIRED**

## Before any production Auth change

- [x] Canonical repository/branch/HEAD verified.
- [x] Canonical Neon project and branch verified read-only.
- [x] Current Supabase Auth/Web/Mobile dependency inventory recorded.
- [x] Restored Supabase project inspected: exactly two confirmed Auth users map
      one-to-one to canonical profile IDs; no business relations, Storage
      buckets, or Edge Functions require migration. See
      `TINDIO_SUPABASE_FINAL_INVENTORY_20261125.md`.
- [x] Two exact canonical Neon Auth accounts created under explicit authorization;
      public signup was restored to disabled and identity links remain unchanged.
      See `TINDIO_NEON_AUTH_ACCOUNT_CREATION_20261125.md`.
- [x] Both canonical Neon subjects linked atomically to their stable profiles;
      both Supabase provider links remain intact for rollback.
- [x] Claim-only production recovery deployed without switching normal login;
      exactly two authorized claim emails and two live reset challenges verified.
- [x] Both migrated accounts passed the owner-run Neon password/JWT/profile/
      employee canary; canary sessions were immediately revoked.
- [x] Production cookie/JWT request-boundary defect diagnosed and corrected with
      a two-request completion route; two incomplete sessions were revoked.
- [x] Phase E provider capability, account/region access, linked-branch status,
      and 13-flow synthetic proof requirements assessed read-only.
- [x] Disposable Neon branch and synthetic Auth environment approved and
      provisioned; thirteen bounded Web/Backend/Data API/Mobile/RLS/rollback
      flows pass. Production parity remains separately unproven.
- [x] Provider-neutral Auth contracts and fail-closed Web, Backend, and Mobile
      Supabase adapters certified; Neon selection is confined to guarded local
      Web and Backend proof and remains disabled for deployed and Mobile
      runtimes.
- [ ] Password reset/account-claim or OAuth reauthentication policy approved;
      existing Supabase password hashes are not treated as portable.
- [x] Expo/React Native isolated session persistence and refresh proof passed;
      production enablement remains separately gated.
- [ ] Current Neon Auth Web, server, Mobile, Data API, RLS, rate-limit, email,
      reset, verification, revocation, and account-import behavior proven.
- [x] Identity mapping and collision policy encoded and synthetically certified;
      owner review of the authorized full-directory report remains pending.
- [ ] Password continuity or secure reset/claim process approved.
- [ ] Rollback window, backup, monitoring, and support runbook approved. Phase
      H repository runbooks are prepared; owner ratification and production-
      like rehearsal remain open.

## Application readiness

- [ ] Backend independently deployable with health/readiness and observability.
- [ ] Supported Web and Mobile versions consume compatible versioned contracts.
- [ ] Web signup, login, logout, reset, verification, invitation, cookie, tenant,
      onboarding, deletion, and sensitive reauthentication tests pass.
- [ ] Mobile fresh install and in-place upgrade tests pass without clearing data.
- [ ] Existing device enrollment, SQLite, receipt snapshots, offline grants,
      pending outbox, stable operation IDs, and sequence checkpoints survive.
      Phase G3 verification is implemented; the physical run is blocked until
      an authorized device and same-signer baseline/successor APK pair exist.
- [x] Old supported clients have an explicit compatibility or forced-upgrade
      contract; physical release-candidate evidence remains open in the
      deferred completion register.
- [x] Phase G repository implementation is formally closed with every external
      gate retained; Phase H entry is restricted to planning and isolated
      rehearsal, and production cutover remains unauthorized.

## Security and financial gates

- [x] Invalid, expired, revoked, malformed, and forged identities are denied in
      the isolated Phase E proof environment.
- [x] Cross-organization/store access and forged context headers are denied in
      the isolated Phase E proof environment.
- [ ] Neon Auth claim subject/email/audience/issuer/signature/rotation semantics
      match the provider adapter and RLS tests.
- [ ] One checkout/retry produces one sale/payment/receipt/stock effect.
- [ ] Refund, shift custody, conflict, lost-response, and reconciliation tests pass.
- [ ] Privileged database/Auth credentials are absent from browser/mobile bundles.

## Cutover and retirement

- [ ] Explicit owner approval recorded for production provisioning/import after
      both exact account targets and the reversible claim sequence are reviewed.
- [x] Owner authorization to begin controlled preparation is recorded in
      `TINDIO_AUTH_CUTOVER_AUTHORIZATION_20261125.md`; canonical account creation
      and identity-link mutation remain blocked by exact-target approval and the
      account-claim verification gate.
- [ ] Cutover maintenance/freeze procedure rehearsed. H2-H4 define the staged
      procedure and isolated evaluator; production-like rehearsal is not run.
- [ ] Account import or claim process produces a complete auditable mapping.
- [ ] Production traffic and error monitoring show no unresolved dependency.
- [ ] Rollback remains viable through the agreed observation window.
- [ ] Active Supabase SDK/env/webhook/redirect/job dependencies are removed only
      after all supported clients no longer require them.
- [ ] Required historical evidence is archived and backups verified.
- [ ] Separate explicit owner approval recorded before Supabase project shutdown.

Never use a local typecheck, source scan, or synthetic proof alone as production
cutover evidence.
