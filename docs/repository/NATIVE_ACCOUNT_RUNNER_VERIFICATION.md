# Phase 2: native account runner verified on main

Recorded 2026-12-04 (Asia/Shanghai). Status: **restricted-role live verification
passed; application integration remains open**. All work used TINDIO POS
(`divine-sound-41148108`), main (`br-lucky-sunset-b553a678`), database
`tindio_r6_recovery`. No database or branch was created.

## Permission design and implemented change

Main's owner has no administration option on Neon's managed `authenticated`
role and cannot grant USAGE on the `auth` schema owned by `cloud_admin`.
The application's actual business policies use `tindio_authenticated` or PUBLIC;
that existing canonical role can execute profile, provisioning and onboarding RPCs.
The runner now enters `tindio_authenticated` while still requiring the genuine
JWT's `authenticated` role claim. No business RLS policy was rewritten.

The optional adapter `database/provider/neon/02_account_gateway.sql` creates the
server-only `tindio_account_api` login infrastructure. The login has NOINHERIT,
no superuser, no BYPASSRLS, no database/role creation, no replication and a four
connection limit. Its sole membership allows explicit SET into the canonical
application role, without inherited privileges or administration rights.
It receives no direct business-table grants or protected Auth-schema USAGE.
The generated credential is stored only in ignored `.env.local` as
`NEON_ACCOUNT_DATABASE_URL`. Subsequent local application integration now reads
that setting; see [application acceptance](NATIVE_ACCOUNT_APPLICATION_ACCEPTANCE.md).

`public.native_account_identity_is_clear_v1()` is a SECURITY INVOKER SQL function
with a fixed empty search path and a SQL-standard bound body referencing
`auth.user_id()`. PostgreSQL documents that this body form is parsed at
definition time and records dependencies. See the
[PostgreSQL 18 function documentation](https://www.postgresql.org/docs/18/sql-createfunction.html).
Only the new login is granted execution; managed Authenticated/anonymous and
canonical business roles cannot invoke it directly. It initializes and checks
the same physical backend before transaction-local claims are installed.
A preliminary temporary-function permission check passed and was rolled back.
The subsequent fresh dedicated-login checks are the stronger live evidence.
No broad Auth-schema grant, SECURITY DEFINER relaxation or extension update was used.

The internal runner in `apps/backend/src/database/account-transaction.ts`
retains token verification before checkout, bound local claims, forced restricted
execution, commit/rollback checks and discard-on-uncertain-cleanup behavior.
Use direct connections: a transaction-pooler endpoint cannot guarantee that an
initialization statement outside BEGIN uses the later transaction's backend.
The live proof explicitly checked the direct hostname and dedicated username.

## Actual live checks

Two new, labelled synthetic managed Auth accounts signed in with genuine Neon
tokens. Their subjects and emails matched their created accounts. Their passwords
and tokens are retained only in Windows current-user DPAPI-encrypted
`.audit/main-native-runner-fixtures.dpapi` for relevant follow-up work.
Signup was temporarily enabled for creation, then immediately restored to its
previous disabled policy and read back to confirm it. Verification-email sending
was already disabled by the checked policy; no email challenge was requested.
No original account or password was reset.

The actual compiled runner and existing Backend JWT verifier, with the dedicated
login and actual PostgreSQL connections, then passed:

- Native profile provisioning and canonical account/business onboarding for both
  synthetic accounts. Each received its own explicitly labelled synthetic business.
- Three fresh physical connections, each reused sequentially for both accounts:
  all six resolved the correct profile, exposed their own business and denied the
  other existing synthetic business.
- Four concurrent requests over two actual physical connections: correct profile
  and foreign-business denial in all four, with distinct backend IDs recorded.
- A modified subject retaining the original signature, and an invalid token:
  both rejected before database checkout. No forged claims reached SQL execution.
- A committed name change to the synthetic A profile remained visible; a deliberate
  failed transaction's replacement name was rolled back. Subsequent account B
  access remained correct.

All test pools were closed. There were no request retries, sales/refunds or
original-account data writes. The two synthetic profiles/businesses and a labelled
synthetic-profile name update remain on main for future relevant verification.
This is controlled test data, not new merchant tenants.

## Local checks and limits

The role-context regression cases failed against the previous implementation.
After the change, twelve runner tests passed, Backend TypeScript compilation
passed and scoped ESLint passed. Four shared-main target/environment tests passed
after adding the new native credential to the environment scrubber. Browser
test servers therefore do not silently inherit this new server credential.
No full Backend, financial, Mobile, browser or recovery suite was repeated.

These runner-only results verify the native runner and native onboarding calls. They do not
verify UI onboarding, original-account password access, all business permissions,
or a correction to Neon's managed Data API. No application request or deployed
code had been switched to the native runner in this earlier batch. Subsequent
local application integration is recorded separately. The existing Data API failure is
still relevant to current application traffic. There is no independent final
security-review certification from this batch.

Next: review and implement application transport integration, with explicit query
and RPC coverage, server-only pool construction, error handling and rollback.
Then run acceptance for the changed application path and original accounts.
Do not rerun this unchanged proof or create isolation just to accumulate passes.

Ignored evidence:

- `.audit/main-native-bound-helper-evidence.json`
- `.audit/main-native-account-role-evidence.json`
- `.audit/main-native-fixture-evidence.json`
- `.audit/main-native-account-proof-evidence.json`

The optional provider adapter was applied separately on main. Immutable business
migrations remain unchanged; it is not an instruction to reinstall main's baseline.
