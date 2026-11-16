-- TSO-5: individual station operators may open and close their own drawer.
-- Shared operators may use a manager-opened drawer but cannot own custody.
begin;

create function public.get_pos_station_shift_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare state jsonb; active_shift public.shifts%rowtype;
begin
  state := public.validate_pos_operator_session_v1(
    target_organization_id, target_device_id, target_secret,
    target_app_version, target_session_id);
  if state ->> 'ok' is distinct from 'true' then return state; end if;
  if state #>> '{session,sessionId}' <> target_session_id::text
    or not coalesce(state #> '{session,permissions}', '[]'::jsonb)
      @> '["pos.access"]'::jsonb then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  select shift.* into active_shift from public.shifts shift
  where shift.organization_id = target_organization_id
    and shift.store_id = (state #>> '{station,storeId}')::uuid
    and shift.register_id = (state #>> '{station,registerId}')::uuid
    and shift.status = 'open';
  return jsonb_build_object('ok', true,
    'organizationId', target_organization_id,
    'deviceId', target_device_id,
    'storeId', state #>> '{station,storeId}',
    'registerId', state #>> '{station,registerId}',
    'operatorSessionId', target_session_id,
    'shift', case when active_shift.id is null then null else
      jsonb_build_object('id', active_shift.id,
        'custodianEmployeeId', active_shift.opened_by_employee_id,
        'openingCashMinor', active_shift.opening_cash_minor,
        'openedAt', active_shift.opened_at) end);
end;
$$;

create function public.open_pos_station_shift_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid,
  target_opening_cash_minor bigint, target_opening_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare state jsonb; employee_id uuid; active_shift public.shifts%rowtype;
  opened public.shifts%rowtype; note text;
begin
  if target_opening_cash_minor is null or target_opening_cash_minor < 0
    or target_opening_cash_minor > 1000000000000 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  note := nullif(btrim(coalesce(target_opening_note, '')), '');
  if note is not null and char_length(note) not between 2 and 500 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  state := public.validate_pos_operator_session_v1(
    target_organization_id, target_device_id, target_secret,
    target_app_version, target_session_id);
  if state ->> 'ok' is distinct from 'true' then return state; end if;
  if state #>> '{session,sessionId}' <> target_session_id::text
    or state #>> '{session,kind}' <> 'INDIVIDUAL_OPERATOR'
    or not coalesce(state #> '{session,permissions}', '[]'::jsonb)
      @> '["pos.access","shifts.open"]'::jsonb then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  employee_id := (state #>> '{session,employeeId}')::uuid;
  perform 1 from public.employees employee
    where employee.id = employee_id
      and employee.organization_id = target_organization_id
      and employee.status = 'active' for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  perform 1 from public.registers register
    join public.stores store on store.id = register.store_id
      and store.organization_id = register.organization_id
    where register.id = (state #>> '{station,registerId}')::uuid
      and register.organization_id = target_organization_id
      and register.store_id = (state #>> '{station,storeId}')::uuid
      and register.is_active and store.is_active for update of register;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end if;
  select shift.* into active_shift from public.shifts shift
    where shift.organization_id = target_organization_id
      and shift.register_id = (state #>> '{station,registerId}')::uuid
      and shift.status = 'open' for update;
  if active_shift.id is not null then
    if active_shift.opened_by_employee_id = employee_id
      and active_shift.opening_cash_minor = target_opening_cash_minor
      and active_shift.opening_note is not distinct from note then
      return jsonb_build_object('ok', true, 'shiftId', active_shift.id,
        'openedAt', active_shift.opened_at, 'wasReplayed', true,
        'operatorSessionId', target_session_id);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'SHIFT_CONFLICT');
  end if;
  if exists (select 1 from public.shifts shift
    where shift.organization_id = target_organization_id
      and shift.opened_by_employee_id = employee_id
      and shift.status = 'open') then
    return jsonb_build_object('ok', false, 'reason', 'SHIFT_CONFLICT');
  end if;
  insert into public.shifts
    (organization_id, store_id, register_id, opened_by_employee_id,
     opening_cash_minor, opening_note, opening_operator_session_id)
  values (target_organization_id, (state #>> '{station,storeId}')::uuid,
    (state #>> '{station,registerId}')::uuid, employee_id,
    target_opening_cash_minor, note, target_session_id)
  returning * into opened;
  return jsonb_build_object('ok', true, 'shiftId', opened.id,
    'openedAt', opened.opened_at, 'wasReplayed', false,
    'operatorSessionId', target_session_id);
end;
$$;

create function public.close_pos_station_shift_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid,
  target_shift_id uuid, target_counted_cash_minor bigint,
  target_closing_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare state jsonb; employee_id uuid; active_shift public.shifts%rowtype;
  calculated_cash record; note text; closed public.shifts%rowtype;
begin
  if target_shift_id is null or target_counted_cash_minor is null
    or target_counted_cash_minor < 0
    or target_counted_cash_minor > 1000000000000 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  note := nullif(btrim(coalesce(target_closing_note, '')), '');
  if note is not null and char_length(note) not between 2 and 500 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  state := public.validate_pos_operator_session_v1(
    target_organization_id, target_device_id, target_secret,
    target_app_version, target_session_id);
  if state ->> 'ok' is distinct from 'true' then return state; end if;
  if state #>> '{session,sessionId}' <> target_session_id::text
    or state #>> '{session,kind}' <> 'INDIVIDUAL_OPERATOR'
    or not coalesce(state #> '{session,permissions}', '[]'::jsonb)
      @> '["pos.access","shifts.close"]'::jsonb then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  employee_id := (state #>> '{session,employeeId}')::uuid;
  select shift.* into active_shift from public.shifts shift
    where shift.id = target_shift_id
      and shift.organization_id = target_organization_id
      and shift.store_id = (state #>> '{station,storeId}')::uuid
      and shift.register_id = (state #>> '{station,registerId}')::uuid
    for update;
  if active_shift.id is null or active_shift.opened_by_employee_id <> employee_id then
    return jsonb_build_object('ok', false, 'reason', 'SHIFT_CONFLICT');
  end if;
  if active_shift.status = 'closed' then
    if active_shift.closing_operator_session_id = target_session_id
      and active_shift.counted_cash_minor = target_counted_cash_minor
      and active_shift.closing_note is not distinct from note then
      return jsonb_build_object('ok', true, 'shiftId', active_shift.id,
        'expectedCashMinor', active_shift.expected_cash_minor,
        'countedCashMinor', active_shift.counted_cash_minor,
        'differenceMinor', active_shift.difference_minor,
        'closedAt', active_shift.closed_at, 'wasReplayed', true,
        'operatorSessionId', target_session_id);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'SHIFT_CONFLICT');
  end if;
  if active_shift.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'SHIFT_CONFLICT');
  end if;
  select * into calculated_cash from private.calculate_shift_cash(active_shift.id);
  update public.shifts shift set status = 'closed',
    closed_by_employee_id = employee_id,
    closing_operator_session_id = target_session_id,
    expected_cash_minor = calculated_cash.expected_cash_minor,
    counted_cash_minor = target_counted_cash_minor,
    difference_minor = target_counted_cash_minor - calculated_cash.expected_cash_minor,
    closing_note = note, closed_at = now()
  where shift.id = target_shift_id and shift.organization_id = target_organization_id
  returning * into closed;
  return jsonb_build_object('ok', true, 'shiftId', closed.id,
    'expectedCashMinor', closed.expected_cash_minor,
    'countedCashMinor', closed.counted_cash_minor,
    'differenceMinor', closed.difference_minor,
    'closedAt', closed.closed_at, 'wasReplayed', false,
    'operatorSessionId', target_session_id);
end;
$$;

revoke all on function public.get_pos_station_shift_v1(
  uuid, uuid, text, text, uuid) from public, anon, authenticated,
  service_role, tindio_anon, tindio_authenticated, tindio_service,
  tindio_station_api;
revoke all on function public.open_pos_station_shift_v1(
  uuid, uuid, text, text, uuid, bigint, text) from public, anon,
  authenticated, service_role, tindio_anon, tindio_authenticated,
  tindio_service, tindio_station_api;
revoke all on function public.close_pos_station_shift_v1(
  uuid, uuid, text, text, uuid, uuid, bigint, text) from public, anon,
  authenticated, service_role, tindio_anon, tindio_authenticated,
  tindio_service, tindio_station_api;
grant execute on function public.get_pos_station_shift_v1(
  uuid, uuid, text, text, uuid) to tindio_station_api;
grant execute on function public.open_pos_station_shift_v1(
  uuid, uuid, text, text, uuid, bigint, text) to tindio_station_api;
grant execute on function public.close_pos_station_shift_v1(
  uuid, uuid, text, text, uuid, uuid, bigint, text) to tindio_station_api;

commit;
