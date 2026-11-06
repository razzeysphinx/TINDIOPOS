-- TSO-4: expose only the existence of a credential to authorized managers.
begin;

create function public.list_pos_employee_pin_readiness_back_office_v1(
  target_organization_id uuid
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  rows jsonb;
begin
  if target_organization_id is null
    or private.current_employee_id(target_organization_id) is null
    or not private.has_permission(target_organization_id, 'employees.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'employeeId', employee.id,
    'pinIsSet', credential.employee_id is not null
  ) order by employee.id), '[]'::jsonb) into rows
  from public.employees employee
  left join private.employee_pin_credentials credential
    on credential.employee_id = employee.id
  where employee.organization_id = target_organization_id
    and private.can_access_employee_store_scope(target_organization_id, employee.id);
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'employees', rows);
end;
$$;

revoke all on function public.list_pos_employee_pin_readiness_back_office_v1(uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.list_pos_employee_pin_readiness_back_office_v1(uuid)
  to tindio_authenticated;

notify pgrst, 'reload schema';
commit;
