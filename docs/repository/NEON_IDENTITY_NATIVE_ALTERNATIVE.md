# Phase 2 native connection alternative: feasibility evidence

The subsequent [dedicated-role live verification on main](NATIVE_ACCOUNT_RUNNER_VERIFICATION.md)
passed with real managed Auth tokens, fresh/reused/concurrent connections and
native onboarding. That report supersedes this document's earlier role/proof
next steps. Subsequent [local application integration and browser acceptance](NATIVE_ACCOUNT_APPLICATION_ACCEPTANCE.md)
cover the account path; Phase 2 remains open for its remaining acceptance gates.

Latest execution target: the owner switched to one shared `main` database
(`br-lucky-sunset-b553a678`). The isolated branch used by the historical experiment
below has been encrypted and deleted. All subsequent runner/integration verification
must use main; do not recreate the old branch. This earlier experiment was
unwired; the later main verification and application report supersede that state.
The historical experiment alone is not a main account-isolation pass.
See [consolidation](MAIN_DATABASE_CONSOLIDATION.md).

Recorded 2026-12-04 at 14:03 Asia/Shanghai. Status: **bounded experiment passed;
application integration and Phase 2 acceptance remain open**.

## What this establishes

The isolated branch `br-bitter-unit-b5bnei6m` was used for one new experiment,
testing connection ownership rather than repeating the existing Data API failure
campaign. A genuine existing synthetic owner's token was verified against the
configured managed Auth JWKS, expected issuer and EdDSA algorithm, with required
subject, role and expiry. A modified subject with the original signature was
rejected before any account query. No original account password was used.

On a fresh physical native connection, `auth.user_id()` was first called before
installing any request claims and returned no subject. A read-only transaction
then installed only the verified token payload as transaction-local claims and
switched to `authenticated`. Catalog checks confirmed the query role was neither
superuser nor BYPASSRLS. Its resolved profile matched the independently read
mapping, its own business was visible, and another existing business was denied.
After rollback, another read-only transaction on the same connection had no
profile. Every assertion passed. No request was retried.

No schema, policy, role definition, application endpoint or business record
changed. Auth sign-in did create ordinary synthetic-session activity.
The metadata connection and native connection were closed after the experiment.

## Security and evidence limits

The connection used the existing audit owner login and then switched role inside
the transaction. That is sufficient for this experiment, but it is not an
acceptable production credential arrangement. A deployed implementation needs a
dedicated server-only login with reviewed privileges and restricted role
membership. The existing station login is for device-secret operations and must
not be reused for general account identity.

This was one owner, one existing foreign-business read control and one cleared
transaction. It is not concurrent two-account isolation, write/rollback proof,
session revocation proof, an application login fix or a managed Data API fix.
It does not certify every policy. No changes to extension preload settings or
SECURITY DEFINER hardening were needed in this experiment.

Neon's [official extension documentation](https://neon.com/docs/extensions/pg_session_jwt)
describes the claims fallback used outside the Data API and warns that any
database user can set the claims parameter. Therefore JWT verification must take
place at a trusted server boundary, and clients must never receive database
credentials, arbitrary SQL access or a route accepting their own claims object.
The positive result is our experiment, not a provider endorsement of this design.

## Concrete implementation boundary

The existing Backend token verifier in `apps/backend/src/auth/provider.ts` is
reusable. Current account queries in `apps/backend/src/pos/pos-read-runtime.ts`
and the Web client in `src/lib/database/client.ts` still use the managed Data API.
Updating the login completion route alone would leave other account workflows
exposed to the original failure. Mobile transport consumers must also be traced
before claiming an integrated correction.

The next bounded implementation is a server-side transaction runner, initially
unwired to application traffic: verify token first; acquire one physical client;
initialize identity before installing claims; begin; install verified claims
locally; enter the restricted role; execute parameterized, server-owned queries;
commit or roll back; and release only a clean connection. Failure to initialize,
verify, set the role or clean up must prevent business execution. Failed cleanup
must discard the connection. No generic client SQL/RPC forwarding is authorized
by this experiment.

Before using that runner for any application request, review a dedicated role
and its grants on shared main, then prove two-account pool reuse,
foreign-tenant denial, invalid/expired token rejection, exception cleanup and
commit/rollback behavior. Hosted role changes need explicit named-target
authorization. Production remains unchanged. If the runner passes, separately
review the application transport coverage and rollback plan before cutover.
Keep the existing nine-package and fourteen-phase structure.

Ignored evidence: `.audit/native-identity-alternative.mjs`,
`.audit/run-native-identity-alternative.mjs` and
`.audit/native-identity-alternative-evidence.json`. The retained JSON contains
only target metadata, boolean assertions and limits; no credentials or identities.

## Transaction runner implemented; application integration remains open

`apps/backend/src/database/account-transaction.ts` now provides the internal
runner described above. It accepts the existing `AuthTokenVerifier` contract
and a pool supplied by trusted server code. No production caller, endpoint,
credential configuration or transport was changed. No new dependency was added.

Verification rejects missing/expired or inconsistent verified identity before
checkout and checks expiry again before business execution. Identity initialization,
claims installation, role entry and work all use the same checked-out client.
Claims are bound as a parameter and scoped to the transaction. The role is fixed
to `authenticated`, with superuser/BYPASSRLS rejected and row security enabled.
The callback receives only a query interface for trusted server-owned SQL; this
must never be exposed as a public arbitrary-query endpoint.

Commit and rollback are followed by an identity/role cleanup check. Dirty checkout,
initialization failure, failed cleanup and uncertain commit discard the client.
Business failures are preserved when rollback fails. There is no automatic retry.
The runner does not manage pool construction, hosted roles, deadlines or routes;
those remain integration responsibilities.

Validation: the initial eight tests failed against the unimplemented interface.
After implementation, all twelve focused runner tests and five adjacent Auth
tests passed. Backend TypeScript compilation and scoped ESLint passed. Tests
execute the compiled runner with a controlled connection/verifier and cover two
accounts reusing a connection, invalid/expired/inconsistent identity, stale
checkout, privileged-role denial, business-error rollback, initialization/role
failures, commit uncertainty, cleanup failure and expiry during checkout.

Commands: `pnpm --dir apps/backend run build`, then
`node --test apps/backend/test/account-transaction.test.mjs apps/backend/test/auth-provider.test.mjs`,
and scoped ESLint for the two added files. The normal Backend test glob also
discovers this test; no extra package alias was needed. No full Backend, financial,
Mobile, recovery or browser campaign was repeated.

Next exit condition: review a dedicated role on the shared main
database, then run real two-account/concurrent connection and tenant-denial checks
through this runner. The earlier owner-login experiment is not that role proof.
Only after those checks should application transport integration be considered.
Phase 2 remains open.
