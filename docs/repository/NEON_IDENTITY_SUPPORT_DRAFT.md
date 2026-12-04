# Neon identity initialization — provider follow-up draft

Prepared 2026-12-04. **Submitted with owner authorization on 2026-12-04 at
12:48 Asia/Shanghai.** [Published comment](https://github.com/neondatabase/neon/issues/12988#issuecomment-7401661322).
The posted message was read back and matched the approved body. This record contains no account, project,
branch, host, token, user identifier, connection string or real business data.
Destination: follow-up comment on
[Neon issue 12988](https://github.com/neondatabase/neon/issues/12988).
Only the proposed-message section was posted; internal disposition was excluded.

## Proposed message

We reproduced the cold identity-helper failure on an isolated test branch using
pg_session_jwt 0.5.0. We would appreciate a supported correction or initialization
setting for managed Data API backends.

Our helper is SQL STABLE SECURITY DEFINER, with an empty fixed search_path:

```sql
SELECT nullif(auth.user_id()::text, '');
```

In read-only transactions on three fresh native connections, synthetic
transaction-local request.jwt.claims existed before the helper, the helper
returned NULL, and claims were empty afterward (3/3). Reapplying the same claims
in a new transaction on each backend resolved the subject (3/3). On three other
fresh connections, calling auth.user_id() directly first preserved the claims
and the subsequent helper resolved the same subject (3/3). Transactions were
rolled back. These native tests do not exercise JWT verification.

Separately, twelve Data API reads using one genuine, unexpired sign-in token
returned nine profiles and three HTTP 200 empty profiles. The same Bearer token
was attached throughout. This is consistent with the native result but does not
prove that every HTTP failure has the same cause.

Read-only catalog inspection confirms 0.5.0 installed; only 0.3.1, 0.4.0 and 0.5.0
are offered. Neither shared nor session preload settings contain pg_session_jwt.
Our role has no SET privilege on either parameter.

Could Neon provide one of the following?

1. A supported service-side initialization change that loads the extension before
   request claims are installed and before SECURITY DEFINER/RLS execution.
2. A corrected extension build available to this branch and its rollout guidance.
3. A documented secure alternative that retains least privilege and reliable
   tenant authorization on the first request to every backend.

Please confirm whether the initialization path involving NOT_WHILE_SEC_REST GUC
registration is relevant. We have not removed SECURITY DEFINER/search_path
hardening, relaxed RLS, trusted caller-supplied claims or added mutation retries.
A warm-up HTTP request is not sufficient because it may use another backend.

We can verify a candidate correction with cold native connections, fresh and
concurrent Data API reads, missing-identity and cross-tenant denial controls, then
fresh onboarding. No production test transactions are required.

## Internal disposition

Provider-side correction is the preferred path. Any new local design or schema
change must first establish equivalent security and a concrete benefit; do not
rewrite authentication merely to avoid recording this blocker. Hosted changes
remain limited to explicitly authorized named targets.

The direct-first experiment is a diagnostic control, not an application fix.
Do not repeatedly rerun the reproduction while the extension/settings remain
unchanged. Rerun affected identity acceptance only after a relevant correction.
