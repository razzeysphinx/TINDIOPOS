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

## Remaining stop

Do not switch production Auth traffic or delete Supabase. The new Neon subjects
must first be linked to the two stable profiles under exact authorization, then
both users must complete password claim and supported-client verification.
