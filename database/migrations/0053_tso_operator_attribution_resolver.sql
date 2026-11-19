-- TSO-8: one canonical, legacy-compatible operator attribution resolver for
-- receipts, financial reports, shift reports, audit views, and exports.
begin;

create function private.resolve_pos_operator_attribution_v1(
  target_organization_id uuid,
  target_operator_session_id uuid,
  target_legacy_employee_id uuid,
  target_fallback_label text,
  target_store_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  session_row public.pos_operator_sessions%rowtype;
  employee_label text;
  store_label text;
  fallback_label text := nullif(btrim(coalesce(target_fallback_label, '')), '');
begin
  if target_organization_id is null then
    return jsonb_build_object('kind', 'LEGACY_UNATTRIBUTED', 'integrity', 'BROKEN',
      'operatorSessionId', null, 'employeeId', null, 'label',
      coalesce(fallback_label, 'Unattributed legacy activity'));
  end if;
  if target_operator_session_id is not null then
    select item.* into session_row from public.pos_operator_sessions item
    where item.id = target_operator_session_id
      and item.organization_id = target_organization_id;
    if session_row.id is null
      or (target_store_id is not null and session_row.store_id <> target_store_id) then
      return jsonb_build_object('kind', 'LEGACY_UNATTRIBUTED', 'integrity', 'BROKEN',
        'operatorSessionId', target_operator_session_id, 'employeeId', null,
        'label', coalesce(fallback_label, 'Unknown operator session'));
    end if;
    if session_row.operator_kind = 'SHARED_LOCATION_OPERATOR' then
      if session_row.employee_id is not null or target_legacy_employee_id is not null then
        return jsonb_build_object('kind', 'SHARED_LOCATION_OPERATOR', 'integrity', 'BROKEN',
          'operatorSessionId', session_row.id, 'employeeId', null,
          'label', 'Shared location · attribution conflict');
      end if;
      select store.name into store_label from public.stores store
      where store.id = session_row.store_id and store.organization_id = target_organization_id;
      return jsonb_build_object('kind', 'SHARED_LOCATION_OPERATOR', 'integrity', 'VERIFIED',
        'operatorSessionId', session_row.id, 'employeeId', null,
        'label', 'Shared location · ' || coalesce(store_label, 'Unknown store'));
    end if;
    if session_row.operator_kind <> 'INDIVIDUAL_OPERATOR'
      or session_row.employee_id is null
      or (target_legacy_employee_id is not null
        and target_legacy_employee_id <> session_row.employee_id) then
      return jsonb_build_object('kind', 'INDIVIDUAL_OPERATOR', 'integrity', 'BROKEN',
        'operatorSessionId', session_row.id, 'employeeId', session_row.employee_id,
        'label', coalesce(fallback_label, 'Individual operator · attribution conflict'));
    end if;
    select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
      into employee_label
    from public.employees employee left join public.profiles profile on profile.id = employee.profile_id
    where employee.id = session_row.employee_id and employee.organization_id = target_organization_id;
    return jsonb_build_object('kind', 'INDIVIDUAL_OPERATOR', 'integrity', 'VERIFIED',
      'operatorSessionId', session_row.id, 'employeeId', session_row.employee_id,
      'label', coalesce(fallback_label, employee_label, 'Unknown employee'));
  end if;
  if target_legacy_employee_id is not null then
    select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
      into employee_label
    from public.employees employee left join public.profiles profile on profile.id = employee.profile_id
    where employee.id = target_legacy_employee_id and employee.organization_id = target_organization_id;
    return jsonb_build_object('kind', 'LEGACY_EMPLOYEE',
      'integrity', case when employee_label is null then 'BROKEN' else 'LEGACY' end,
      'operatorSessionId', null, 'employeeId', target_legacy_employee_id,
      'label', coalesce(fallback_label, employee_label, 'Unknown legacy employee'));
  end if;
  return jsonb_build_object('kind', 'LEGACY_UNATTRIBUTED', 'integrity', 'LEGACY',
    'operatorSessionId', null, 'employeeId', null,
    'label', coalesce(fallback_label, 'Unattributed legacy activity'));
end;
$$;

revoke all on function private.resolve_pos_operator_attribution_v1(uuid,uuid,uuid,text,uuid)
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;

comment on function private.resolve_pos_operator_attribution_v1(uuid,uuid,uuid,text,uuid)
is 'Canonical TSO-8 reporting attribution. Shared sessions never inherit a legacy employee or enrolling owner.';

commit;
