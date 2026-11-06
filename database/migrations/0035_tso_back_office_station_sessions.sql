-- TSO-4: human-account station session observation and revocation.
begin;

create index pos_operator_sessions_org_store_opened_idx
  on public.pos_operator_sessions (organization_id, store_id, opened_at desc, id desc);

create function public.list_pos_station_sessions_back_office_v1(
  target_organization_id uuid, target_store_id uuid default null,
  target_limit integer default 50
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  rows jsonb;
begin
  if target_organization_id is null
    or private.current_employee_id(target_organization_id) is null
    or not private.has_permission(target_organization_id, 'devices.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_limit is null or target_limit not between 1 and 100 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  if target_store_id is not null and not exists (
    select 1 from public.stores store
    where store.id = target_store_id and store.organization_id = target_organization_id
      and private.has_store_read_scope(target_organization_id, store.id)
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STORE_SCOPE_INVALID');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'sessionId', session.id,
    'organizationId', session.organization_id,
    'storeId', session.store_id,
    'registerId', session.register_id,
    'deviceId', session.device_id,
    'deviceName', session.device_name,
    'operatorKind', session.operator_kind,
    'employeeId', session.employee_id,
    'verificationMethod', session.verification_method,
    'openedAt', session.opened_at,
    'lastSeenAt', session.last_seen_at,
    'expiresAt', session.expires_at,
    'lockedAt', session.locked_at,
    'revokedAt', session.revoked_at,
    'revokeReason', session.revoke_reason,
    'state', case when session.revoked_at is not null then 'REVOKED'
      when session.locked_at is not null then 'LOCKED'
      when session.expires_at <= now() then 'EXPIRED'
      else 'OPEN' end
  ) order by session.opened_at desc, session.id desc), '[]'::jsonb) into rows
  from (
    select operator_session.*, device.name as device_name
    from public.pos_operator_sessions operator_session
    join public.pos_devices device on device.id = operator_session.device_id
      and device.organization_id = operator_session.organization_id
    where operator_session.organization_id = target_organization_id
      and (target_store_id is null or operator_session.store_id = target_store_id)
      and private.has_store_read_scope(target_organization_id, operator_session.store_id)
    order by operator_session.opened_at desc, operator_session.id desc
    limit target_limit
  ) session;
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'storeId', target_store_id, 'sessions', rows);
end;
$$;

create function public.revoke_pos_station_session_back_office_v1(
  target_organization_id uuid, target_session_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid;
  operator_session public.pos_operator_sessions%rowtype;
  was_revoked boolean;
begin
  actor_id := private.current_employee_id(target_organization_id);
  if target_organization_id is null or actor_id is null
    or not private.has_permission(target_organization_id, 'devices.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_session_id is null then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  select session.* into operator_session from public.pos_operator_sessions session
  where session.id = target_session_id and session.organization_id = target_organization_id
    and private.has_store_read_scope(target_organization_id, session.store_id)
  for update;
  if operator_session.id is null then
    return jsonb_build_object('ok', false, 'reason', 'SESSION_NOT_FOUND');
  end if;
  was_revoked := operator_session.revoked_at is not null;
  if not was_revoked then
    update public.pos_operator_sessions session set
      revoked_at = now(), revoke_reason = 'MANUAL_REVOKE',
      locked_at = coalesce(session.locked_at, now())
    where session.id = operator_session.id and session.organization_id = target_organization_id
    returning * into operator_session;
    insert into private.pos_access_events
      (organization_id, store_id, device_id, operator_session_id,
       actor_employee_id, event_code, reason_code, policy_version)
    values (target_organization_id, operator_session.store_id,
      operator_session.device_id, operator_session.id, actor_id,
      'BACK_OFFICE_SESSION_REVOKED', 'MANUAL_REVOKE',
      operator_session.access_policy_version);
  end if;
  return jsonb_build_object('ok', true, 'sessionId', operator_session.id,
    'revokedAt', operator_session.revoked_at, 'alreadyRevoked', was_revoked);
end;
$$;

revoke all on function public.list_pos_station_sessions_back_office_v1(uuid, uuid, integer)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
revoke all on function public.revoke_pos_station_session_back_office_v1(uuid, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.list_pos_station_sessions_back_office_v1(uuid, uuid, integer)
  to tindio_authenticated;
grant execute on function public.revoke_pos_station_session_back_office_v1(uuid, uuid)
  to tindio_authenticated;

notify pgrst, 'reload schema';
commit;
