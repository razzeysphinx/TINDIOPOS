-- TSO-4: bounded, store-scoped account access to immutable station audit events.
begin;

create index pos_access_events_org_created_id_idx
  on private.pos_access_events (organization_id, created_at desc, id desc);
create index pos_access_events_org_store_created_id_idx
  on private.pos_access_events (organization_id, store_id, created_at desc, id desc);

create function public.list_pos_access_history_back_office_v1(
  target_organization_id uuid, target_store_id uuid default null,
  target_before_at timestamptz default null, target_before_id uuid default null,
  target_limit integer default 50
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  rows jsonb;
begin
  if target_organization_id is null
    or private.current_employee_id(target_organization_id) is null
    or not private.has_permission(target_organization_id, 'audit.view') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_limit is null or target_limit not between 1 and 100
    or (target_before_at is null) <> (target_before_id is null) then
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
    'eventId', event.id,
    'organizationId', event.organization_id,
    'storeId', event.store_id,
    'deviceId', event.device_id,
    'operatorSessionId', event.operator_session_id,
    'actorEmployeeId', event.actor_employee_id,
    'eventCode', event.event_code,
    'reasonCode', event.reason_code,
    'policyVersion', event.policy_version,
    'createdAt', event.created_at
  ) order by event.created_at desc, event.id desc), '[]'::jsonb) into rows
  from (
    select audit_event.* from private.pos_access_events audit_event
    where audit_event.organization_id = target_organization_id
      and (target_store_id is null or audit_event.store_id = target_store_id)
      and (
        (audit_event.store_id is not null
          and private.has_store_read_scope(target_organization_id, audit_event.store_id))
        or (audit_event.store_id is null
          and private.has_permission(target_organization_id, 'stores.manage'))
      )
      and (target_before_at is null
        or (audit_event.created_at, audit_event.id) < (target_before_at, target_before_id))
    order by audit_event.created_at desc, audit_event.id desc
    limit target_limit
  ) event;
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'storeId', target_store_id, 'events', rows);
end;
$$;

revoke all on function public.list_pos_access_history_back_office_v1(
  uuid, uuid, timestamptz, uuid, integer)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.list_pos_access_history_back_office_v1(
  uuid, uuid, timestamptz, uuid, integer) to tindio_authenticated;

notify pgrst, 'reload schema';
commit;
