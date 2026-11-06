-- TSO-4: account-only, store-scoped shared PIN lifecycle. Never return PINs.
begin;

create function public.get_pos_shared_pin_status_v1(
  target_organization_id uuid, target_store_id uuid
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  credential private.pos_shared_pin_credentials%rowtype;
begin
  if target_organization_id is null or target_store_id is null
    or private.current_employee_id(target_organization_id) is null
    or not private.has_permission(target_organization_id, 'settings.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if not exists (select 1 from public.stores store
    where store.id = target_store_id and store.organization_id = target_organization_id
      and store.is_active
      and private.has_store_read_scope(target_organization_id, store.id)) then
    return jsonb_build_object('ok', false, 'reason', 'STORE_SCOPE_INVALID');
  end if;
  select * into credential from private.pos_shared_pin_credentials row_credential
  where row_credential.organization_id = target_organization_id
    and row_credential.store_id = target_store_id;
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'storeId', target_store_id,
    'isSet', credential.organization_id is not null and credential.revoked_at is null,
    'credentialVersion', coalesce(credential.credential_version, 0),
    'rotatedAt', credential.rotated_at,
    'revokedAt', credential.revoked_at);
end;
$$;

create function public.rotate_pos_shared_pin_back_office_v1(
  target_organization_id uuid, target_store_id uuid,
  target_pin text, target_expected_version bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid;
  access_policy public.pos_access_policies%rowtype;
  credential private.pos_shared_pin_credentials%rowtype;
  next_version bigint;
  rotated_time timestamptz;
begin
  actor_id := private.current_employee_id(target_organization_id);
  if target_organization_id is null or target_store_id is null or actor_id is null
    or not private.has_permission(target_organization_id, 'settings.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if coalesce(target_pin, '') !~ '^[0-9]{6,12}$'
    or target_expected_version is null or target_expected_version < 0 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  perform 1 from public.organizations organization
  where organization.id = target_organization_id and organization.status = 'active'
  for update;
  if not found or not private.pos_shared_mode_allowed_v1(target_organization_id) then
    return jsonb_build_object('ok', false, 'reason', 'SHARED_MODE_DISABLED');
  end if;
  if not exists (select 1 from public.stores store
    where store.id = target_store_id and store.organization_id = target_organization_id
      and store.is_active
      and private.has_store_read_scope(target_organization_id, store.id)
    for share of store) then
    return jsonb_build_object('ok', false, 'reason', 'STORE_SCOPE_INVALID');
  end if;
  select * into access_policy from public.pos_access_policies policy
  where policy.organization_id = target_organization_id
    and (policy.store_id = target_store_id or policy.store_id is null)
  order by (policy.store_id is not null) desc limit 1 for share;
  if access_policy.id is null or access_policy.access_mode <> 'SHARED_LOCATION_PIN'
    or char_length(target_pin) < access_policy.operator_pin_min_length then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_CEILING');
  end if;
  select * into credential from private.pos_shared_pin_credentials row_credential
  where row_credential.organization_id = target_organization_id
    and row_credential.store_id = target_store_id for update;
  if coalesce(credential.credential_version, 0) <> target_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_VERSION_CONFLICT');
  end if;
  next_version := coalesce(credential.credential_version, 0) + 1;
  rotated_time := clock_timestamp();
  if credential.organization_id is null then
    insert into private.pos_shared_pin_credentials
      (organization_id, store_id, pin_hash, credential_version,
       rotated_at, rotated_by_employee_id)
    values (target_organization_id, target_store_id,
      extensions.crypt(target_pin, extensions.gen_salt('bf', 12)),
      next_version, rotated_time, actor_id);
  elsif credential.revoked_at is not null then
    delete from private.pos_shared_pin_credentials row_credential
    where row_credential.organization_id = target_organization_id
      and row_credential.store_id = target_store_id;
    insert into private.pos_shared_pin_credentials
      (organization_id, store_id, pin_hash, credential_version,
       rotated_at, rotated_by_employee_id)
    values (target_organization_id, target_store_id,
      extensions.crypt(target_pin, extensions.gen_salt('bf', 12)),
      next_version, rotated_time, actor_id);
  else
    update private.pos_shared_pin_credentials row_credential
    set pin_hash = extensions.crypt(target_pin, extensions.gen_salt('bf', 12)),
      credential_version = next_version,
      rotated_at = rotated_time, rotated_by_employee_id = actor_id,
      failed_attempts = 0, failed_window_started_at = null,
      locked_until = null, pos_lockout_count = 0
    where row_credential.organization_id = target_organization_id
      and row_credential.store_id = target_store_id;
  end if;
  update public.pos_operator_sessions session
  set locked_at = coalesce(session.locked_at, now()),
    revoked_at = now(), revoke_reason = 'SHARED_PIN_ROTATED'
  where session.organization_id = target_organization_id
    and session.store_id = target_store_id
    and session.operator_kind = 'SHARED_LOCATION_OPERATOR'
    and session.revoked_at is null;
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'storeId', target_store_id, 'isSet', true,
    'credentialVersion', next_version, 'rotatedAt', rotated_time);
end;
$$;

create function public.revoke_pos_shared_pin_back_office_v1(
  target_organization_id uuid, target_store_id uuid,
  target_expected_version bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid;
  credential private.pos_shared_pin_credentials%rowtype;
begin
  actor_id := private.current_employee_id(target_organization_id);
  if target_organization_id is null or target_store_id is null or actor_id is null
    or not private.has_permission(target_organization_id, 'settings.manage') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_FORBIDDEN');
  end if;
  if target_expected_version is null or target_expected_version < 1 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  if not exists (select 1 from public.stores store
    where store.id = target_store_id and store.organization_id = target_organization_id
      and private.has_store_read_scope(target_organization_id, store.id)) then
    return jsonb_build_object('ok', false, 'reason', 'STORE_SCOPE_INVALID');
  end if;
  select * into credential from private.pos_shared_pin_credentials row_credential
  where row_credential.organization_id = target_organization_id
    and row_credential.store_id = target_store_id for update;
  if credential.organization_id is null then
    return jsonb_build_object('ok', false, 'reason', 'PIN_NOT_SET');
  end if;
  if credential.credential_version <> target_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_VERSION_CONFLICT');
  end if;
  if credential.revoked_at is null then
    update private.pos_shared_pin_credentials row_credential
    set revoked_at = now()
    where row_credential.organization_id = target_organization_id
      and row_credential.store_id = target_store_id;
    update public.pos_operator_sessions session
    set locked_at = coalesce(session.locked_at, now()),
      revoked_at = now(), revoke_reason = 'SHARED_PIN_REVOKED'
    where session.organization_id = target_organization_id
      and session.store_id = target_store_id
      and session.operator_kind = 'SHARED_LOCATION_OPERATOR'
      and session.revoked_at is null;
    insert into private.pos_access_events
      (organization_id, store_id, actor_employee_id, event_code)
    values (target_organization_id, target_store_id, actor_id,
      'BACK_OFFICE_SHARED_PIN_REVOKED');
  end if;
  return jsonb_build_object('ok', true, 'organizationId', target_organization_id,
    'storeId', target_store_id, 'isSet', false,
    'credentialVersion', credential.credential_version,
    'alreadyRevoked', credential.revoked_at is not null);
end;
$$;

revoke all on function public.get_pos_shared_pin_status_v1(uuid, uuid),
  public.rotate_pos_shared_pin_back_office_v1(uuid, uuid, text, bigint),
  public.revoke_pos_shared_pin_back_office_v1(uuid, uuid, bigint)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.get_pos_shared_pin_status_v1(uuid, uuid),
  public.rotate_pos_shared_pin_back_office_v1(uuid, uuid, text, bigint),
  public.revoke_pos_shared_pin_back_office_v1(uuid, uuid, bigint)
  to tindio_authenticated;

notify pgrst, 'reload schema';
commit;
