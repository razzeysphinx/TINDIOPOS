-- TSO-4: shared policy selection with organization and store ceilings.
begin;

create function public.save_pos_shared_access_policy_v1(
  target_organization_id uuid, target_store_id uuid,
  target_pin_min_length integer, target_auto_lock_seconds integer,
  target_lock_on_background boolean, target_lock_after_checkout boolean,
  target_allow_shared_drawer_sales boolean,
  target_expected_version bigint default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid;
  shared_profile public.pos_shared_permission_profiles%rowtype;
  organization_policy public.pos_access_policies%rowtype;
  current_policy public.pos_access_policies%rowtype;
  saved_policy public.pos_access_policies%rowtype;
begin
  actor_id := private.current_employee_id(target_organization_id);
  if target_organization_id is null or actor_id is null
    or not private.has_permission(target_organization_id, 'settings.manage')
    or (target_store_id is null
      and not private.has_permission(target_organization_id, 'stores.manage')) then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_pin_min_length is null or target_pin_min_length not between 6 and 12
    or target_auto_lock_seconds is null or target_auto_lock_seconds not between 60 and 900
    or target_lock_on_background is null or target_lock_after_checkout is null
    or target_allow_shared_drawer_sales is null
    or (target_expected_version is not null and target_expected_version < 1) then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  perform 1 from public.organizations organization
  where organization.id = target_organization_id and organization.status = 'active'
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if not private.pos_shared_mode_allowed_v1(target_organization_id) then
    return jsonb_build_object('ok', false, 'reason', 'SHARED_MODE_DISABLED');
  end if;
  if target_store_id is not null and not exists (
    select 1 from public.stores store
    where store.id = target_store_id and store.organization_id = target_organization_id
      and store.is_active
      and private.has_store_read_scope(target_organization_id, store.id)
    for share of store
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STORE_SCOPE_INVALID');
  end if;
  select * into shared_profile from public.pos_shared_permission_profiles profile
  where profile.organization_id = target_organization_id for share;
  if shared_profile.id is null
    or not 'pos.access' = any(shared_profile.permission_codes)
    or not shared_profile.permission_codes <@ array[
      'pos.access', 'pos.edit_quantity', 'pos.remove_item', 'sales.create',
      'payments.accept', 'receipts.view', 'receipts.reprint']::text[] then
    return jsonb_build_object('ok', false, 'reason', 'SHARED_PROFILE_REQUIRED');
  end if;
  select * into organization_policy from public.pos_access_policies policy
  where policy.organization_id = target_organization_id and policy.store_id is null
  for update;
  if target_store_id is not null then
    if organization_policy.id is null
      or organization_policy.access_mode <> 'SHARED_LOCATION_PIN'
      or target_pin_min_length < organization_policy.operator_pin_min_length
      or target_auto_lock_seconds > organization_policy.auto_lock_seconds
      or (organization_policy.lock_on_background and not target_lock_on_background)
      or (organization_policy.lock_after_checkout and not target_lock_after_checkout)
      or (target_allow_shared_drawer_sales
        and not organization_policy.allow_shared_drawer_sales) then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_CEILING');
    end if;
    select * into current_policy from public.pos_access_policies policy
    where policy.organization_id = target_organization_id
      and policy.store_id = target_store_id for update;
  else
    current_policy := organization_policy;
    if exists (select 1 from public.pos_access_policies override_policy
      where override_policy.organization_id = target_organization_id
        and override_policy.store_id is not null
        and (override_policy.operator_pin_min_length < target_pin_min_length
          or override_policy.auto_lock_seconds > target_auto_lock_seconds
          or (target_lock_on_background and not override_policy.lock_on_background)
          or (target_lock_after_checkout and not override_policy.lock_after_checkout)
          or (not target_allow_shared_drawer_sales
            and override_policy.access_mode = 'SHARED_LOCATION_PIN'
            and override_policy.allow_shared_drawer_sales))) then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_CEILING');
    end if;
  end if;
  if current_policy.id is null then
    if target_expected_version is not null then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_VERSION_CONFLICT');
    end if;
    insert into public.pos_access_policies
      (organization_id, store_id, access_mode, operator_pin_min_length,
       auto_lock_seconds, lock_on_background, lock_after_checkout,
       allow_shared_drawer_sales, shared_permission_profile_id,
       offline_unlock_enabled, offline_unlock_ttl_seconds,
       created_by_employee_id, updated_by_employee_id)
    values (target_organization_id, target_store_id, 'SHARED_LOCATION_PIN',
      target_pin_min_length, target_auto_lock_seconds,
      target_lock_on_background, target_lock_after_checkout,
      target_allow_shared_drawer_sales, shared_profile.id, false, 0,
      actor_id, actor_id)
    returning * into saved_policy;
  else
    if current_policy.policy_version is distinct from target_expected_version then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_VERSION_CONFLICT');
    end if;
    update public.pos_access_policies policy
    set access_mode = 'SHARED_LOCATION_PIN',
      operator_pin_min_length = target_pin_min_length,
      auto_lock_seconds = target_auto_lock_seconds,
      lock_on_background = target_lock_on_background,
      lock_after_checkout = target_lock_after_checkout,
      allow_shared_drawer_sales = target_allow_shared_drawer_sales,
      shared_permission_profile_id = shared_profile.id,
      offline_unlock_enabled = false, offline_unlock_ttl_seconds = 0,
      policy_version = policy.policy_version + 1,
      updated_by_employee_id = actor_id, updated_at = now()
    where policy.id = current_policy.id and policy.organization_id = target_organization_id
    returning * into saved_policy;
  end if;
  return jsonb_build_object('ok', true,
    'policy', private.pos_access_policy_summary_v1(saved_policy));
end;
$$;

create or replace function public.save_pos_individual_access_policy_v1(
  target_organization_id uuid, target_store_id uuid,
  target_pin_min_length integer, target_auto_lock_seconds integer,
  target_lock_on_background boolean, target_lock_after_checkout boolean,
  target_expected_version bigint default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid;
  organization_policy public.pos_access_policies%rowtype;
  current_policy public.pos_access_policies%rowtype;
  saved_policy public.pos_access_policies%rowtype;
begin
  actor_id := private.current_employee_id(target_organization_id);
  if target_organization_id is null or actor_id is null
    or not private.has_permission(target_organization_id, 'settings.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_store_id is null
    and not private.has_permission(target_organization_id, 'stores.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_pin_min_length is null or target_pin_min_length not between 6 and 12
    or target_auto_lock_seconds is null or target_auto_lock_seconds not between 60 and 900
    or target_lock_on_background is null or target_lock_after_checkout is null
    or (target_expected_version is not null and target_expected_version < 1) then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  if target_store_id is not null and not exists (
    select 1 from public.stores store
    where store.id = target_store_id
      and store.organization_id = target_organization_id
      and store.is_active
      and private.has_store_read_scope(target_organization_id, store.id)
    for share of store
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STORE_SCOPE_INVALID');
  end if;

  -- Lock the organization default before any store override, then the exact
  -- row being changed. This serializes ceiling checks with policy updates.
  select policy.* into organization_policy from public.pos_access_policies policy
  where policy.organization_id = target_organization_id and policy.store_id is null
  for update;
  if target_store_id is not null then
    if organization_policy.id is null then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_CEILING');
    end if;
    if target_pin_min_length < organization_policy.operator_pin_min_length
      or target_auto_lock_seconds > organization_policy.auto_lock_seconds
      or (organization_policy.lock_on_background and not target_lock_on_background)
      or (organization_policy.lock_after_checkout and not target_lock_after_checkout) then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_CEILING');
    end if;
    select policy.* into current_policy from public.pos_access_policies policy
    where policy.organization_id = target_organization_id
      and policy.store_id = target_store_id for update;
  else
    current_policy := organization_policy;
    -- A stricter organization default must not leave a weaker override live.
    if exists (select 1 from public.pos_access_policies override_policy
      where override_policy.organization_id = target_organization_id
        and override_policy.store_id is not null
        and (override_policy.access_mode <> 'INDIVIDUAL_OPERATOR_PIN'
          or override_policy.operator_pin_min_length < target_pin_min_length
          or override_policy.auto_lock_seconds > target_auto_lock_seconds
          or (target_lock_on_background and not override_policy.lock_on_background)
          or (target_lock_after_checkout and not override_policy.lock_after_checkout))) then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_CEILING');
    end if;
  end if;

  if current_policy.id is null then
    if target_expected_version is not null then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_VERSION_CONFLICT');
    end if;
    insert into public.pos_access_policies (
      organization_id, store_id, access_mode, operator_pin_min_length,
      auto_lock_seconds, lock_on_background, lock_after_checkout,
      offline_unlock_enabled, offline_unlock_ttl_seconds,
      created_by_employee_id, updated_by_employee_id
    ) values (
      target_organization_id, target_store_id, 'INDIVIDUAL_OPERATOR_PIN',
      target_pin_min_length, target_auto_lock_seconds,
      target_lock_on_background, target_lock_after_checkout,
      false, 0, actor_id, actor_id
    ) returning * into saved_policy;
  else
    if current_policy.policy_version is distinct from target_expected_version then
      return jsonb_build_object('ok', false, 'reason', 'POLICY_VERSION_CONFLICT');
    end if;
    update public.pos_access_policies policy set
      access_mode = 'INDIVIDUAL_OPERATOR_PIN',
      shared_permission_profile_id = null,
      operator_pin_min_length = target_pin_min_length,
      auto_lock_seconds = target_auto_lock_seconds,
      lock_on_background = target_lock_on_background,
      lock_after_checkout = target_lock_after_checkout,
      offline_unlock_enabled = false,
      offline_unlock_ttl_seconds = 0,
      allow_shared_drawer_sales = false,
      policy_version = policy.policy_version + 1,
      updated_by_employee_id = actor_id,
      updated_at = now()
    where policy.id = current_policy.id
      and policy.organization_id = target_organization_id
    returning * into saved_policy;
  end if;
  return jsonb_build_object('ok', true,
    'policy', private.pos_access_policy_summary_v1(saved_policy));
end;
$$;

revoke all on function public.save_pos_shared_access_policy_v1(
  uuid, uuid, integer, integer, boolean, boolean, boolean, bigint)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.save_pos_shared_access_policy_v1(
  uuid, uuid, integer, integer, boolean, boolean, boolean, bigint)
  to tindio_authenticated;

notify pgrst, 'reload schema';
commit;
