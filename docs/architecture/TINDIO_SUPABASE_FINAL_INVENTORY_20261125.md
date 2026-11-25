# TINDIO Supabase final inventory — 2026-11-25

Project inspected: `srusdyalbknfkxckfqqo` (`TINDIO PREPRODUCTION AUTH`).

This evidence intentionally omits account emails, credentials, access tokens,
and service-role material.

## Inventory result

- Auth contains exactly two email/password users.
- Both users are email-confirmed, not banned, and map one-to-one to canonical
  TINDIO profile IDs:
  - `1e1cde7e-e309-4a7e-9179-89263c761626`
  - `f076a587-ea0b-44b9-83a3-6f7319feb9e5`
- Supabase Storage contains zero buckets.
- Supabase Edge Functions contains zero functions.
- PostgREST exposes zero application relations; requests for TINDIO core
  business tables return not found.

## Conclusion

There is no second business database, file store, or function runtime to merge.
Canonical business data is already in Neon project `divine-sound-41148108`,
branch `br-snowy-heart-b5nf6q3n`, database `tindio_r6_recovery`.

The only remaining provider-held production state is the two Supabase Auth
identities. Passwords are not exportable through the administrative API, so
the accounts require a controlled Neon account-claim/password-reset flow.

## Safety decision

Do not delete or disable the Supabase project yet. Keep it as the authentication
rollback until both identities are recreated and linked in canonical Neon Auth,
the supported Web and Mobile clients pass production authentication, and the
retirement checklist has named-owner approval.
