-- TSO-4: a single explicit low-risk shared POS permission profile per org.
begin;

create unique index pos_shared_permission_profiles_one_per_org_idx
  on public.pos_shared_permission_profiles (organization_id);

create function public.get_pos_shared_profile_configuration_v1(
  target_organization_id uuid
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  profile public.pos_shared_permission_profiles%rowtype;
begin
  if target_organization_id is null
    or private.current_employee_id(target_organization_id) is null
    or not private.has_permission(target_organization_id, 'settings.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  select * into profile from public.pos_shared_permission_profiles row_profile
  where row_profile.organization_id = target_organization_id;
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'profile', case when profile.id is null then null else jsonb_build_object(
      'id', profile.id, 'permissionCodes', profile.permission_codes,
      'version', profile.version) end);
end;
$$;

create function public.save_pos_shared_profile_v1(
  target_organization_id uuid, target_permission_codes text[],
  target_expected_version bigint default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid;
  profile public.pos_shared_permission_profiles%rowtype;
begin
  actor_id := private.current_employee_id(target_organization_id);
  if target_organization_id is null or actor_id is null
    or not private.has_permission(target_organization_id, 'organization.manage')
    or not private.has_permission(target_organization_id, 'stores.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_permission_codes is null
    or cardinality(target_permission_codes) not between 1 and 7
    or array_position(target_permission_codes, null) is not null
    or not 'pos.access' = any(target_permission_codes)
    or not target_permission_codes <@ array[
      'pos.access', 'pos.edit_quantity', 'pos.remove_item',
      'sales.create', 'payments.accept', 'receipts.view',
      'receipts.reprint']::text[]
    or (select count(distinct code) from unnest(target_permission_codes) code)
      <> cardinality(target_permission_codes)
    or (target_expected_version is not null and target_expected_version < 1) then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  perform 1 from public.organizations organization
  where organization.id = target_organization_id and organization.status = 'active'
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  select * into profile from public.pos_shared_permission_profiles row_profile
  where row_profile.organization_id = target_organization_id for update;
  if profile.id is null then
    if target_expected_version is not null then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_VERSION_CONFLICT');
    end if;
    insert into public.pos_shared_permission_profiles
      (organization_id, name, permission_codes,
       created_by_employee_id, updated_by_employee_id)
    values (target_organization_id, 'Shared location operator',
      target_permission_codes, actor_id, actor_id)
    returning * into profile;
  else
    if profile.version is distinct from target_expected_version then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_VERSION_CONFLICT');
    end if;
    update public.pos_shared_permission_profiles row_profile
    set permission_codes = target_permission_codes,
      version = row_profile.version + 1,
      updated_by_employee_id = actor_id, updated_at = now()
    where row_profile.id = profile.id and row_profile.organization_id = target_organization_id
    returning * into profile;
  end if;
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'profile', jsonb_build_object('id', profile.id,
      'permissionCodes', profile.permission_codes, 'version', profile.version));
end;
$$;

revoke all on function public.get_pos_shared_profile_configuration_v1(uuid),
  public.save_pos_shared_profile_v1(uuid, text[], bigint)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.get_pos_shared_profile_configuration_v1(uuid),
  public.save_pos_shared_profile_v1(uuid, text[], bigint)
  to tindio_authenticated;

notify pgrst, 'reload schema';
commit;
