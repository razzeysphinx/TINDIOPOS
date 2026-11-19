# Trusted Station Operator support runbook

Applies to TINDIO Trusted Station Operator access. Follow the current deployment configuration and the source-of-truth handover. Never enable dormant TSO flags or promote TSO migrations as part of routine support.

## Safety rules

- Never request or record an operator PIN, password, bearer token, device secret, offline manifest, signing key, database URL, full receipt payload, or copied SQLite database in chat, tickets, screenshots, or logs.
- Never clear app data, uninstall the app, delete an outbox event, edit SQLite, replace a transaction identity, or force-close a conflicted shift to make a symptom disappear.
- Treat an `UNKNOWN`, `CONFLICT`, or review-required checkout as financial custody. Do not create a replacement sale until the existing idempotency outcome is resolved.
- Shared mode is not a human employee. Never assign shared activity to the enrolling owner or use a fake employee to make reports look complete.
- Production station access stays disabled until the exact release is certified and its database migrations are deliberately promoted.

## Information safe to collect

- Organization, store, register, and device display names.
- App version/version code, Android version, device model, approximate incident time, network state, and visible non-sensitive error code.
- Operator mode (`individual` or `shared`) without the PIN.
- Whether the app was foregrounded, backgrounded, restarted, rebooted, upgraded, or offline.
- Local reference, official receipt number, or idempotency reference only when the support channel is approved for financial identifiers.
- Screenshot only after checking that it contains no PIN, token, customer data, or secret diagnostic detail.

## First response

1. Preserve the device and current screen. Do not retry checkout repeatedly.
2. Record the safe information above and whether an unresolved sale or open shift exists.
3. Confirm the device is bound to the expected organization, store, and register.
4. Confirm whether the issue affects one operator, every operator, one station, or every station.
5. Choose the matching workflow below.

## PIN rejected or operator locked out

- Confirm the employee is active, assigned to the station’s store, prepared for POS access, and using individual mode when individual accountability is required.
- A generic PIN failure is intentional. Do not reveal whether a specific employee/PIN combination exists.
- Attempt counts and lockouts must survive app/process restart. Restarting is not a lockout reset procedure.
- Wait for the displayed lockout boundary or have an authorized manager rotate/reprepare the PIN through the supported Back Office workflow.
- Escalate if the lockout ends early, attempts reset after restart, the correct PIN works during lockout, or another store’s PIN unlocks the station.

## Station stolen, lost, or reassigned

1. An authorized manager must revoke/retire the exact device through supported device administration.
2. Confirm existing operator grants fail refresh and the station returns to lock.
3. Review access history for unlock, refresh, lock, revoke, and subsequent denied attempts.
4. Preserve open shift and unresolved transaction custody; reassign or close it only through supported manager workflows.
5. Rotate the device credential only through enrollment/rebinding. Never copy another station’s credential.
6. Escalate immediately if a revoked device refreshes, checks out, reads another store, or continues offline work beyond its already accepted bounded authority.

## Access changed, session expired, or employee deactivated

- Reconnect and let authoritative revalidation run.
- Policy, permission, employee status, device status, or revocation changes must prevent new work.
- A sale accepted under valid bounded offline authority remains recoverable even if unlock/manifest authority later expires. Do not delete it.
- If an individual operator changes, use `Switch employee`; if custody blocks switching, resolve the displayed transaction/shift issue first.

## Offline or clock/restart issue

- Unsupported hardware must fail closed for new offline operator work.
- Do not change the device clock to extend access. Clock rollback, non-increasing trusted sequence, expiry, or reboot without certified post-reboot trusted time must reject new work.
- Reconnect refreshes policy/revocation state before new work.
- Preserve locally accepted cash sales and replay them through the station-authorized FIFO path. Account sync must not claim station-attributed events.
- Electronic/offline payments remain unavailable unless explicitly supported and certified.

## Checkout is unknown, conflicted, or review-required

1. Stop new checkout on that station if the UI requires it.
2. Use the supported outcome/reconciliation action with the original idempotency identity.
3. If the result is confirmed, display the original receipt/sale. Never create a duplicate.
4. If the result is still unknown, keep custody and escalate with the safe reference and time.
5. If manager review is required, record a bounded manager note through the authenticated review workflow. Do not edit the local event.

## Shift or cash-custody issue

- Individual operators may open/close only within their authorized station and shift custody. Shared mode cannot perform manager-only shift actions.
- A cash movement must retain its real operator session and any required approval.
- If a shift belongs to a different employee/device, use manager recovery. Do not overwrite ownership or bypass the guard.
- Reconcile expected, counted, and difference totals before closure; preserve audit history.

## Reporting or receipt attribution issue

- Receipts and reports must show `Individual operator`, `Shared location`, or explicit legacy attribution.
- Shared rows must have no employee/owner ID. A shared row attributed to the enrolling owner is a release-blocking incident.
- Operator-mode report filters affect attribution breakdowns only; headline financial totals must remain unchanged.
- Preserve the receipt snapshot and compare report breakdown totals with source sales/refunds before escalating.

## Escalation severity

- **SEV-1:** cross-tenant/store access, duplicate/incorrect financial write, revoked station still operating, PIN/secret exposure, shared mode gaining Back Office/manager power, or audit tampering. Disable rollout and activate incident response.
- **SEV-2:** station unable to transact, persistent unknown checkout, shift custody deadlock, widespread unlock failure, or report reconciliation mismatch.
- **SEV-3:** single-user lockout, display/accessibility defect with a safe workaround, or non-financial diagnostic issue.

## Rollback decision

- Roll back only to a pre-certified artifact whose schema and stored-data compatibility are documented.
- Database migrations are additive and must not be blindly reversed after financial writes. Prefer disabling TSO feature flags and blocking new enrollment/unlock while preserving records.
- Before binary rollback, verify app-data migration compatibility, unresolved custody, auth-provider state, signer identity, and minimum supported version.
- After rollback, prove launch, sign-in/lock, retained transactions, sync, receipts, and shift custody. Record artifact hashes and timestamps.

## Closeout checklist

- Root cause and affected scope recorded without secrets.
- Device/operator/session status verified.
- Financial custody reconciled; no duplicate or deleted event.
- Audit trail retained.
- Any temporary proof branch, permission, tunnel, server, or ADB reverse removed/restored.
- Final release decision updated if the incident affects a certified invariant.
