-- TSO-2: emit bounded access events at the database ownership boundary.
-- Event rows never contain PINs, hashes, tokens, or unrestricted metadata.
begin;

create function private.record_pos_policy_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.id, new.organization_id, new.store_id, new.created_by_employee_id,
        new.created_at) is distinct from
       (old.id, old.organization_id, old.store_id, old.created_by_employee_id,
        old.created_at)
      or new.policy_version <> old.policy_version + 1
      or new.updated_at < old.updated_at then
      raise exception 'Policy identity is immutable and changes require a new version.'
        using errcode = '23514';
    end if;
  end if;
  insert into private.pos_access_events
    (organization_id, store_id, actor_employee_id, event_code, policy_version)
  values (new.organization_id, new.store_id,
    case when tg_op = 'INSERT' then new.created_by_employee_id else new.updated_by_employee_id end,
    case when tg_op = 'INSERT' then 'POLICY_CREATED' else 'POLICY_UPDATED' end,
    new.policy_version);
  return new;
end;
$$;

create function private.record_pos_shared_profile_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.id, new.organization_id, new.created_by_employee_id,
        new.created_at) is distinct from
       (old.id, old.organization_id, old.created_by_employee_id,
        old.created_at)
      or new.version <> old.version + 1
      or new.updated_at < old.updated_at then
      raise exception 'Shared profile identity is immutable and changes require a new version.'
        using errcode = '23514';
    end if;
  end if;
  insert into private.pos_access_events
    (organization_id, actor_employee_id, event_code, policy_version)
  values (new.organization_id,
    case when tg_op = 'INSERT' then new.created_by_employee_id else new.updated_by_employee_id end,
    case when tg_op = 'INSERT' then 'SHARED_PROFILE_CREATED' else 'SHARED_PROFILE_UPDATED' end,
    new.version);
  return new;
end;
$$;

create function private.record_pos_shared_credential_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  event_code text;
begin
  if tg_op = 'INSERT' then
    event_code := 'SHARED_PIN_ROTATED';
  elsif new.organization_id is distinct from old.organization_id
    or new.store_id is distinct from old.store_id then
    raise exception 'Shared credential scope is immutable.' using errcode = '23514';
  elsif old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'Shared credential revocation is irreversible.' using errcode = '23514';
  elsif new.credential_version < old.credential_version then
    raise exception 'Shared credential version cannot decrease.' using errcode = '23514';
  elsif new.revoked_at is not null and old.revoked_at is null
    and new.credential_version <> old.credential_version then
    raise exception 'Revoke and rotate the shared credential in separate operations.'
      using errcode = '23514';
  elsif new.credential_version > old.credential_version then
    if new.credential_version <> old.credential_version + 1
      or new.rotated_at < old.rotated_at
      or new.pin_hash is not distinct from old.pin_hash then
      raise exception 'Invalid shared credential version.' using errcode = '23514';
    end if;
    event_code := 'SHARED_PIN_ROTATED';
  elsif new.pin_hash is distinct from old.pin_hash then
    raise exception 'Shared credential rotation requires a new version.' using errcode = '23514';
  elsif new.rotated_at is distinct from old.rotated_at
    or new.rotated_by_employee_id is distinct from old.rotated_by_employee_id then
    raise exception 'Shared credential rotation metadata requires a new version.'
      using errcode = '23514';
  elsif new.failed_attempts < old.failed_attempts then
    raise exception 'Shared credential attempts cannot be reset without rotation.'
      using errcode = '23514';
  elsif new.revoked_at is not null and old.revoked_at is null then
    event_code := 'SHARED_PIN_REVOKED';
  elsif new.locked_until is distinct from old.locked_until and new.locked_until is not null then
    event_code := 'SHARED_PIN_LOCKED';
  elsif new.failed_attempts > old.failed_attempts then
    event_code := 'SHARED_PIN_FAILURE';
  else
    return new;
  end if;
  insert into private.pos_access_events
    (organization_id, store_id, actor_employee_id, event_code)
  values (new.organization_id, new.store_id,
    case when event_code = 'SHARED_PIN_ROTATED' then new.rotated_by_employee_id else null end,
    event_code);
  return new;
end;
$$;

create function private.record_pos_operator_session_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into private.pos_access_events
      (organization_id, store_id, device_id, operator_session_id,
       actor_employee_id, event_code, policy_version)
    values (new.organization_id, new.store_id, new.device_id, new.id,
      new.employee_id,
      case when new.verification_method = 'OFFLINE_PIN'
        then 'OFFLINE_OPERATOR_UNLOCKED' else 'OPERATOR_UNLOCKED' end,
      new.access_policy_version);
  else
    if new.locked_at is not null and old.locked_at is null then
      insert into private.pos_access_events
        (organization_id, store_id, device_id, operator_session_id,
         actor_employee_id, event_code, policy_version)
      values (new.organization_id, new.store_id, new.device_id, new.id,
        new.employee_id, 'OPERATOR_LOCKED', new.access_policy_version);
    end if;
    if new.revoked_at is not null and old.revoked_at is null then
      insert into private.pos_access_events
        (organization_id, store_id, device_id, operator_session_id,
         actor_employee_id, event_code, policy_version)
      values (new.organization_id, new.store_id, new.device_id, new.id,
        new.employee_id, 'OPERATOR_REVOKED', new.access_policy_version);
    end if;
  end if;
  return new;
end;
$$;

create function private.reject_pos_access_event_rewrite()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'POS access events are append-only.' using errcode = '23514';
end;
$$;

revoke all on function private.record_pos_policy_change()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
revoke all on function private.record_pos_shared_profile_change()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
revoke all on function private.record_pos_shared_credential_change()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
revoke all on function private.record_pos_operator_session_change()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
revoke all on function private.reject_pos_access_event_rewrite()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;

create trigger record_pos_policy_change
  before insert or update on public.pos_access_policies
  for each row execute function private.record_pos_policy_change();
create trigger record_pos_shared_profile_change
  before insert or update on public.pos_shared_permission_profiles
  for each row execute function private.record_pos_shared_profile_change();
create trigger record_pos_shared_credential_change
  before insert or update on private.pos_shared_pin_credentials
  for each row execute function private.record_pos_shared_credential_change();
create trigger record_pos_operator_session_change
  after insert or update on public.pos_operator_sessions
  for each row execute function private.record_pos_operator_session_change();
create trigger reject_pos_access_event_rewrite
  before update or delete on private.pos_access_events
  for each row execute function private.reject_pos_access_event_rewrite();

notify pgrst, 'reload schema';
commit;
