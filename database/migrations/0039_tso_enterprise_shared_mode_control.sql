-- TSO-4: default-deny organization control for shared operator access.
begin;

create table private.pos_shared_mode_controls (
  organization_id uuid primary key references public.organizations (id) on delete restrict,
  allowed boolean not null default false,
  version bigint not null default 1 check (version > 0),
  updated_by_employee_id uuid not null,
  updated_at timestamptz not null default now(),
  constraint pos_shared_mode_controls_actor_fk
    foreign key (updated_by_employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict
);
alter table private.pos_shared_mode_controls enable row level security;
revoke all on table private.pos_shared_mode_controls
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;

create function private.pos_shared_mode_allowed_v1(target_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select control.allowed from private.pos_shared_mode_controls control
    where control.organization_id = target_organization_id), false);
$$;

create function private.guard_pos_shared_mode_policy_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.access_mode = 'SHARED_LOCATION_PIN'
    and not private.pos_shared_mode_allowed_v1(new.organization_id) then
    raise exception 'Shared station access is disabled for this organization.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_pos_shared_mode_policy_v1
  before insert or update of access_mode on public.pos_access_policies
  for each row execute function private.guard_pos_shared_mode_policy_v1();

create function public.get_pos_shared_mode_control_v1(target_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  control private.pos_shared_mode_controls%rowtype;
begin
  if target_organization_id is null
    or private.current_employee_id(target_organization_id) is null
    or not private.has_permission(target_organization_id, 'settings.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  select * into control from private.pos_shared_mode_controls row_control
  where row_control.organization_id = target_organization_id;
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'allowed', coalesce(control.allowed, false),
    'version', coalesce(control.version, 0));
end;
$$;

create function public.set_pos_shared_mode_control_v1(
  target_organization_id uuid, target_allowed boolean, target_expected_version bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid;
  control private.pos_shared_mode_controls%rowtype;
  next_version bigint;
begin
  actor_id := private.current_employee_id(target_organization_id);
  if target_organization_id is null or actor_id is null
    or not private.has_permission(target_organization_id, 'organization.manage')
    or not private.has_permission(target_organization_id, 'stores.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_allowed is null or target_expected_version is null
    or target_expected_version < 0 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  perform 1 from public.organizations organization
  where organization.id = target_organization_id and organization.status = 'active'
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  select * into control from private.pos_shared_mode_controls row_control
  where row_control.organization_id = target_organization_id for update;
  if coalesce(control.version, 0) <> target_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_VERSION_CONFLICT');
  end if;
  if coalesce(control.allowed, false) = target_allowed then
    return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
      'allowed', target_allowed, 'version', coalesce(control.version, 0));
  end if;
  if control.organization_id is null then
    insert into private.pos_shared_mode_controls
      (organization_id, allowed, updated_by_employee_id)
    values (target_organization_id, target_allowed, actor_id)
    returning version into next_version;
  else
    update private.pos_shared_mode_controls row_control
    set allowed = target_allowed, version = row_control.version + 1,
      updated_by_employee_id = actor_id, updated_at = now()
    where row_control.organization_id = target_organization_id
    returning version into next_version;
  end if;
  if not target_allowed then
    update public.pos_operator_sessions session
    set locked_at = coalesce(session.locked_at, now()),
      revoked_at = now(), revoke_reason = 'SHARED_MODE_DISABLED'
    where session.organization_id = target_organization_id
      and session.operator_kind = 'SHARED_LOCATION_OPERATOR'
      and session.revoked_at is null;
    update public.pos_access_policies policy
    set access_mode = 'INDIVIDUAL_OPERATOR_PIN', shared_permission_profile_id = null,
      allow_shared_drawer_sales = false, offline_unlock_enabled = false,
      offline_unlock_ttl_seconds = 0,
      policy_version = policy.policy_version + 1,
      updated_by_employee_id = actor_id, updated_at = now()
    where policy.organization_id = target_organization_id
      and policy.access_mode = 'SHARED_LOCATION_PIN';
    update private.pos_shared_pin_credentials credential
    set revoked_at = now()
    where credential.organization_id = target_organization_id
      and credential.revoked_at is null;
  end if;
  insert into private.pos_access_events
    (organization_id, actor_employee_id, event_code)
  values (target_organization_id, actor_id,
    case when target_allowed then 'SHARED_MODE_ENABLED' else 'SHARED_MODE_DISABLED' end);
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'allowed', target_allowed, 'version', next_version);
end;
$$;

revoke all on function private.pos_shared_mode_allowed_v1(uuid),
  private.guard_pos_shared_mode_policy_v1(),
  public.get_pos_shared_mode_control_v1(uuid),
  public.set_pos_shared_mode_control_v1(uuid, boolean, bigint)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.get_pos_shared_mode_control_v1(uuid),
  public.set_pos_shared_mode_control_v1(uuid, boolean, bigint)
  to tindio_authenticated;

notify pgrst, 'reload schema';
commit;
