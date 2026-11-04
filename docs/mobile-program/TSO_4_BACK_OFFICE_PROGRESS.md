# TSO-4 Back Office configuration progress

Status: **IN PROGRESS — individual policy database slice** (2026-11-04).

The trusted-station handover and `TSO_1_PRODUCT_CONTRACT_DRAFT.md` remain the
product source of truth. This checkpoint does not pass the TSO-4 gate or enable
trusted-station policies in production.

## Implemented

- Migration `0034_tso_individual_policy_configuration.sql` adds account-only
  read and save RPCs for an organization default and a store override.
- Both RPCs require an active employee with `settings.manage`. Store access
  requires an active store in the same organization and assigned or
  organization-wide store scope. The station database role has no execute
  privilege, and the account role has no direct policy table update privilege.
- A store override cannot weaken the organization PIN minimum, inactivity
  timeout, background lock, or checkout lock. Updating the organization default
  cannot leave an existing weaker override live. Saves use expected policy
  versions and retain the existing policy audit trigger.
- This first save path accepts only individual operator mode. It requires a
  six- to twelve-digit minimum PIN, a 60- to 900-second inactivity timeout,
  and disables offline unlock and shared drawer sales. It cannot create or
  rotate a shared PIN.

## Verification

Migration `0034` applied to isolated Neon branch
`br-rapid-waterfall-b5q0zbv4` in the canonical TINDIO project. The
rollback-only `database/tests/tso_4_individual_policy_probe.sql` passed there:
organization/store inheritance, bounds, ceiling checks, optimistic versioning,
cross-organization and wrong-store denial, role grants, four audit events, and
false offline/shared flags. The probe uses a transaction-scoped identity
adapter because a direct owner SQL connection has no Data API JWT. Its
synthetic organizations, policies, events, and adapter were absent or restored
after rollback. The production branch was not changed.

## Remaining TSO-4 work

- Account-owned API and accessible Back Office screens for policy settings.
- Access mode selection, shared permission profile, accountability warning,
  and enterprise shared-mode disable control.
- Shared PIN create, rotate, and revoke without exposing plaintext after
  creation; employee PIN readiness and reset.
- Station session list and Back Office revoke, plus audit history display.
- End-to-end permission, accessibility, and organization/store isolation gate.

Migration `0033` for station pay-in remains separate and uncertified.
