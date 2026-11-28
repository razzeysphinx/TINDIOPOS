-- TSO-9: resolve the authenticated employee's effective workspace access in
-- one provider-neutral database boundary. This avoids treating an RLS-filtered
-- intermediate role query as a legitimate empty permission set.
begin;

create function public.get_current_workspace_authorization_v1(
  target_organization_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  current_profile_id uuid := private.current_profile_id();
  current_employee_id uuid;
  role_names text[] := '{}'::text[];
  permission_codes text[] := '{}'::text[];
  store_ids uuid[] := '{}'::uuid[];
  feature_rows jsonb := '[]'::jsonb;
begin
  if current_profile_id is null then
    return jsonb_build_object('ok', false, 'reason', 'IDENTITY_UNMAPPED');
  end if;

  select employee.id
  into current_employee_id
  from public.employees employee
  join public.organizations organization
    on organization.id = employee.organization_id
   and organization.status = 'active'
  where employee.organization_id = target_organization_id
    and employee.profile_id = current_profile_id
    and employee.status = 'active'
  order by employee.created_at, employee.id
  limit 1;

  if current_employee_id is null then
    return jsonb_build_object('ok', false, 'reason', 'ACTIVE_MEMBERSHIP_REQUIRED');
  end if;

  select coalesce(
    array_agg(distinct role.name order by role.name),
    '{}'::text[]
  )
  into role_names
  from public.employee_roles employee_role
  join public.roles role
    on role.id = employee_role.role_id
   and role.organization_id = employee_role.organization_id
  where employee_role.organization_id = target_organization_id
    and employee_role.employee_id = current_employee_id;

  select coalesce(
    array_agg(distinct permission.permission_code
      order by permission.permission_code),
    '{}'::text[]
  )
  into permission_codes
  from public.employee_roles employee_role
  join public.role_permissions permission
    on permission.role_id = employee_role.role_id
   and permission.organization_id = employee_role.organization_id
  where employee_role.organization_id = target_organization_id
    and employee_role.employee_id = current_employee_id;

  if 'stores.manage' = any(permission_codes) then
    select coalesce(array_agg(store.id order by store.id), '{}'::uuid[])
    into store_ids
    from public.stores store
    where store.organization_id = target_organization_id;
  else
    select coalesce(
      array_agg(distinct employee_store.store_id order by employee_store.store_id),
      '{}'::uuid[]
    )
    into store_ids
    from public.employee_stores employee_store
    where employee_store.organization_id = target_organization_id
      and employee_store.employee_id = current_employee_id;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'featureKey', feature.feature_key,
        'isEnabled', feature.is_enabled
      )
      order by feature.feature_key
    ),
    '[]'::jsonb
  )
  into feature_rows
  from public.organization_features feature
  where feature.organization_id = target_organization_id;

  return jsonb_build_object(
    'ok', true,
    'employeeId', current_employee_id,
    'roleNames', to_jsonb(role_names),
    'permissions', to_jsonb(permission_codes),
    'storeIds', to_jsonb(store_ids),
    'features', feature_rows
  );
end;
$$;

revoke all on function public.get_current_workspace_authorization_v1(uuid)
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.get_current_workspace_authorization_v1(uuid)
  to tindio_authenticated;

comment on function public.get_current_workspace_authorization_v1(uuid)
is 'Returns the current active employee workspace authorization context without exposing intermediate RLS-filtered role tables.';

notify pgrst, 'reload schema';
commit;
