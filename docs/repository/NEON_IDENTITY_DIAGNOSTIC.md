# Neon identity initialization diagnostic

Current execution policy: use only default `main`, `br-lucky-sunset-b553a678`.
The original isolated diagnostic branch below has been archived and deleted.
Do not recreate it or rerun its old probes unchanged. Main's consolidation did
not establish an identity correction; the existing diagnosis remains open.
See [main-only record](MAIN_DATABASE_CONSOLIDATION.md).

Recorded 2026-12-04 (Asia/Shanghai). Status: **REPRODUCED / UNRESOLVED**.
Scope: approved isolated branch `audit-workflow-probes-20261202`
(`br-bitter-unit-b5bnei6m`). Production and retained branches were untouched.

## Findings from this workspace

The failure is broader than new-account provisioning. An established synthetic
owner also intermittently loses its resolved profile through the Data API.

| Probe | Result |
| --- | --- |
| Three fresh native connections, existing `private.current_identity_subject()` called first | Claims present before helper; subject NULL inside helper; claims empty after helper, in all three cases |
| Reused transaction on each of those same connections | Same synthetic subject resolved in all three cases |
| Three fresh native connections, direct `auth.user_id()` called before helper | Direct and nested subjects matched; claims remained present, in all three cases |
| Twelve raw HTTP `current_profile_id` requests, one established owner's token | Nine nonempty profiles; three HTTP 200 responses with no profile |

Native probes used transaction-local synthetic claims in read-only transactions
and rolled back. They did not exercise JWT signature validation or mutate any
identity mapping. HTTP probes used a genuine sign-in token, attached the same
Bearer value to every request, and ran four sequential reads followed by eight
concurrent reads. Token shape checks established a UUID subject, expected issuer
pattern, authenticated role and unexpired timestamp; these checks alone are not
independent signature verification. No token, cookie, password or claims payload
was written to the evidence files.

The native experiment isolates a repeatable cold-session failure in the existing
identity helper. The HTTP result is consistent with that mechanism, but does not
inspect the claims within each failed HTTP execution or prove which provider
component caused it. It rules out an explanation limited to a new profile not
having been created yet. The Rust-level cause remains unverified locally.

## Installed environment and correction boundary

Read-only catalog inspection found `pg_session_jwt` **0.5.0**, with only 0.3.1,
0.4.0 and 0.5.0 listed as available. Neither shared nor session preload settings
include this extension. The current database role has no SET privilege for
`session_preload_libraries` or `shared_preload_libraries`.

The preferred next correction is a Neon-supported fix that initializes identity
context reliably on every fresh Data API backend, or a supported extension update.
No provider-side fix is established by this report. Do not adopt the diagnostic
direct-first call as a fix: a separate HTTP request need not use the same backend.
Do not remove SECURITY DEFINER search-path hardening, trust client-supplied claims,
relax RLS, or blindly retry writes. Existing provisioning denial remains intact.

Before closing this blocker, the correction must pass both the cold native
comparison and fresh/concurrent authenticated Data API requests, with independent
tenant-denial controls. Fresh account creation and business onboarding then need
one focused end-to-end run. A warm passing batch alone is insufficient.

## External comparison

The upstream [cold nested-helper report](https://github.com/neondatabase/pg_session_jwt/issues/54)
and [Neon connection identity issue](https://github.com/neondatabase/neon/issues/12988)
describe comparable behavior. Both were open when inspected. These reports
support investigating initialization, but do not establish a supported fix for
this installation. No support message was submitted during the original
diagnostic; the later owner-authorized follow-up is recorded below.

## Evidence

### Documented preload capability checked — 2026-12-04

The [official extension guide](https://neon.com/docs/extensions/pg-extensions#viewing-available-libraries)
documents the read-only project `available_preload_libraries` API. That endpoint
was queried to test whether API-level configuration offers an option unavailable
through SQL role privileges. The returned library list **does not include
pg_session_jwt**. No preload/endpoint/project settings were changed, and no
unsupported library was submitted to a write API. This narrows the provider
dependency without repeating the identity reproduction campaign. Evidence:
`.audit/identity-preload-capability.json`.

The provider API generally supports only its available-library set. Its existence
alone is not evidence that this project's missing identity library can be enabled.
The supported correction remains unresolved; current original-account mapping
evidence is recorded separately in [migrated account verification](MIGRATED_ACCOUNT_VERIFICATION.md).

### Phase 2 correction-options review — 2026-12-04

The next action was narrowed without repeating the cold/native or twelve-read
campaign. Read-only inspection of the approved isolated branch confirms 0.5.0
installed, only 0.3.1/0.4.0/0.5.0 offered, pg_session_jwt absent from shared/session
preload lists, no pending restart, and no current-role SET privileges on those
two preload parameters. Shared preload contains other provider extensions;
their presence is not evidence this extension is initialized.

Upstream issue 12988 remains open; reviewed comments propose mitigations but do
not establish a maintainer-supported correction. Issue 51 is closed, but its
public record does not explain a supported resolution of this cold-helper issue.
Do not mistake that unrelated closed status for our blocker being fixed.

The current upstream [initialization source](https://github.com/neondatabase/pg_session_jwt/blob/main/src/lib.rs)
registers GUCs at extension load; [GUC definitions](https://github.com/neondatabase/pg_session_jwt/blob/main/src/gucs.rs)
include NOT_WHILE_SEC_REST. This supports an initialization hypothesis; current
upstream source is not proof of the exact installed binary's internal execution.
The [official extension guide](https://neon.com/docs/extensions/pg_session_jwt)
documents Data API identity, and a separate direct-driver flow requiring a JWK
and integer increasing jti. It does not supply a confirmed cold-helper fix.
Switching transports would require a separate security design and original-token
compatibility proof, not an owner-credential bypass.

**Current next action:** request a provider-supported correction/initialization
option using the [sanitized follow-up draft](NEON_IDENTITY_SUPPORT_DRAFT.md).
The owner subsequently authorized submission. It was
[posted to Neon issue 12988](https://github.com/neondatabase/neon/issues/12988#issuecomment-7401661322)
on 2026-12-04 at 12:48 Asia/Shanghai and read back against the approved body.
The internal-disposition section was excluded. Provider follow-up remains
pending; posting does not establish a correction or close Phase 2.
No schema, role configuration, endpoint, policy or application behavior changed
during this correction-options review. The separate browser sign-in timeout has
not been assigned a cause by this review. Phase 2 acceptance remains open.

Local ignored artifacts:

- `.audit/identity-native-cold-probe.mjs` and `.audit/identity-native-cold-evidence.json`
- `.audit/identity-api-read-probe.mjs`, `.audit/run-identity-read-probe.mjs` and `.audit/identity-api-read-evidence.json`

The probes contain no stored credentials. The existing CLI supplies the scoped
connection and account authentication in process. Only the isolated branch was
queried. No schema, grants, policies, application code or financial rows changed.

This is a release blocker under G2/G7/G10. Phase 11 remains open. Independent
source review and cleanup can continue while the provider correction is resolved;
the physical Mobile/device gates also remain open.
