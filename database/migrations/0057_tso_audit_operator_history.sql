-- TSO-8: guarded audit-history readers with canonical operator attribution
-- and explicit individual/shared/legacy filtering.
begin;

create function public.list_security_audit_history_v1(
  target_organization_id uuid,
  target_store_id uuid default null,
  target_operator_kind text default null,
  target_limit integer default 30
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  events jsonb;
begin
  if target_organization_id is null
    or private.current_employee_id(target_organization_id) is null
    or not private.has_permission(target_organization_id, 'audit.view') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_limit is null or target_limit not between 1 and 100
    or (target_operator_kind is not null and target_operator_kind not in (
      'INDIVIDUAL_OPERATOR', 'SHARED_LOCATION_OPERATOR',
      'LEGACY_EMPLOYEE', 'LEGACY_UNATTRIBUTED')) then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  if target_store_id is not null and not exists (
    select 1 from public.stores store
    where store.id = target_store_id
      and store.organization_id = target_organization_id
      and private.has_store_read_scope(target_organization_id, store.id)
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STORE_SCOPE_INVALID');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', row.id, 'store_id', row.store_id, 'register_id', row.register_id,
    'event_type', row.event_type, 'operation_code', row.operation_code,
    'amount_minor', row.amount_minor, 'reason', row.reason,
    'actor_employee_id', row.actor_employee_id,
    'operator_session_id', row.operator_session_id,
    'operator', row.attribution, 'created_at', row.created_at
  ) order by row.created_at desc, row.id desc), '[]'::jsonb)
  into events
  from (select filtered.* from (
    select audit.*, private.resolve_pos_operator_attribution_v1(
      audit.organization_id, audit.operator_session_id,
      audit.actor_employee_id, coalesce(profile.full_name, profile.email),
      audit.store_id) as attribution
    from public.audit_logs audit
    left join public.employees employee
      on employee.id = audit.actor_employee_id
     and employee.organization_id = audit.organization_id
    left join public.profiles profile on profile.id = employee.profile_id
    where audit.organization_id = target_organization_id
      and (target_store_id is null or audit.store_id = target_store_id)
      and ((audit.store_id is not null
          and private.has_store_read_scope(target_organization_id, audit.store_id))
        or (audit.store_id is null
          and private.has_permission(target_organization_id, 'stores.manage')))
    order by audit.created_at desc, audit.id desc
    limit 100
  ) filtered
  where target_operator_kind is null
    or filtered.attribution ->> 'kind' = target_operator_kind
  order by filtered.created_at desc, filtered.id desc
  limit target_limit) row;

  return jsonb_build_object('ok', true,
    'organizationId', target_organization_id,
    'storeId', target_store_id,
    'operatorKind', target_operator_kind,
    'events', events);
end;
$$;

revoke all on function public.list_security_audit_history_v1(uuid, uuid, text, integer)
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.list_security_audit_history_v1(uuid, uuid, text, integer)
  to tindio_authenticated;

create function public.list_pos_access_history_back_office_v2(
  target_organization_id uuid,
  target_store_id uuid default null,
  target_operator_kind text default null,
  target_before_at timestamptz default null,
  target_before_id uuid default null,
  target_limit integer default 50
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  events jsonb;
begin
  if target_organization_id is null
    or private.current_employee_id(target_organization_id) is null
    or not private.has_permission(target_organization_id, 'audit.view') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_limit is null or target_limit not between 1 and 100
    or (target_before_at is null) <> (target_before_id is null)
    or (target_operator_kind is not null and target_operator_kind not in (
      'INDIVIDUAL_OPERATOR', 'SHARED_LOCATION_OPERATOR',
      'LEGACY_EMPLOYEE', 'LEGACY_UNATTRIBUTED')) then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  if target_store_id is not null and not exists (
    select 1 from public.stores store
    where store.id = target_store_id
      and store.organization_id = target_organization_id
      and private.has_store_read_scope(target_organization_id, store.id)
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STORE_SCOPE_INVALID');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'eventId', row.id, 'organizationId', row.organization_id,
    'storeId', row.store_id, 'deviceId', row.device_id,
    'operatorSessionId', row.operator_session_id,
    'actorEmployeeId', row.actor_employee_id,
    'operator', row.attribution,
    'eventCode', row.event_code, 'reasonCode', row.reason_code,
    'policyVersion', row.policy_version, 'createdAt', row.created_at
  ) order by row.created_at desc, row.id desc), '[]'::jsonb)
  into events
  from (select filtered.* from (
    select access_event.*, private.resolve_pos_operator_attribution_v1(
      access_event.organization_id, access_event.operator_session_id,
      access_event.actor_employee_id, coalesce(profile.full_name, profile.email),
      access_event.store_id) as attribution
    from private.pos_access_events access_event
    left join public.employees employee
      on employee.id = access_event.actor_employee_id
     and employee.organization_id = access_event.organization_id
    left join public.profiles profile on profile.id = employee.profile_id
    where access_event.organization_id = target_organization_id
      and (target_store_id is null or access_event.store_id = target_store_id)
      and ((access_event.store_id is not null
          and private.has_store_read_scope(target_organization_id, access_event.store_id))
        or (access_event.store_id is null
          and private.has_permission(target_organization_id, 'stores.manage')))
      and (target_before_at is null
        or (access_event.created_at, access_event.id)
          < (target_before_at, target_before_id))
    order by access_event.created_at desc, access_event.id desc
    limit 200
  ) filtered
  where target_operator_kind is null
    or filtered.attribution ->> 'kind' = target_operator_kind
  order by filtered.created_at desc, filtered.id desc
  limit target_limit) row;

  return jsonb_build_object('ok', true,
    'organizationId', target_organization_id,
    'storeId', target_store_id,
    'operatorKind', target_operator_kind,
    'events', events);
end;
$$;

revoke all on function public.list_pos_access_history_back_office_v2(
  uuid, uuid, text, timestamptz, uuid, integer)
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.list_pos_access_history_back_office_v2(
  uuid, uuid, text, timestamptz, uuid, integer) to tindio_authenticated;

notify pgrst, 'reload schema';
commit;
