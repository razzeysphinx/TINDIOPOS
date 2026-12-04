# Native account application integration

Updated 2026-12-04 (Asia/Shanghai). Bounded local account-flow acceptance passed;
Phase 2 remains open for the wider system requirements below.

## Implementation

Web sign-in completion, verified account identity, business-context membership
and permission queries, account review/setup commands, invitation/onboarding
queries and organization selection now use the main-verified native runner.
The server-only connection uses `tindio_account_api`, certificate verification,
two pooled connections shared across server bundles in each process and a short
idle timeout. Configuration rejects
owner credentials, a pooler host, another database or mismatched Auth/Data API
endpoints. Credentials stay on the server.

The bounded SDK fetch adapter executes only explicitly listed account tables,
columns, filters and RPCs. Values use SQL parameters; unsupported requests fail
without a Data API fallback. The transaction runner verifies the signed Neon JWT
before checking out a connection, initializes identity before setting claims and
uses the existing canonical application role with row security. This does not
replace the transport for all POS, reporting or other feature queries.

The root application now depends on the compiled Backend account entry point.
Web build/dev commands compile Backend first. No unrelated packages were fetched:
the workspace dependency update used the existing offline package store.

## Passed evidence

- Production application build, Backend compilation and Web type checking.
- Seven SDK adapter checks, twelve transaction-runner checks, two configuration
  rejection checks, a server-module runtime-sharing regression check and the
  existing account-route forwarding check.
- Scoped ESLint for the changed application and Backend source files.
- Actual HTTPS browser login for both existing synthetic main accounts. Each
  displayed its own business and omitted the other account's business.
- Actual HTTP account review returned the caller's business; a forged JWT
  signature returned 401 and a client organization override header returned 400.
- One new synthetic Auth account completed browser profile/business setup,
  creating its business, first store and register. Membership survived reload.
- After the connection/navigation correction, an existing synthetic owner
  completed browser account selection and reached `/back-office` through
  `/workspace`, with no captured browser errors. No direct-navigation fallback
  was used for the passing result.
- The newly onboarded account separately completed the same Open business
  transition to `/back-office`, with no browser errors and without creating
  another account or repeating business setup.

Browser evidence: `.audit/main-account-app-browser-evidence.json`.
HTTP/workspace diagnostic: `.audit/main-account-workspace-evidence.json`.
Newly onboarded workspace acceptance: `.audit/main-onboarded-workspace-evidence.json`.
Build/server logs: `.audit/main-account-app-build.log` and
`.audit/main-account-app-server.log`. These ignored artifacts contain no printed
passwords or access tokens. The existing fixtures remain encrypted locally.

## Open acceptance and limits

The account page's Open business transition timed out during the first bounded
browser check. Sanitized tracing then captured checkout timeouts with one active
connection and multiple queued requests; some valid sessions were redirected to
login when identity resolution could not obtain a connection. Direct native
membership queries returned the correct profile, employee and organization.
The runtime now shares its pool across module instances, permits two concurrent
connections and allows ten seconds for checkout. Navigation no longer refreshes
the departing account route while replacing it with the workspace. A regression
check failed before the runtime-sharing change and passed afterward. The changed
application rebuilt successfully. The existing owner's workspace-entry check
then passed through the actual Open business button. The newly onboarded
account's separate workspace-entry check also passed without repeating setup.

Automatic approval review initially rejected the brief signup-policy change for
first-time onboarding. The owner subsequently explicitly approved the window.
Exactly one synthetic Auth account was created and signup was immediately
restored to disabled, with configuration readback. Its credentials are encrypted
in `.audit/main-ui-onboarding-fixture.dpapi`; its browser evidence is
`.audit/main-onboarding-browser-evidence.json`. Original accounts were untouched.

The main login's four-connection limit remains in place. Each server process
can use two connections; production instance count and connection budgeting
still require deployment review.

Original-account password login, remaining managed Data API reliability and full
business-workflow acceptance remain open. Current production still runs the
earlier deployed source; this new code and its required server-only account
connection have not been deployed. No commits, pushes, database branches or
global login triggers were created in this integration batch. A transactional
login-trigger capability check was rolled back without installing a trigger.
