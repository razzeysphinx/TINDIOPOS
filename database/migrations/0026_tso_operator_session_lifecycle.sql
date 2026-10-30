-- TSO-3: fresh, database-owned session state for refresh and protected
-- requests; idempotent station-bound lock/revoke. No direct table grants.
begin;

create function public.validate_pos_operator_session_v1(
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
      'employeeActive', case when operator_session.employee_id is null then null else true end,
      'employeeAssignedToStore', case when operator_session.employee_id is null then null else true end,
      'permissions', current_permissions,
      'displayName', actor_name),
    'policy', jsonb_build_object(
      'id', access_policy.id, 'organizationId', target_organization_id,
      'storeId', access_policy.store_id,
      'mode', access_policy.access_mode,
      'version', access_policy.policy_version,
      'permissionVersion', current_permission_version,
      'autoLockSeconds', access_policy.auto_lock_seconds)
  );
end;
$$;

create function public.end_pos_operator_session_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid,
  target_action text, target_reason text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  station jsonb;
  operator_session public.pos_operator_sessions%rowtype;
begin
  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;
  if target_action not in ('LOCK', 'REVOKE')
    or (target_action = 'REVOKE'
      and target_reason not in ('MANUAL_REVOKE', 'DEVICE_SECURITY', 'ACCOUNT_SECURITY')) then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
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
  if target_action = 'LOCK' and operator_session.locked_at is null then
    update public.pos_operator_sessions set locked_at = now()
    where id = operator_session.id;
  elsif target_action = 'REVOKE' and operator_session.revoked_at is null then
    update public.pos_operator_sessions
    set revoked_at = now(), revoke_reason = target_reason,
        locked_at = coalesce(locked_at, now())
    where id = operator_session.id;
  end if;
  return jsonb_build_object('ok', true, 'sessionId', operator_session.id,
    'state', case when target_action = 'LOCK' then 'LOCKED' else 'REVOKED' end);
end;
$$;

revoke all on function public.validate_pos_operator_session_v1(uuid, uuid, text, text, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
revoke all on function public.end_pos_operator_session_v1(uuid, uuid, text, text, uuid, text, text)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
grant execute on function public.validate_pos_operator_session_v1(uuid, uuid, text, text, uuid)
  to tindio_station_api;
grant execute on function public.end_pos_operator_session_v1(uuid, uuid, text, text, uuid, text, text)
  to tindio_station_api;

notify pgrst, 'reload schema';
commit;
