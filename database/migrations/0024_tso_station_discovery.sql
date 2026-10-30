-- TSO-3: station-only discovery. These SECURITY DEFINER functions expose only
-- bounded policy/operator projections after the existing device secret check.
-- They do not grant direct access to access policies, PINs, or sessions.
begin;

-- Provision its password/connection outside migrations. With no password,
-- this login cannot be used until the deployment's station credential is set.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'tindio_station_api') then
    create role tindio_station_api login noinherit;
  end if;
end;
$$;

create function public.get_pos_station_bootstrap_v1(
  target_organization_id uuid,
  target_device_id uuid,
  target_secret text,
  target_app_version text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  station record;
  access_policy public.pos_access_policies%rowtype;
  current_session public.pos_operator_sessions%rowtype;
  current_name text;
begin
  if target_organization_id is null or target_device_id is null
    or coalesce(target_secret, '') !~ '^[0-9A-Fa-f]{64}$'
    or nullif(btrim(coalesce(target_app_version, '')), '') is null
    or char_length(target_app_version) > 80 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  if not exists (
    select 1 from public.organizations organization
    where organization.id = target_organization_id and organization.status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end if;

  begin
    select verified.device_id, verified.store_id, verified.register_id,
      verified.device_name, verified.app_version
    into station
    from private.verify_pos_device_credential(
      target_organization_id, target_device_id, target_secret, target_app_version
    ) verified;
  exception when insufficient_privilege then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end;

  if station.device_id is null or not exists (
    select 1 from public.registers register_row
    where register_row.id = station.register_id
      and register_row.organization_id = target_organization_id
      and register_row.store_id = station.store_id
      and register_row.is_active
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end if;

  select policy.* into access_policy
  from public.pos_access_policies policy
  where policy.organization_id = target_organization_id
    and (policy.store_id = station.store_id or policy.store_id is null)
  order by (policy.store_id is not null) desc
  limit 1;

  if access_policy.id is null then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_LOCKED');
  end if;

  select session.* into current_session
  from public.pos_operator_sessions session
  where session.organization_id = target_organization_id
    and session.device_id = station.device_id
    and session.store_id = station.store_id
    and session.register_id = station.register_id
    and session.locked_at is null and session.revoked_at is null
    and session.expires_at > now()
    and session.last_seen_at > now() - make_interval(secs => access_policy.auto_lock_seconds)
    and session.access_policy_id = access_policy.id
    and session.access_policy_version = access_policy.policy_version
  order by session.opened_at desc, session.id desc
  limit 1;

  if current_session.id is not null and current_session.employee_id is not null then
    select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
    into current_name
    from public.employees employee
    join public.profiles profile on profile.id = employee.profile_id
    where employee.id = current_session.employee_id
      and employee.organization_id = target_organization_id
      and employee.status = 'active';
    if current_name is null then current_session.id := null; end if;
  end if;

  return jsonb_build_object(
    'ok', true, 'protocolVersion', 1,
    'organizationId', target_organization_id,
    'storeId', station.store_id, 'registerId', station.register_id,
    'deviceId', station.device_id, 'deviceName', station.device_name,
    'policy', jsonb_build_object(
      'id', access_policy.id, 'version', access_policy.policy_version,
      'mode', access_policy.access_mode,
      'pinMinLength', access_policy.operator_pin_min_length,
      'autoLockSeconds', access_policy.auto_lock_seconds,
      'lockOnBackground', access_policy.lock_on_background,
      'lockAfterCheckout', access_policy.lock_after_checkout,
      'offlineUnlockEnabled', false
    ),
    'currentOperator', case
      when current_session.id is null then null
      when current_session.operator_kind = 'SHARED_LOCATION_OPERATOR' then
        jsonb_build_object('kind', 'SHARED_LOCATION_OPERATOR',
          'employeeId', null, 'displayName', 'Shared location')
      else jsonb_build_object('kind', 'INDIVIDUAL_OPERATOR',
        'employeeId', current_session.employee_id, 'displayName', current_name)
    end
  );
end;
$$;

create function public.list_pos_station_operators_v1(
  target_organization_id uuid,
  target_device_id uuid,
  target_secret text,
  target_app_version text,
  target_search text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  bootstrap jsonb;
  search_text text;
  operators jsonb;
begin
  bootstrap := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version
  );
  if bootstrap ->> 'ok' <> 'true' then return bootstrap; end if;
  if bootstrap #>> '{policy,mode}' <> 'INDIVIDUAL_OPERATOR_PIN' then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_MODE_MISMATCH');
  end if;
  search_text := lower(btrim(coalesce(target_search, '')));
  if char_length(search_text) > 80 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'employeeId', eligible.id,
    'employeeNumber', eligible.employee_number,
    'displayName', eligible.display_name,
    'pinReady', eligible.pin_ready
  ) order by lower(eligible.display_name), eligible.id), '[]'::jsonb)
  into operators
  from (
    select employee.id, employee.employee_number,
      coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number) as display_name,
      (credential.employee_id is not null) as pin_ready
    from public.employees employee
    join public.profiles profile on profile.id = employee.profile_id
    join public.employee_stores assignment
      on assignment.organization_id = employee.organization_id
      and assignment.employee_id = employee.id
      and assignment.store_id = (bootstrap ->> 'storeId')::uuid
    left join private.employee_pin_credentials credential
      on credential.employee_id = employee.id
    where employee.organization_id = target_organization_id
      and employee.status = 'active'
      and private.employee_has_permission(target_organization_id, employee.id, 'pos.access')
      and (search_text = '' or lower(employee.employee_number) like '%' || search_text || '%'
        or lower(coalesce(profile.full_name, '')) like '%' || search_text || '%')
    order by lower(coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)), employee.id
    limit 100
  ) eligible;

  return jsonb_build_object('ok', true, 'operators', operators);
end;
$$;

revoke all on function public.get_pos_station_bootstrap_v1(uuid, uuid, text, text)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
revoke all on function public.list_pos_station_operators_v1(uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;

grant execute on function public.get_pos_station_bootstrap_v1(uuid, uuid, text, text)
  to tindio_anon, tindio_authenticated, tindio_station_api;
grant execute on function public.list_pos_station_operators_v1(uuid, uuid, text, text, text)
  to tindio_anon, tindio_authenticated, tindio_station_api;

grant usage on schema public to tindio_station_api;

-- Neon Data API currently selects the provider-managed "anonymous" role for
-- requests without a JWT. Grant only these credential-gated entry points;
-- do not make that role inherit the full canonical anonymous role.
do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anonymous') then
    grant execute on function public.get_pos_station_bootstrap_v1(uuid, uuid, text, text)
      to anonymous;
    grant execute on function public.list_pos_station_operators_v1(uuid, uuid, text, text, text)
      to anonymous;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
