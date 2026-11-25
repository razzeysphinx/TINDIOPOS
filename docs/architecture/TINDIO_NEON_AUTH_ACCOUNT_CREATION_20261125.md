# TINDIO canonical Neon Auth account creation — 2026-11-25

Canonical target:

- Neon project: `divine-sound-41148108`
- branch: `br-snowy-heart-b5nf6q3n`
- database: `tindio_r6_recovery`

This evidence intentionally excludes emails, temporary passwords, tokens, and
provider credentials.

## Authorized targets

| Stable profile ID | New Neon Auth user ID |
| --- | --- |
| `1e1cde7e-e309-4a7e-9179-89263c761626` | `715e26d2-6c76-42c2-9694-18930164465a` |
| `f076a587-ea0b-44b9-83a3-6f7319feb9e5` | `93a4e5ea-9631-4f48-8a95-0e9a9d473bb2` |

The exact emails were read privately from restored Supabase Auth and were not
written to repository evidence or chat.

## Execution and verification

- Neon public signup was temporarily enabled only after explicit owner approval.
- Exactly the two authorized accounts were created with private random temporary
  passwords.
- Account creation timestamps were `2026-11-25T08:52:27.377Z` and
  `2026-11-25T08:52:28.012Z`.
- Public signup was immediately restored to disabled.
- Canonical Neon Auth contains exactly four users: two pre-existing proof users
  and the two newly authorized users. No unexpected account was created.
- Both new users remain email-unverified until the controlled account-claim flow.
- `private.identity_links` was verified unchanged after account creation.
- Supabase Auth remains active as rollback; no Supabase account was changed or
  deleted.

## Authorized identity-link transaction

After separate explicit approval, one guarded transaction:

- linked Neon subject `715e26d2-6c76-42c2-9694-18930164465a` to stable profile
  `1e1cde7e-e309-4a7e-9179-89263c761626`;
- replaced the old proof subject for profile
  `f076a587-ea0b-44b9-83a3-6f7319feb9e5` with Neon subject
  `93a4e5ea-9631-4f48-8a95-0e9a9d473bb2`; and
- verified both original Supabase identity links remain intact.

The transaction asserted the old-link, new-user, and rollback-link preconditions
before writing and committed all link changes atomically.

## Claim-only deployment and email delivery

- Commit `2f96411` added claim-only Neon recovery while leaving normal production
  login on Supabase.
- Vercel deployment `dpl_FTBdFTQE3TNR4ci3r4ibCxQbh7cD` reached Ready and serves
  `https://tindiopos.vercel.app`.
- `/forgot-password`, `/reset-password`, and `/login` each returned HTTP 200.
- Production `TINDIO_AUTH_PROVIDER` was not changed.
- After separate explicit approval, exactly two password-reset/account-claim
  requests were sent to the privately resolved migrated emails.
- Neon recorded exactly two fresh, unexpired verification challenges at
  `2026-11-25T13:13:58Z`; they expire at approximately 10:13 PM on
  2026-11-25 in Asia/Shanghai.
- Emails and reset tokens are absent from repository evidence and chat.

## Owner-run two-account canary

- Deployment `dpl_GpEiNgDGnEKa9Unm84ob7n4LustG` exposed the temporary
  `/neon-account-check` certification surface while normal login remained on
  Supabase.
- The owner reported both migrated accounts passed the canary on 2026-11-25.
- Each pass required Neon password acceptance, JWT issuance, Data API signature
  validation, stable-profile resolution, and active employee membership.
- Every canary session was revoked and signed out before the success result was
  returned.
- Database verification found the two claim challenges consumed and all four
  Neon/Supabase identity links intact.

## Remaining token-adapter preparation

Commit following this evidence adds a same-origin, no-store Neon token bridge for
browser POS API calls and injects the authenticated Neon token into server-side
Data API clients. Supabase Realtime remains a separately tracked dependency and
must not be mistaken for completed Supabase retirement.

## Production login timing incident and correction

On 2026-11-26, the first production login attempts exposed a request-boundary
bug: the password request created a Neon session, but the same Server Action
requested the JWT before the browser could receive the new session cookie.
TINDIO failed closed with `TINDIO could not establish a secure session`.

Correction:

- credential acceptance now only stages the cookie and redirects to
  `/auth/neon/complete`;
- the completion route runs in a new HTTP request, obtains and validates the JWT,
  resolves the stable profile, verifies active employee access, and then enters
  the requested route;
- any completion failure revokes the incomplete session and signs out;
- regression checks forbid `auth.token()` in the credential Server Action;
- the temporary `/neon-account-check` surface was removed; and
- the two exact incomplete sessions created by the failed attempts were revoked,
  with zero remaining.

## Remaining stop

Do not switch production Auth traffic or delete Supabase. Both users must use
their claim links before expiry and pass supported-client verification.
