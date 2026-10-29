-- TSO-2: dormant, additive operator-access storage. No client role receives
-- direct access and no existing employee-attribution constraint is relaxed.
begin;

create table public.pos_access_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  store_id uuid,
  access_mode text not null check (access_mode in ('INDIVIDUAL_OPERATOR_PIN', 'SHARED_LOCATION_PIN')),
  operator_pin_min_length integer not null default 6 check (operator_pin_min_length between 4 and 12),
  auto_lock_seconds integer not null default 300 check (auto_lock_seconds between 60 and 900),
  lock_on_background boolean not null default true,
  lock_after_checkout boolean not null default false,
  offline_unlock_enabled boolean not null default false,
  offline_unlock_ttl_seconds integer not null default 0 check (offline_unlock_ttl_seconds between 0 and 28800),
  shared_permission_profile_id uuid,
  policy_version bigint not null default 1 check (policy_version > 0),
  created_by_employee_id uuid not null,
  updated_by_employee_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pos_access_policies_org_id_unique unique (id, organization_id),
  constraint pos_access_policies_store_scope unique (id, organization_id, store_id),
  constraint pos_access_policies_store_fk foreign key (store_id, organization_id)
    references public.stores (id, organization_id) on delete restrict,
  constraint pos_access_policies_creator_fk foreign key (created_by_employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict,
  constraint pos_access_policies_updater_fk foreign key (updated_by_employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict,
  constraint pos_access_policies_offline_ttl_check check
    ((offline_unlock_enabled and offline_unlock_ttl_seconds > 0)
      or (not offline_unlock_enabled and offline_unlock_ttl_seconds = 0)),
  constraint pos_access_policies_shared_offline_ttl_check check
    (access_mode <> 'SHARED_LOCATION_PIN' or offline_unlock_ttl_seconds <= 7200),
  constraint pos_access_policies_shared_profile_check check
    (access_mode <> 'SHARED_LOCATION_PIN' or shared_permission_profile_id is not null)
);

create unique index pos_access_policies_organization_default_idx
  on public.pos_access_policies (organization_id) where store_id is null;
create unique index pos_access_policies_store_override_idx
  on public.pos_access_policies (organization_id, store_id) where store_id is not null;

-- A profile is an explicit allowlist. The backend must validate each code
-- against its authoritative capability mapping before it enables shared mode.
create table public.pos_shared_permission_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  name text not null check (char_length(name) between 2 and 100),
  permission_codes text[] not null default '{}'::text[],
  version bigint not null default 1 check (version > 0),
  created_by_employee_id uuid not null,
  updated_by_employee_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pos_shared_permission_profiles_org_id_unique unique (id, organization_id),
  constraint pos_shared_permission_profiles_creator_fk foreign key (created_by_employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict,
  constraint pos_shared_permission_profiles_updater_fk foreign key (updated_by_employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict,
  constraint pos_shared_permission_profiles_codes_check check
    (array_position(permission_codes, null) is null and cardinality(permission_codes) <= 32)
);

alter table public.pos_access_policies
  add constraint pos_access_policies_shared_profile_fk
  foreign key (shared_permission_profile_id, organization_id)
  references public.pos_shared_permission_profiles (id, organization_id) on delete restrict;

create table private.pos_shared_pin_credentials (
  organization_id uuid not null,
  store_id uuid not null,
  pin_hash text not null check (char_length(pin_hash) between 40 and 512),
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  failed_window_started_at timestamptz,
  locked_until timestamptz,
  credential_version bigint not null default 1 check (credential_version > 0),
  rotated_at timestamptz not null default now(),
  rotated_by_employee_id uuid not null,
  revoked_at timestamptz,
  primary key (organization_id, store_id),
  constraint pos_shared_pin_credentials_store_fk foreign key (store_id, organization_id)
    references public.stores (id, organization_id) on delete restrict,
  constraint pos_shared_pin_credentials_rotator_fk foreign key (rotated_by_employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict
);

create table public.pos_operator_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  device_id uuid not null,
  store_id uuid not null,
  register_id uuid not null,
  operator_kind text not null check (operator_kind in ('INDIVIDUAL_OPERATOR', 'SHARED_LOCATION_OPERATOR')),
  employee_id uuid,
  access_policy_id uuid not null,
  access_policy_version bigint not null check (access_policy_version > 0),
  permission_version bigint not null check (permission_version > 0),
  verification_method text not null check (verification_method in ('ONLINE_PIN', 'OFFLINE_PIN')),
  opened_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  locked_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text check (revoke_reason is null or char_length(revoke_reason) between 2 and 100),
  offline_grant_id uuid,
  constraint pos_operator_sessions_org_id_unique unique (id, organization_id),
  constraint pos_operator_sessions_store_unique unique (id, organization_id, store_id),
  constraint pos_operator_sessions_scope_unique unique (id, organization_id, store_id, register_id),
  constraint pos_operator_sessions_device_fk foreign key (device_id, organization_id)
    references public.pos_devices (id, organization_id) on delete restrict,
  constraint pos_operator_sessions_store_fk foreign key (store_id, organization_id)
    references public.stores (id, organization_id) on delete restrict,
  constraint pos_operator_sessions_register_fk foreign key (register_id, organization_id)
    references public.registers (id, organization_id) on delete restrict,
  constraint pos_operator_sessions_employee_fk foreign key (employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict,
  constraint pos_operator_sessions_policy_fk foreign key (access_policy_id, organization_id)
    references public.pos_access_policies (id, organization_id) on delete restrict,
  constraint pos_operator_sessions_actor_check check
    ((operator_kind = 'INDIVIDUAL_OPERATOR' and employee_id is not null)
      or (operator_kind = 'SHARED_LOCATION_OPERATOR' and employee_id is null)),
  constraint pos_operator_sessions_time_check check (expires_at > opened_at and last_seen_at >= opened_at),
  constraint pos_operator_sessions_revocation_check check
    ((revoked_at is null and revoke_reason is null) or (revoked_at is not null and revoke_reason is not null))
);

-- Check the binding at issuance without preventing a later audited station
-- rebind from retaining its historical sessions.
create function private.check_pos_operator_session_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  policy_store_id uuid;
  policy_mode text;
  current_policy_version bigint;
begin
  if not exists (
    select 1 from public.pos_devices device
    where device.id = new.device_id and device.organization_id = new.organization_id
      and device.store_id = new.store_id and device.register_id = new.register_id
      and device.status = 'active'
    for share
  ) or not exists (
    select 1 from public.registers register_row
    where register_row.id = new.register_id and register_row.organization_id = new.organization_id
      and register_row.store_id = new.store_id and register_row.is_active
    for share
  ) then
    raise exception 'Operator session station binding mismatch.' using errcode = '23514';
  end if;

  select policy.store_id, policy.access_mode, policy.policy_version
    into policy_store_id, policy_mode, current_policy_version
  from public.pos_access_policies policy
  where policy.id = new.access_policy_id and policy.organization_id = new.organization_id
  for share;
  if policy_mode is null
    or current_policy_version <> new.access_policy_version
    or (policy_store_id is not null and policy_store_id <> new.store_id)
    or (policy_mode = 'INDIVIDUAL_OPERATOR_PIN' and new.operator_kind <> 'INDIVIDUAL_OPERATOR')
    or (policy_mode = 'SHARED_LOCATION_PIN' and new.operator_kind <> 'SHARED_LOCATION_OPERATOR') then
    raise exception 'Operator session policy scope mismatch.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.check_pos_operator_session_scope()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
create trigger check_pos_operator_session_scope
  before insert on public.pos_operator_sessions
  for each row execute function private.check_pos_operator_session_scope();

create index pos_operator_sessions_device_opened_idx
  on public.pos_operator_sessions (organization_id, device_id, opened_at desc);
create index pos_operator_sessions_employee_opened_idx
  on public.pos_operator_sessions (organization_id, employee_id, opened_at desc)
  where employee_id is not null;

-- Existing writes retain their real employee columns during compatibility.
-- Scoped composite references prevent an operator session from another
-- organization or location from being attached to a financial record.
alter table public.sales add column operator_session_id uuid;
alter table public.sales add constraint sales_operator_session_fk
  foreign key (operator_session_id, organization_id, store_id, register_id)
  references public.pos_operator_sessions (id, organization_id, store_id, register_id) on delete restrict;

alter table public.shifts add column opening_operator_session_id uuid,
  add column closing_operator_session_id uuid;
alter table public.shifts add constraint shifts_opening_operator_session_fk
  foreign key (opening_operator_session_id, organization_id, store_id, register_id)
  references public.pos_operator_sessions (id, organization_id, store_id, register_id) on delete restrict;
alter table public.shifts add constraint shifts_closing_operator_session_fk
  foreign key (closing_operator_session_id, organization_id, store_id, register_id)
  references public.pos_operator_sessions (id, organization_id, store_id, register_id) on delete restrict;

alter table public.cash_movements add column operator_session_id uuid;
alter table public.cash_movements add constraint cash_movements_operator_session_fk
  foreign key (operator_session_id, organization_id, store_id, register_id)
  references public.pos_operator_sessions (id, organization_id, store_id, register_id) on delete restrict;

alter table public.open_tickets add column operator_session_id uuid;
alter table public.open_tickets add constraint open_tickets_operator_session_fk
  foreign key (operator_session_id, organization_id, store_id, register_id)
  references public.pos_operator_sessions (id, organization_id, store_id, register_id) on delete restrict;

alter table public.approval_requests add column requesting_operator_session_id uuid;
alter table public.approval_requests add constraint approval_requests_operator_session_fk
  foreign key (requesting_operator_session_id, organization_id)
  references public.pos_operator_sessions (id, organization_id) on delete restrict;

alter table public.refund_requests add column operator_session_id uuid;
alter table public.refund_requests add constraint refund_requests_operator_session_fk
  foreign key (operator_session_id, organization_id)
  references public.pos_operator_sessions (id, organization_id) on delete restrict;

alter table public.refunds add column operator_session_id uuid;
alter table public.refunds add constraint refunds_operator_session_fk
  foreign key (operator_session_id, organization_id, store_id, register_id)
  references public.pos_operator_sessions (id, organization_id, store_id, register_id) on delete restrict;

alter table public.inventory_movements add column operator_session_id uuid;
alter table public.inventory_movements add constraint inventory_movements_operator_session_fk
  foreign key (operator_session_id, organization_id, store_id)
  references public.pos_operator_sessions (id, organization_id, store_id) on delete restrict;

alter table public.audit_logs add column operator_session_id uuid;
alter table public.audit_logs add constraint audit_logs_operator_session_fk
  foreign key (operator_session_id, organization_id)
  references public.pos_operator_sessions (id, organization_id) on delete restrict;

-- Access events are immutable evidence; server-owned functions in TSO-3 will
-- write bounded event codes and must exclude PINs, tokens, and secret material.
create table private.pos_access_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  store_id uuid,
  device_id uuid,
  operator_session_id uuid,
  actor_employee_id uuid,
  event_code text not null check (char_length(event_code) between 2 and 100),
  reason_code text check (reason_code is null or char_length(reason_code) between 2 and 100),
  policy_version bigint check (policy_version > 0),
  created_at timestamptz not null default now(),
  constraint pos_access_events_store_fk foreign key (store_id, organization_id)
    references public.stores (id, organization_id) on delete restrict,
  constraint pos_access_events_device_fk foreign key (device_id, organization_id)
    references public.pos_devices (id, organization_id) on delete restrict,
  constraint pos_access_events_session_fk foreign key (operator_session_id, organization_id)
    references public.pos_operator_sessions (id, organization_id) on delete restrict,
  constraint pos_access_events_employee_fk foreign key (actor_employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict
);
create index pos_access_events_org_created_idx
  on private.pos_access_events (organization_id, created_at desc);

alter table public.pos_access_policies enable row level security;
alter table public.pos_shared_permission_profiles enable row level security;
alter table private.pos_shared_pin_credentials enable row level security;
alter table public.pos_operator_sessions enable row level security;
alter table private.pos_access_events enable row level security;

revoke all on table public.pos_access_policies, public.pos_shared_permission_profiles,
  private.pos_shared_pin_credentials, public.pos_operator_sessions,
  private.pos_access_events
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;

notify pgrst, 'reload schema';
commit;
