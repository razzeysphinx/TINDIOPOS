-- Owner PIN access is a restricted named-operator policy, not a new actor identity.
-- Default off. No biometric proof or owner offline unlock is introduced.
begin;
alter table public.pos_access_policies add column owner_quick_access_enabled boolean not null default false;
alter table public.pos_access_policies add constraint pos_owner_quick_access_limits check (
 not owner_quick_access_enabled or (access_mode='INDIVIDUAL_OPERATOR_PIN'
 and operator_pin_min_length>=6 and not offline_unlock_enabled and offline_unlock_ttl_seconds=0
 and shared_permission_profile_id is null and not allow_shared_drawer_sales));
create function private.pos_employee_is_owner(target_organization_id uuid,target_employee_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.employee_roles er
 join public.roles r on r.id=er.role_id and r.organization_id=er.organization_id
 join public.employees e on e.id=er.employee_id and e.organization_id=er.organization_id
 join public.organizations o on o.id=er.organization_id
 where er.organization_id=target_organization_id and er.employee_id=target_employee_id
 and r.code='owner' and r.is_system and e.status='active' and o.status='active');
$$;
revoke all on function private.pos_employee_is_owner(uuid,uuid) from public,tindio_authenticated,tindio_anon,tindio_station_api;

create function private.guard_pos_owner_policy() returns trigger
language plpgsql security definer set search_path='' as $$
declare requested text:=current_setting('tindio.owner_quick_access_change',true);
 organization_policy public.pos_access_policies%rowtype;
begin
 if requested in ('true','false') then new.owner_quick_access_enabled:=requested::boolean; end if;
 if new.owner_quick_access_enabled or (tg_op='UPDATE' and old.owner_quick_access_enabled) then
  if not private.pos_employee_is_owner(new.organization_id,private.current_employee_id(new.organization_id)) then
   raise exception 'Only an active owner may change owner station access.' using errcode='42501'; end if;
 end if;
 if new.store_id is not null then
  select * into organization_policy from public.pos_access_policies
   where organization_id=new.organization_id and store_id is null for update;
  if organization_policy.owner_quick_access_enabled and not new.owner_quick_access_enabled then
   raise exception 'Location cannot weaken owner-only organization access.' using errcode='23514'; end if;
 elsif new.owner_quick_access_enabled and exists(select 1 from public.pos_access_policies p
   where p.organization_id=new.organization_id and p.store_id is not null and not p.owner_quick_access_enabled) then
  raise exception 'Review location overrides before enabling owner-only organization access.' using errcode='23514';
 end if;
 if tg_op='UPDATE' and new.owner_quick_access_enabled is distinct from old.owner_quick_access_enabled
  and new.policy_version<=old.policy_version then new.policy_version:=old.policy_version+1;end if;
 return new;
end;
$$;
revoke all on function private.guard_pos_owner_policy() from public,tindio_authenticated,tindio_anon,tindio_station_api;
create trigger guard_pos_owner_policy before insert or update on public.pos_access_policies
 for each row execute function private.guard_pos_owner_policy();

