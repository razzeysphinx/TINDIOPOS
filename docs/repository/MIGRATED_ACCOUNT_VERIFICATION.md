# Phase 2 migrated-account verification

Recorded 2026-12-04 (Asia/Shanghai). **Both original account mappings verified;
operational sign-in and account-level authorization acceptance remain open.**

## Read-only evidence

The retained encrypted source-account export was decoded only in memory under
the owning Windows account. Its two original user IDs and normalized emails
were supplied as parameters to a REPEATABLE READ READ ONLY transaction against
canonical production `br-snowy-heart-b5nf6q3n`, database `tindio_r6_recovery`.
The actual endpoint was resolved from provider metadata and pinned before use.

No original IDs, email addresses, names, passwords, password hashes or credentials
were printed or stored in the result. Accounts are identified below only by
their order in the retained export; these are not new account identities.

| Structural check | Original account 1 | Original account 2 |
| --- | ---: | ---: |
| Original business profile ID/email preserved | Yes | Yes |
| Matching Neon Auth users | 1 | 1 |
| Neon subject links to that original profile | 1 | 1 |
| Links to the wrong business profile | 0 | 0 |
| Nonempty password credential records | 1 | 1 |
| Current bans | 0 | 0 |
| Active employee memberships | 1 | 1 |
| Memberships in an active business | 1 | 1 |
| Active memberships with valid role references | 1 | 1 |
| Valid store assignments | 1 | 1 |
| Invalid role/store references | 0 / 0 | 0 / 0 |

Both Neon accounts currently have unverified email flags. A separate read of the
same branch's managed Auth policy established password sign-in enabled, signup
disabled, no required email verification, and no automatic verification message
on sign-in. Therefore unverified flags alone do not prove an access failure.
No email flags, signup policy, passwords, roles or memberships were changed.

Evidence: `.audit/account-mapping-readonly-evidence.json`,
`.audit/account-mapping-auth-policy.json`, `.audit/account-mapping-readonly.mjs`
and its in-memory encrypted-export runner. The structural verifier exited zero.
Production writes: **zero**. No sign-in/password reset or verification email was
attempted by this check.

## Acceptance boundary and next steps

Administrative SQL proves the stored mapping and current assignment references.
It does not exercise a real user's JWT/RLS, validate their password, establish
password compatibility with the old provider, prove email delivery, or resolve
the reproduced cold identity-context failure.

The source export contains users/identities rather than a pre-migration snapshot
of all employee-role/store assignments. Current references are valid, but this
check does not independently prove those assignments equal their original state.

Next acceptance needs:

1. A supported identity initialization correction, verified on cold and
   concurrent sessions with tenant-denial controls before claiming reliability.
2. Actual sign-in to the current release for both original accounts, using
   owner-held credentials through the normal UI. Confirm each reaches the
   intended business/store and has its expected permissions. Keep passwords out
   of chat; do not reset original accounts just to manufacture an automated pass.
3. Record UI/API evidence and distinguish direct automated verification from
   owner-attested results. Repeat only affected checks after a relevant correction.

This scoped result advances Phases 2–3 account preservation evidence. It does
not authorize deleting the original source project or closing Web/Mobile
cross-platform acceptance. Existing local/hosted recovery results remain valid.
