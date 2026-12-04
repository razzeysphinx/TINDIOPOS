# Phase 2 browser sign-in follow-up

Recorded 2026-12-04 (Asia/Shanghai). This is bounded diagnostic evidence, not
sign-in reliability or original-account acceptance.

## Scope and result

Two instrumented sign-in attempts used the existing synthetic owner on isolated
branch `br-bitter-unit-b5bnei6m`, local HTTPS Chromium and existing production
build `uM3LITOwWDaECVYwYYNQy`. Neither attempt retried its sign-in request.
The second attempt added exception and redirect diagnostics after the first
revealed browser errors. No recovery, financial, onboarding or full test suite
was repeated. Production accounts, credentials, policies and data were unchanged.

The first attempt, captured at 13:51:19, remained on `/login` after the 30-second
navigation wait. Its login POST returned HTTP 200 in 1,801 ms, and the completion
route returned HTTP 307 in 1,296 ms. Two browser exceptions and one unclassified
alert were observed, but their contents were not captured by that first probe.
HTTP 200 alone does not prove accepted credentials, and the recorded 307 alone
does not identify its destination. The cause of that stall remains unresolved.

The second attempt, captured at 13:51:51, reached `/workspace` with HTTP 200.
Its login POST returned in 1,546 ms. This shows that the synthetic account can
reach the workspace in this environment; one success does not establish reliable
cold-session identity, permission correctness or original-account access.

The second attempt captured a service-worker registration exception: Chromium
rejected the local test server's certificate when fetching the worker script.
The component at `src/features/offline/offline-service-worker.tsx` does not
handle the registration promise rejection. This is a confirmed browser error in
this local certificate setup, but it is not established as the sign-in stall's
cause: the successful attempt also reported it. No certificate trust bypass or
product behavior change was introduced.

## Disposition

Keep the timeout classified as intermittent and unresolved. Do not replace the
known identity-context blocker with a certificate explanation, add blind retries,
reset original passwords, or certify Phase 2 from this successful navigation.
The [identity diagnostic](NEON_IDENTITY_DIAGNOSTIC.md) remains authoritative for
the separately reproduced database failure.

The newest provider issue comment was checked once during this follow-up and
remained the owner's already submitted comment; no subsequent guidance was
present. The next identity correction needs provider-supported initialization
guidance or another separately reviewed, security-preserving implementation.
Repeat browser acceptance only when that correction or a relevant investigation
provides a concrete reason. Original-account sign-in still requires the owner's
actual credentials through the secure sign-in flow.

Ignored diagnostic artifacts: `.audit/sign-in-timeout-probe.mjs`,
`.audit/run-sign-in-timeout-probe.mjs`,
`.audit/sign-in-timeout-diagnostic.json`,
`.audit/sign-in-navigation-diagnostic.json` and
`.audit/sign-in-diagnostic-server.log`. The JSON files contain the second attempt;
the first attempt's bounded observations above were retained from command output.
No password, session token or request body is included in this report.

## Subsequent bounded Web fix

The confirmed unhandled worker-registration rejection was corrected separately
under Phase 7 / Package 4 while Phase 2 remains blocked. Registration now catches
failure and emits a fixed diagnostic warning without raw exception details.
The script URL, scope, load scheduling and listener cleanup are unchanged. There
is no registration retry, certificate bypass or new claim of offline readiness.

`pnpm test:offline-service-worker` executes the actual transpiled component with
controlled browser boundaries. The rejection case failed before the change and
passed afterward; all four cases passed, covering rejection, success, deferred
load/cleanup and unsupported browsers. Focused ESLint and Web type checking also
passed. No database, recovery, browser-login or full suite was repeated for this
patch. It has not been verified in a newly built browser application and is not
evidence that the intermittent login stall or identity-context failure is fixed.