create function public.save_pos_owner_access_policy_v1(
 target_organization_id uuid,target_store_id uuid,target_pin_min_length integer,
 target_auto_lock_seconds integer,target_lock_on_background boolean,target_lock_after_checkout boolean,
 target_owner_quick_access_enabled boolean,target_expected_version bigint default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;previous_setting text:=coalesce(current_setting('tindio.owner_quick_access_change',true),'');
 actor uuid:=private.current_employee_id(target_organization_id);
begin
 if target_owner_quick_access_enabled is null then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 if not private.pos_employee_is_owner(target_organization_id,actor) then
  return jsonb_build_object('ok',false,'reason','ACCESS_FORBIDDEN');end if;
 perform set_config('tindio.owner_quick_access_change',target_owner_quick_access_enabled::text,true);
 result:=public.save_pos_individual_access_policy_v1(target_organization_id,target_store_id,
  target_pin_min_length,target_auto_lock_seconds,target_lock_on_background,target_lock_after_checkout,target_expected_version);
 perform set_config('tindio.owner_quick_access_change',previous_setting,true);
 if result->>'ok'='true' then
  perform private.write_audit_log(target_organization_id,'OWNER_STATION_POLICY_CHANGED','settings.manage',
   actor,actor,target_store_id,null,null,null,null,jsonb_build_object('enabled',target_owner_quick_access_enabled,
    'policy_version',result#>'{policy,version}'));
 end if;
 return result;
exception when insufficient_privilege then return jsonb_build_object('ok',false,'reason','ACCESS_FORBIDDEN');
 when check_violation then return jsonb_build_object('ok',false,'reason','POLICY_CEILING');
end;
$$;
revoke all on function public.save_pos_owner_access_policy_v1(uuid,uuid,integer,integer,boolean,boolean,boolean,bigint)
 from public,tindio_anon,tindio_station_api;
grant execute on function public.save_pos_owner_access_policy_v1(uuid,uuid,integer,integer,boolean,boolean,boolean,bigint)
 to tindio_authenticated;

create or replace function private.pos_access_policy_summary_v1(
  target_policy public.pos_access_policies
) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', target_policy.id,
    'organizationId', target_policy.organization_id,
    'storeId', target_policy.store_id,
    'mode', case when target_policy.owner_quick_access_enabled then 'OWNER_QUICK_ACCESS' else target_policy.access_mode end,
    'pinMinLength', target_policy.operator_pin_min_length,
    'autoLockSeconds', target_policy.auto_lock_seconds,
    'lockOnBackground', target_policy.lock_on_background,
    'lockAfterCheckout', target_policy.lock_after_checkout,
    'offlineUnlockEnabled', target_policy.offline_unlock_enabled,
    'sharedPermissionProfileId', target_policy.shared_permission_profile_id,
    'allowSharedDrawerSales', target_policy.allow_shared_drawer_sales,
    'version', target_policy.policy_version,
    'updatedAt', target_policy.updated_at);
$$;

create or replace function public.get_pos_station_bootstrap_v1(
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

  if access_policy.owner_quick_access_enabled and current_session.id is not null
    and not private.pos_employee_is_owner(target_organization_id,current_session.employee_id) then current_session.id:=null;end if;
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
      'mode', case when access_policy.owner_quick_access_enabled then 'OWNER_QUICK_ACCESS' else access_policy.access_mode end,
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

create or replace function public.list_pos_station_operators_v1(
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
  if bootstrap #>> '{policy,mode}' not in ('INDIVIDUAL_OPERATOR_PIN','OWNER_QUICK_ACCESS') then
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
      and (bootstrap #>> '{policy,mode}' <> 'OWNER_QUICK_ACCESS'
        or private.pos_employee_is_owner(target_organization_id,employee.id))
      and private.employee_has_permission(target_organization_id, employee.id, 'pos.access')
      and (search_text = '' or lower(employee.employee_number) like '%' || search_text || '%'
        or lower(coalesce(profile.full_name, '')) like '%' || search_text || '%')
    order by lower(coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)), employee.id
    limit 100
  ) eligible;

  return jsonb_build_object('ok', true, 'operators', operators);
end;
$$;

create or replace function public.unlock_pos_station_employee_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_employee_id uuid, target_pin text
) returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  station jsonb;
  access_policy public.pos_access_policies%rowtype;
  credential private.employee_pin_credentials%rowtype;
  actor public.employees%rowtype;
  display_name text;
  next_failed_attempts integer;
  locked boolean;
  rate_locked boolean;
  permission_version bigint;
  issued_session_id uuid;
  expiry timestamptz;
  session_expiry timestamptz;
  store_id uuid;
  register_id uuid;
begin
  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;
  if station #>> '{policy,mode}' not in ('INDIVIDUAL_OPERATOR_PIN','OWNER_QUICK_ACCESS') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_MODE_MISMATCH');
  end if;
  store_id := (station ->> 'storeId')::uuid;
  register_id := (station ->> 'registerId')::uuid;
  select policy.* into access_policy from public.pos_access_policies policy
  where policy.id = (station #>> '{policy,id}')::uuid
    and policy.organization_id = target_organization_id
    and policy.policy_version = (station #>> '{policy,version}')::bigint
  for share;
  if access_policy.id is null then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_CHANGED');
  end if;
  update public.pos_operator_sessions session
  set locked_at = now()
  where session.organization_id = target_organization_id
    and session.device_id = target_device_id
    and session.locked_at is null and session.revoked_at is null
    and session.expires_at > now()
    and (session.last_seen_at <= now()
      - make_interval(secs => access_policy.auto_lock_seconds)
      or session.access_policy_id <> access_policy.id
      or session.access_policy_version <> access_policy.policy_version);
  if exists (
    select 1 from public.pos_operator_sessions session
    where session.organization_id = target_organization_id
      and session.device_id = target_device_id
      and session.locked_at is null and session.revoked_at is null
      and session.expires_at > now()
  ) then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_LOCKED');
  end if;

  select employee.* into actor from public.employees employee
  where employee.id = target_employee_id
    and employee.organization_id = target_organization_id
    and employee.status = 'active'
  for share;
  if actor.id is null or (access_policy.owner_quick_access_enabled
    and not private.pos_employee_is_owner(target_organization_id,target_employee_id)) or not exists (
    select 1 from public.employee_stores assignment
    where assignment.organization_id = target_organization_id
      and assignment.store_id = store_id
      and assignment.employee_id = target_employee_id
  ) or not private.employee_has_permission(
    target_organization_id, target_employee_id, 'pos.access') then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;

  select * into credential from private.employee_pin_credentials pin_credential
  where pin_credential.employee_id = target_employee_id for update;
  if credential.employee_id is null then
    return jsonb_build_object('ok', false, 'reason', 'PIN_NOT_SET');
  end if;
  if private.pos_station_pin_rate_locked(target_organization_id, store_id, target_device_id)
    or (credential.locked_until is not null and credential.locked_until > now()) then
    return jsonb_build_object('ok', false, 'reason', 'PIN_LOCKED');
  end if;
  if coalesce(target_pin, '') !~ '^[0-9]{6,12}$'
    or char_length(target_pin)<access_policy.operator_pin_min_length
    or credential.pin_hash <> extensions.crypt(target_pin, credential.pin_hash) then
    next_failed_attempts := case
      when credential.failed_window_started_at is null
        or credential.failed_window_started_at < now() - interval '15 minutes' then 1
      else credential.failed_attempts + 1 end;
    locked := next_failed_attempts >= 5;
    update private.employee_pin_credentials
    set failed_attempts = least(next_failed_attempts, 5),
        failed_window_started_at = case
          when next_failed_attempts = 1 then now() else credential.failed_window_started_at end,
        locked_until = case when locked then now() + interval '5 minutes'
          * power(2, least(credential.pos_lockout_count, 3)) else null end,
        pos_lockout_count = case when locked then least(credential.pos_lockout_count + 1, 100)
          else credential.pos_lockout_count end,
        updated_at = now()
    where employee_id = target_employee_id;
    rate_locked := private.record_pos_station_pin_failure(
      target_organization_id, store_id, target_device_id);
    locked := locked or rate_locked;
    insert into private.pos_access_events
      (organization_id, store_id, device_id, event_code, reason_code,
       policy_version)
    values (target_organization_id, store_id, target_device_id,
      case when locked then 'EMPLOYEE_PIN_LOCKED' else 'EMPLOYEE_PIN_FAILED' end,
      case when locked then 'PIN_LOCKED' else 'PIN_INVALID' end,
      access_policy.policy_version);
    return jsonb_build_object('ok', false,
      'reason', case when locked then 'PIN_LOCKED' else 'PIN_INVALID' end);
  end if;

  update private.employee_pin_credentials
  set failed_attempts = 0, failed_window_started_at = null,
      locked_until = null, updated_at = now()
  where employee_id = target_employee_id;
  permission_version := private.pos_employee_permission_version(
    target_organization_id, target_employee_id);
  expiry := date_trunc('second', clock_timestamp() + interval '5 minutes');
  session_expiry := date_trunc('second', clock_timestamp() + interval '8 hours');
  insert into public.pos_operator_sessions
    (organization_id, device_id, store_id, register_id,
     operator_kind, employee_id, access_policy_id, access_policy_version,
     permission_version, verification_method, expires_at)
  values (target_organization_id, target_device_id, store_id, register_id,
    'INDIVIDUAL_OPERATOR', target_employee_id, access_policy.id,
    access_policy.policy_version, permission_version, 'ONLINE_PIN', session_expiry)
  returning id into issued_session_id;
  select coalesce(nullif(profile.full_name, ''), profile.email, actor.employee_number)
    into display_name from public.profiles profile where profile.id = actor.profile_id;
  return jsonb_build_object('ok', true, 'sessionId', issued_session_id,
    'organizationId', target_organization_id, 'deviceId', target_device_id,
    'storeId', store_id, 'registerId', register_id,
    'kind', 'INDIVIDUAL_OPERATOR', 'employeeId', target_employee_id,
    'displayName', display_name, 'policyId', access_policy.id,
    'policyVersion', access_policy.policy_version,
    'permissionVersion', permission_version, 'expiresAt', expiry,
    'sessionExpiresAt', session_expiry);
end;
$$;

create or replace function public.validate_pos_operator_session_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  station jsonb;
  operator_session public.pos_operator_sessions%rowtype;
  access_policy public.pos_access_policies%rowtype;
  shared_profile public.pos_shared_permission_profiles%rowtype;
  current_permission_version bigint;
  current_permissions text[];
  actor_name text;
begin
  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;
  if target_session_id is null then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_INVALID');
  end if;

  select session.* into operator_session from public.pos_operator_sessions session
  where session.id = target_session_id
    and session.organization_id = target_organization_id
    and session.device_id = target_device_id
    and session.store_id = (station ->> 'storeId')::uuid
    and session.register_id = (station ->> 'registerId')::uuid
  for update;
  if operator_session.id is null then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_INVALID');
  end if;
  if operator_session.revoked_at is not null or operator_session.locked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_REVOKED');
  end if;
  if operator_session.expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_EXPIRED');
  end if;
  if operator_session.verification_method <> 'ONLINE_PIN' then
    return jsonb_build_object('ok', false, 'reason', 'OFFLINE_UNLOCK_UNAVAILABLE');
  end if;
  select policy.* into access_policy from public.pos_access_policies policy
  where policy.id = (station #>> '{policy,id}')::uuid
    and policy.organization_id = target_organization_id
  for share;
  if access_policy.id is null
    or operator_session.access_policy_id <> access_policy.id
    or operator_session.access_policy_version <> access_policy.policy_version
    or (operator_session.operator_kind = 'INDIVIDUAL_OPERATOR'
      and access_policy.access_mode <> 'INDIVIDUAL_OPERATOR_PIN')
    or (operator_session.operator_kind = 'SHARED_LOCATION_OPERATOR'
      and access_policy.access_mode <> 'SHARED_LOCATION_PIN') then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_CHANGED');
  end if;
  if access_policy.owner_quick_access_enabled and (operator_session.operator_kind<>'INDIVIDUAL_OPERATOR'
    or not private.pos_employee_is_owner(target_organization_id,operator_session.employee_id)) then
    return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
  if operator_session.last_seen_at <= now()
    - make_interval(secs => access_policy.auto_lock_seconds) then
    update public.pos_operator_sessions set locked_at = now()
      where id = operator_session.id and locked_at is null;
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_LOCKED');
  end if;

  if operator_session.operator_kind = 'INDIVIDUAL_OPERATOR' then
    if not exists (
      select 1 from public.employees employee
      join public.employee_stores assignment
        on assignment.organization_id = employee.organization_id
          and assignment.employee_id = employee.id
          and assignment.store_id = operator_session.store_id
      where employee.id = operator_session.employee_id
        and employee.organization_id = target_organization_id
        and employee.status = 'active'
    ) or not private.employee_has_permission(
      target_organization_id, operator_session.employee_id, 'pos.access') then
      return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
    end if;
    current_permission_version := private.pos_employee_permission_version(
      target_organization_id, operator_session.employee_id);
    select coalesce(array_agg(distinct permission.permission_code), '{}'::text[])
      into current_permissions
    from public.employee_roles employee_role
    join public.role_permissions permission
      on permission.organization_id = employee_role.organization_id
        and permission.role_id = employee_role.role_id
    where employee_role.organization_id = target_organization_id
      and employee_role.employee_id = operator_session.employee_id;
    select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
      into actor_name
    from public.employees employee
    join public.profiles profile on profile.id = employee.profile_id
    where employee.id = operator_session.employee_id;
  else
    select profile.* into shared_profile
    from public.pos_shared_permission_profiles profile
    where profile.id = access_policy.shared_permission_profile_id
      and profile.organization_id = target_organization_id for share;
    if shared_profile.id is null
      or not 'pos.access' = any(shared_profile.permission_codes)
      or not shared_profile.permission_codes <@ array[
        'pos.access', 'pos.edit_quantity', 'pos.remove_item', 'sales.create',
        'payments.accept', 'tickets.manage', 'receipts.view', 'receipts.reprint']::text[] then
      return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
    end if;
    current_permission_version := private.pos_shared_permission_version(
      target_organization_id, operator_session.store_id, shared_profile.id);
    current_permissions := shared_profile.permission_codes;
    actor_name := 'Shared location';
  end if;
  if current_permission_version is null
    or current_permission_version <> operator_session.permission_version then
    return jsonb_build_object('ok', false, 'reason', 'PERMISSION_CHANGED');
  end if;

  update public.pos_operator_sessions
  set last_seen_at = now()
  where id = operator_session.id;

  return jsonb_build_object(
    'ok', true,
    'station', jsonb_build_object(
      'organizationId', target_organization_id,
      'storeId', operator_session.store_id,
      'registerId', operator_session.register_id,
      'deviceId', target_device_id, 'active', true),
    'session', jsonb_build_object(
      'sessionId', operator_session.id,
      'organizationId', operator_session.organization_id,
      'storeId', operator_session.store_id,
      'registerId', operator_session.register_id,
      'deviceId', operator_session.device_id,
      'kind', operator_session.operator_kind,
      'employeeId', operator_session.employee_id,
      'policyId', operator_session.access_policy_id,
      'policyVersion', operator_session.access_policy_version,
      'permissionVersion', operator_session.permission_version,
      'expiresAt', operator_session.expires_at,
      'lastSeenAt', now(),
      'lockedAt', operator_session.locked_at,
      'revokedAt', operator_session.revoked_at,
      'verificationMethod', operator_session.verification_method,
      'employeeIsOwner', private.pos_employee_is_owner(target_organization_id,operator_session.employee_id),
      'employeeActive', case when operator_session.employee_id is null then null else true end,
      'employeeAssignedToStore', case when operator_session.employee_id is null then null else true end,
      'permissions', current_permissions,
      'displayName', actor_name),
    'policy', jsonb_build_object(
      'id', access_policy.id, 'organizationId', target_organization_id,
      'storeId', access_policy.store_id,
      'mode', case when access_policy.owner_quick_access_enabled then 'OWNER_QUICK_ACCESS' else access_policy.access_mode end,
      'version', access_policy.policy_version,
      'permissionVersion', current_permission_version,
      'autoLockSeconds', access_policy.auto_lock_seconds)
  );
end;
$$;

create or replace function private.check_pos_operator_session_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  policy_store_id uuid;
  policy_mode text;
  owner_only boolean;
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

  select policy.store_id, policy.access_mode, policy.policy_version,policy.owner_quick_access_enabled
    into policy_store_id, policy_mode, current_policy_version,owner_only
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
  if owner_only and (new.operator_kind<>'INDIVIDUAL_OPERATOR' or new.verification_method<>'ONLINE_PIN'
    or not private.pos_employee_is_owner(new.organization_id,new.employee_id)) then
    raise exception 'Owner station requires a named online owner.' using errcode='42501';end if;
  return new;
end;
$$;

create or replace function public.prepare_pos_station_offline_manifest_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid, target_manifest_id uuid,
  target_verifier_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  station jsonb;
  operator_session public.pos_operator_sessions%rowtype;
  access_policy public.pos_access_policies%rowtype;
  capability private.pos_device_trusted_time_capabilities%rowtype;
  current_permission_version bigint;
  current_permissions text[];
  allowed_operations text[] := array['CATALOG_READ']::text[];
  actor_name text;
  issued_at timestamptz := date_trunc('second', clock_timestamp());
  expires_at timestamptz;
begin
  if target_session_id is null or target_manifest_id is null or target_verifier_id is null then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;

  select session.* into operator_session from public.pos_operator_sessions session
  where session.id = target_session_id
    and session.organization_id = target_organization_id
    and session.device_id = target_device_id
    and session.store_id = (station ->> 'storeId')::uuid
    and session.register_id = (station ->> 'registerId')::uuid
  for update;
  if operator_session.id is null then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_INVALID');
  end if;
  if operator_session.revoked_at is not null or operator_session.locked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_REVOKED');
  end if;
  if operator_session.expires_at <= issued_at then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_EXPIRED');
  end if;
  if operator_session.verification_method <> 'ONLINE_PIN'
    or operator_session.operator_kind <> 'INDIVIDUAL_OPERATOR'
    or operator_session.employee_id is null then
    return jsonb_build_object('ok', false, 'reason', 'OFFLINE_UNLOCK_UNAVAILABLE');
  end if;

  select policy.* into access_policy from public.pos_access_policies policy
  where policy.id = (station #>> '{policy,id}')::uuid
    and policy.organization_id = target_organization_id
  for share;
  if access_policy.id is null
    or access_policy.access_mode <> 'INDIVIDUAL_OPERATOR_PIN'
    or operator_session.access_policy_id <> access_policy.id
    or operator_session.access_policy_version <> access_policy.policy_version then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_CHANGED');
  end if;
  if access_policy.owner_quick_access_enabled or not access_policy.offline_unlock_enabled
    or access_policy.offline_unlock_ttl_seconds <= 0
    or access_policy.offline_unlock_ttl_seconds > 28800
    or access_policy.operator_pin_min_length < 6 then
    return jsonb_build_object('ok', false, 'reason', 'OFFLINE_UNLOCK_UNAVAILABLE');
  end if;
  if operator_session.last_seen_at <= issued_at
    - make_interval(secs => access_policy.auto_lock_seconds) then
    update public.pos_operator_sessions set locked_at = issued_at
      where id = operator_session.id and locked_at is null;
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_LOCKED');
  end if;
  if not exists (
    select 1 from public.employees employee
    join public.employee_stores assignment
      on assignment.organization_id = employee.organization_id
        and assignment.employee_id = employee.id
        and assignment.store_id = operator_session.store_id
    where employee.id = operator_session.employee_id
      and employee.organization_id = target_organization_id
      and employee.status = 'active'
  ) or not private.employee_has_permission(
    target_organization_id, operator_session.employee_id, 'pos.access') then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;

  current_permission_version := private.pos_employee_permission_version(
    target_organization_id, operator_session.employee_id);
  if current_permission_version is null
    or current_permission_version <> operator_session.permission_version then
    return jsonb_build_object('ok', false, 'reason', 'PERMISSION_CHANGED');
  end if;
  select coalesce(array_agg(distinct permission.permission_code order by permission.permission_code), '{}'::text[])
    into current_permissions
  from public.employee_roles employee_role
  join public.role_permissions permission
    on permission.organization_id = employee_role.organization_id
      and permission.role_id = employee_role.role_id
  where employee_role.organization_id = target_organization_id
    and employee_role.employee_id = operator_session.employee_id;
  if 'receipts.view' = any(current_permissions) then
    allowed_operations := array_append(allowed_operations, 'RECEIPT_READ');
  end if;
  if 'sales.create' = any(current_permissions)
    and 'payments.accept' = any(current_permissions) then
    allowed_operations := array_append(allowed_operations, 'CASH_SALE_CREATE');
  end if;

  select trusted.* into capability
  from private.pos_device_trusted_time_capabilities trusted
  where trusted.organization_id = target_organization_id
    and trusted.device_id = target_device_id
    and trusted.capability = 'OFFLINE_POST_REBOOT_TRUSTED_TIME_V1'
    and trusted.status = 'ACTIVE'
  for update;
  if capability.device_id is null then
    return jsonb_build_object('ok', false, 'reason', 'OFFLINE_UNLOCK_UNAVAILABLE');
  end if;
  expires_at := least(
    issued_at + make_interval(secs => access_policy.offline_unlock_ttl_seconds),
    operator_session.expires_at);
  if expires_at <= issued_at then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_EXPIRED');
  end if;

  update private.pos_offline_manifest_issuances issuance
  set revoked_at = issued_at, revoke_reason = 'REPLACED'
  where issuance.organization_id = target_organization_id
    and issuance.device_id = target_device_id
    and issuance.employee_id = operator_session.employee_id
    and issuance.revoked_at is null and issuance.expires_at > issued_at;
  insert into private.pos_offline_manifest_issuances
    (id, organization_id, device_id, store_id, register_id,
     operator_session_id, employee_id, access_policy_id, access_policy_version,
     permission_version, verifier_id, trusted_time_attestation_id,
     trusted_time_minimum_sequence, revocation_checkpoint, operations,
     issued_at, expires_at)
  values
    (target_manifest_id, target_organization_id, target_device_id,
     operator_session.store_id, operator_session.register_id,
     operator_session.id, operator_session.employee_id, access_policy.id,
     access_policy.policy_version, current_permission_version,
     target_verifier_id, capability.attestation_id, capability.trusted_sequence,
     capability.revocation_checkpoint, allowed_operations, issued_at, expires_at);
  insert into private.pos_access_events
    (organization_id, store_id, device_id, operator_session_id,
     actor_employee_id, event_code, policy_version)
  values (target_organization_id, operator_session.store_id, target_device_id,
    operator_session.id, operator_session.employee_id,
    'OFFLINE_MANIFEST_ISSUED', access_policy.policy_version);

  select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
    into actor_name
  from public.employees employee
  join public.profiles profile on profile.id = employee.profile_id
  where employee.id = operator_session.employee_id
    and employee.organization_id = target_organization_id;
  return jsonb_build_object(
    'ok', true, 'version', 1, 'manifestId', target_manifest_id,
    'organizationId', target_organization_id,
    'storeId', operator_session.store_id, 'registerId', operator_session.register_id,
    'deviceId', target_device_id, 'operatorKind', 'INDIVIDUAL_OPERATOR',
    'employeeId', operator_session.employee_id, 'displayName', actor_name,
    'policyId', access_policy.id, 'policyVersion', access_policy.policy_version,
    'permissionVersion', current_permission_version,
    'permissionCodes', to_jsonb(current_permissions),
    'verifierId', target_verifier_id,
    'issuedAtSec', extract(epoch from issued_at)::bigint,
    'expiresAtSec', extract(epoch from expires_at)::bigint,
    'revocationCheckpoint', capability.revocation_checkpoint,
    'trustedTimeCapability', capability.capability,
    'trustedTimeAttestationId', capability.attestation_id,
    'trustedTimeMinimumSequence', capability.trusted_sequence,
    'operations', to_jsonb(allowed_operations));
end;
$$;

create or replace function public.revalidate_pos_station_offline_manifest_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_manifest_id uuid, target_verifier_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  station jsonb;
  issuance private.pos_offline_manifest_issuances%rowtype;
  policy public.pos_access_policies%rowtype;
  capability private.pos_device_trusted_time_capabilities%rowtype;
  current_permission_version bigint;
  checked_at timestamptz := date_trunc('second', clock_timestamp());
  revoke_reason text;
  newly_revoked boolean := false;
begin
  if target_manifest_id is null or target_verifier_id is null then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;

  select item.* into issuance from private.pos_offline_manifest_issuances item
  where item.id = target_manifest_id
    and item.verifier_id = target_verifier_id
    and item.organization_id = target_organization_id
    and item.device_id = target_device_id
  for update;
  if issuance.id is null then
    return jsonb_build_object('ok', true, 'state', 'REVOKE',
      'manifestId', target_manifest_id, 'verifierId', target_verifier_id,
      'reason', 'MANIFEST_NOT_CURRENT');
  end if;

  if issuance.revoked_at is not null then revoke_reason := 'MANIFEST_NOT_CURRENT';
  elsif issuance.expires_at <= checked_at then revoke_reason := 'MANIFEST_EXPIRED';
  elsif issuance.store_id <> (station ->> 'storeId')::uuid
    or issuance.register_id <> (station ->> 'registerId')::uuid then
    revoke_reason := 'STATION_CHANGED';
  elsif exists (select 1 from public.pos_operator_sessions session
    where session.id = issuance.operator_session_id
      and session.organization_id = issuance.organization_id
      and session.revoked_at is not null) then revoke_reason := 'SESSION_REVOKED';
  else
    select trusted.* into capability
    from private.pos_device_trusted_time_capabilities trusted
    where trusted.device_id = issuance.device_id
      and trusted.organization_id = issuance.organization_id
      and trusted.capability = 'OFFLINE_POST_REBOOT_TRUSTED_TIME_V1';
    if capability.device_id is null or capability.status <> 'ACTIVE'
      or capability.attestation_id <> issuance.trusted_time_attestation_id
      or capability.revocation_checkpoint <> issuance.revocation_checkpoint then
      revoke_reason := 'TRUST_REVOKED';
    end if;
  end if;

  if revoke_reason is null then
    select current_policy.* into policy from public.pos_access_policies current_policy
    where current_policy.id = issuance.access_policy_id
      and current_policy.organization_id = issuance.organization_id;
    if policy.id is null or policy.access_mode <> 'INDIVIDUAL_OPERATOR_PIN' or policy.owner_quick_access_enabled
      or not policy.offline_unlock_enabled
      or policy.policy_version <> issuance.access_policy_version
      or policy.operator_pin_min_length < 6 then revoke_reason := 'POLICY_CHANGED';
    end if;
  end if;

  if revoke_reason is null and not exists (
    select 1 from public.employees employee
    join public.employee_stores assignment
      on assignment.organization_id = employee.organization_id
        and assignment.employee_id = employee.id
        and assignment.store_id = issuance.store_id
    where employee.id = issuance.employee_id
      and employee.organization_id = issuance.organization_id
      and employee.status = 'active'
  ) then revoke_reason := 'OPERATOR_UNAUTHORIZED'; end if;
  if revoke_reason is null and not private.employee_has_permission(
    issuance.organization_id, issuance.employee_id, 'pos.access') then
    revoke_reason := 'OPERATOR_UNAUTHORIZED';
  end if;
  if revoke_reason is null then
    current_permission_version := private.pos_employee_permission_version(
      issuance.organization_id, issuance.employee_id);
    if current_permission_version is null
      or current_permission_version <> issuance.permission_version then
      revoke_reason := 'PERMISSION_CHANGED';
    end if;
  end if;

  if revoke_reason is not null then
    if issuance.revoked_at is null then
      update private.pos_offline_manifest_issuances item
      set revoked_at = checked_at, revoke_reason = revoke_reason
      where item.id = issuance.id;
      newly_revoked := true;
    end if;
    if newly_revoked then
      insert into private.pos_access_events
        (organization_id, store_id, device_id, operator_session_id,
         actor_employee_id, event_code, reason_code, policy_version)
      values (issuance.organization_id, issuance.store_id, issuance.device_id,
        issuance.operator_session_id, issuance.employee_id,
        'OFFLINE_MANIFEST_REVOKED', revoke_reason, issuance.access_policy_version);
    end if;
    return jsonb_build_object('ok', true, 'state', 'REVOKE',
      'manifestId', issuance.id, 'verifierId', issuance.verifier_id,
      'reason', revoke_reason);
  end if;

  return jsonb_build_object('ok', true, 'state', 'CURRENT',
    'manifestId', issuance.id, 'verifierId', issuance.verifier_id,
    'policyVersion', issuance.access_policy_version,
    'permissionVersion', issuance.permission_version,
    'revocationCheckpoint', issuance.revocation_checkpoint,
    'expiresAt', to_char(issuance.expires_at at time zone 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
end;
$$;
notify pgrst,'reload schema';
commit;
