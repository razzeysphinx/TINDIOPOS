-- TSO-3: database-owned online PIN verification and operator session issuance.
-- Device secret and PIN enter only this credential-gated RPC. Failure responses
-- are ordinary JSON so counters and bounded audit events commit.
begin;

alter table private.employee_pin_credentials
  add column pos_lockout_count integer not null default 0
    check (pos_lockout_count between 0 and 100);
alter table private.pos_shared_pin_credentials
  add column pos_lockout_count integer not null default 0
    check (pos_lockout_count between 0 and 100);

create table private.pos_station_pin_rate_limits (
  organization_id uuid not null references public.organizations (id) on delete restrict,
  scope_type text not null check (scope_type in ('DEVICE', 'STORE', 'ORGANIZATION')),
  scope_id uuid not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  window_started_at timestamptz not null default now(),
  locked_until timestamptz,
  lockout_count integer not null default 0 check (lockout_count between 0 and 100),
  primary key (organization_id, scope_type, scope_id)
);
alter table private.pos_station_pin_rate_limits enable row level security;
revoke all on table private.pos_station_pin_rate_limits
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;

create function private.pos_station_pin_rate_locked(
  target_organization_id uuid, target_store_id uuid, target_device_id uuid
) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.pos_station_pin_rate_limits limit_row
    where limit_row.organization_id = target_organization_id
      and limit_row.locked_until > now()
      and ((limit_row.scope_type = 'ORGANIZATION' and limit_row.scope_id = target_organization_id)
        or (limit_row.scope_type = 'STORE' and limit_row.scope_id = target_store_id)
        or (limit_row.scope_type = 'DEVICE' and limit_row.scope_id = target_device_id))
  );
$$;

create function private.record_pos_station_pin_failure(
  target_organization_id uuid, target_store_id uuid, target_device_id uuid
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  scope_name text;
  target_scope_id uuid;
  threshold integer;
  locked boolean := false;
  one_locked boolean;
begin
  foreach scope_name in array array['DEVICE', 'STORE', 'ORGANIZATION'] loop
    target_scope_id := case scope_name when 'DEVICE' then target_device_id
      when 'STORE' then target_store_id else target_organization_id end;
    threshold := case scope_name when 'DEVICE' then 10 when 'STORE' then 30 else 100 end;
    insert into private.pos_station_pin_rate_limits
      (organization_id, scope_type, scope_id, failed_attempts, window_started_at)
    values (target_organization_id, scope_name, target_scope_id, 1, now())
    on conflict (organization_id, scope_type, scope_id) do update
    set failed_attempts = case
          when private.pos_station_pin_rate_limits.window_started_at < now() - interval '15 minutes'
            then 1 else private.pos_station_pin_rate_limits.failed_attempts + 1 end,
        window_started_at = case
          when private.pos_station_pin_rate_limits.window_started_at < now() - interval '15 minutes'
            then now() else private.pos_station_pin_rate_limits.window_started_at end,
        locked_until = case
          when (case
            when private.pos_station_pin_rate_limits.window_started_at < now() - interval '15 minutes'
              then 1 else private.pos_station_pin_rate_limits.failed_attempts + 1 end) >= threshold
            then now() + interval '5 minutes'
              * power(2, least(private.pos_station_pin_rate_limits.lockout_count, 3))
          else private.pos_station_pin_rate_limits.locked_until end,
        lockout_count = case
          when (case
            when private.pos_station_pin_rate_limits.window_started_at < now() - interval '15 minutes'
              then 1 else private.pos_station_pin_rate_limits.failed_attempts + 1 end) >= threshold
            then least(private.pos_station_pin_rate_limits.lockout_count + 1, 100)
          else private.pos_station_pin_rate_limits.lockout_count end
    returning locked_until > now() into one_locked;
    locked := locked or coalesce(one_locked, false);
  end loop;
  return locked;
end;
$$;

-- A successful verified shared PIN may reset attempts without rotating the
-- credential. Only the server-owned verifier sets this transaction-local flag;
-- station role has no direct UPDATE permission on the credential table.
create or replace function private.record_pos_shared_credential_change()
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
    if current_setting('tindio.pos_pin_verified', true) is distinct from 'true'
      or new.failed_attempts <> 0 or new.failed_window_started_at is not null
      or new.locked_until is not null then
      raise exception 'Shared credential attempts cannot be reset without verification.'
        using errcode = '23514';
    end if;
    return new;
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

create function private.pos_employee_permission_version(
  target_organization_id uuid, target_employee_id uuid
) returns bigint language plpgsql stable security definer set search_path = '' as $$
declare
  permission_set text;
  credential_timestamp text;
begin
  select coalesce(string_agg(distinct permission.permission_code, ','
    order by permission.permission_code), '') into permission_set
  from public.employee_roles employee_role
  join public.role_permissions permission
    on permission.organization_id = employee_role.organization_id
      and permission.role_id = employee_role.role_id
  where employee_role.organization_id = target_organization_id
    and employee_role.employee_id = target_employee_id;
  select coalesce(credential.updated_at::text, '') into credential_timestamp
  from private.employee_pin_credentials credential
  where credential.employee_id = target_employee_id;
  return ('x' || substr(md5(permission_set || ':' || coalesce(credential_timestamp, '')), 1, 13))::bit(52)::bigint + 1;
end;
$$;

create function private.pos_shared_permission_version(
  target_organization_id uuid, target_store_id uuid, target_profile_id uuid
) returns bigint language sql stable security definer set search_path = '' as $$
  select ('x' || substr(md5(profile.version::text || ':'
    || credential.credential_version::text || ':'
    || array_to_string(profile.permission_codes, ',')), 1, 13))::bit(52)::bigint + 1
  from public.pos_shared_permission_profiles profile
  join private.pos_shared_pin_credentials credential
    on credential.organization_id = profile.organization_id
      and credential.store_id = target_store_id
  where profile.organization_id = target_organization_id
    and profile.id = target_profile_id and credential.revoked_at is null;
$$;

create function public.unlock_pos_station_employee_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_employee_id uuid, target_pin text
) returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  station jsonb;
  access_policy public.pos_access_policies%rowtype;
  credential private.employee_pin_credentials%rowtype;
  actor public.employees%rowtype;
  display_name text;
  next_failed_attempts integer;
  locked boolean;
  rate_locked boolean;
  permission_version bigint;
  issued_session_id uuid;
  expiry timestamptz;
  session_expiry timestamptz;
  store_id uuid;
  register_id uuid;
begin
  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;
  if station #>> '{policy,mode}' <> 'INDIVIDUAL_OPERATOR_PIN' then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_MODE_MISMATCH');
  end if;
  store_id := (station ->> 'storeId')::uuid;
  register_id := (station ->> 'registerId')::uuid;
  select policy.* into access_policy from public.pos_access_policies policy
  where policy.id = (station #>> '{policy,id}')::uuid
    and policy.organization_id = target_organization_id
    and policy.policy_version = (station #>> '{policy,version}')::bigint
  for share;
  if access_policy.id is null then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_CHANGED');
  end if;
  update public.pos_operator_sessions session
  set locked_at = now()
  where session.organization_id = target_organization_id
    and session.device_id = target_device_id
    and session.locked_at is null and session.revoked_at is null
    and session.expires_at > now()
    and (session.last_seen_at <= now()
      - make_interval(secs => access_policy.auto_lock_seconds)
      or session.access_policy_id <> access_policy.id
      or session.access_policy_version <> access_policy.policy_version);
  if exists (
    select 1 from public.pos_operator_sessions session
    where session.organization_id = target_organization_id
      and session.device_id = target_device_id
      and session.locked_at is null and session.revoked_at is null
      and session.expires_at > now()
  ) then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_LOCKED');
  end if;

  select employee.* into actor from public.employees employee
  where employee.id = target_employee_id
    and employee.organization_id = target_organization_id
    and employee.status = 'active'
  for share;
  if actor.id is null or not exists (
    select 1 from public.employee_stores assignment
    where assignment.organization_id = target_organization_id
      and assignment.store_id = store_id
      and assignment.employee_id = target_employee_id
  ) or not private.employee_has_permission(
    target_organization_id, target_employee_id, 'pos.access') then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;

  select * into credential from private.employee_pin_credentials pin_credential
  where pin_credential.employee_id = target_employee_id for update;
  if credential.employee_id is null then
    return jsonb_build_object('ok', false, 'reason', 'PIN_NOT_SET');
  end if;
  if private.pos_station_pin_rate_locked(target_organization_id, store_id, target_device_id)
    or (credential.locked_until is not null and credential.locked_until > now()) then
    return jsonb_build_object('ok', false, 'reason', 'PIN_LOCKED');
  end if;
  if coalesce(target_pin, '') !~ '^[0-9]{6,12}$'
    or credential.pin_hash <> extensions.crypt(target_pin, credential.pin_hash) then
    next_failed_attempts := case
      when credential.failed_window_started_at is null
        or credential.failed_window_started_at < now() - interval '15 minutes' then 1
      else credential.failed_attempts + 1 end;
    locked := next_failed_attempts >= 5;
    update private.employee_pin_credentials
    set failed_attempts = least(next_failed_attempts, 5),
        failed_window_started_at = case
          when next_failed_attempts = 1 then now() else credential.failed_window_started_at end,
        locked_until = case when locked then now() + interval '5 minutes'
          * power(2, least(credential.pos_lockout_count, 3)) else null end,
        pos_lockout_count = case when locked then least(credential.pos_lockout_count + 1, 100)
          else credential.pos_lockout_count end,
        updated_at = now()
    where employee_id = target_employee_id;
    rate_locked := private.record_pos_station_pin_failure(
      target_organization_id, store_id, target_device_id);
    locked := locked or rate_locked;
    insert into private.pos_access_events
      (organization_id, store_id, device_id, event_code, reason_code,
       policy_version)
    values (target_organization_id, store_id, target_device_id,
      case when locked then 'EMPLOYEE_PIN_LOCKED' else 'EMPLOYEE_PIN_FAILED' end,
      case when locked then 'PIN_LOCKED' else 'PIN_INVALID' end,
      access_policy.policy_version);
    return jsonb_build_object('ok', false,
      'reason', case when locked then 'PIN_LOCKED' else 'PIN_INVALID' end);
  end if;

  update private.employee_pin_credentials
  set failed_attempts = 0, failed_window_started_at = null,
      locked_until = null, updated_at = now()
  where employee_id = target_employee_id;
  permission_version := private.pos_employee_permission_version(
    target_organization_id, target_employee_id);
  expiry := date_trunc('second', clock_timestamp() + interval '5 minutes');
  session_expiry := date_trunc('second', clock_timestamp() + interval '8 hours');
  insert into public.pos_operator_sessions
    (organization_id, device_id, store_id, register_id,
     operator_kind, employee_id, access_policy_id, access_policy_version,
     permission_version, verification_method, expires_at)
  values (target_organization_id, target_device_id, store_id, register_id,
    'INDIVIDUAL_OPERATOR', target_employee_id, access_policy.id,
    access_policy.policy_version, permission_version, 'ONLINE_PIN', session_expiry)
  returning id into issued_session_id;
  select coalesce(nullif(profile.full_name, ''), profile.email, actor.employee_number)
    into display_name from public.profiles profile where profile.id = actor.profile_id;
  return jsonb_build_object('ok', true, 'sessionId', issued_session_id,
    'organizationId', target_organization_id, 'deviceId', target_device_id,
    'storeId', store_id, 'registerId', register_id,
    'kind', 'INDIVIDUAL_OPERATOR', 'employeeId', target_employee_id,
    'displayName', display_name, 'policyId', access_policy.id,
    'policyVersion', access_policy.policy_version,
    'permissionVersion', permission_version, 'expiresAt', expiry,
    'sessionExpiresAt', session_expiry);
end;
$$;

create function public.unlock_pos_station_shared_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_pin text
) returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  station jsonb;
  access_policy public.pos_access_policies%rowtype;
  shared_profile public.pos_shared_permission_profiles%rowtype;
  credential private.pos_shared_pin_credentials%rowtype;
  next_failed_attempts integer;
  locked boolean;
  rate_locked boolean;
  permission_version bigint;
  issued_session_id uuid;
  expiry timestamptz;
  session_expiry timestamptz;
  store_id uuid;
  register_id uuid;
begin
  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;
  if station #>> '{policy,mode}' <> 'SHARED_LOCATION_PIN' then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_MODE_MISMATCH');
  end if;
  store_id := (station ->> 'storeId')::uuid;
  register_id := (station ->> 'registerId')::uuid;
  select policy.* into access_policy from public.pos_access_policies policy
  where policy.id = (station #>> '{policy,id}')::uuid
    and policy.organization_id = target_organization_id
    and policy.policy_version = (station #>> '{policy,version}')::bigint
  for share;
  if access_policy.id is null then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_CHANGED');
  end if;
  update public.pos_operator_sessions session
  set locked_at = now()
  where session.organization_id = target_organization_id
    and session.device_id = target_device_id
    and session.locked_at is null and session.revoked_at is null
    and session.expires_at > now()
    and (session.last_seen_at <= now()
      - make_interval(secs => access_policy.auto_lock_seconds)
      or session.access_policy_id <> access_policy.id
      or session.access_policy_version <> access_policy.policy_version);
  if exists (
    select 1 from public.pos_operator_sessions session
    where session.organization_id = target_organization_id
      and session.device_id = target_device_id
      and session.locked_at is null and session.revoked_at is null
      and session.expires_at > now()
  ) then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_LOCKED');
  end if;
  select profile.* into shared_profile from public.pos_shared_permission_profiles profile
  where profile.id = access_policy.shared_permission_profile_id
    and profile.organization_id = target_organization_id for share;
  if shared_profile.id is null
    or not 'pos.access' = any(shared_profile.permission_codes)
    or not shared_profile.permission_codes <@ array[
      'pos.access', 'pos.edit_quantity', 'pos.remove_item', 'sales.create',
      'payments.accept', 'tickets.manage', 'receipts.view', 'receipts.reprint']::text[] then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  select * into credential from private.pos_shared_pin_credentials pin_credential
  where pin_credential.organization_id = target_organization_id
    and pin_credential.store_id = store_id for update;
  if credential.organization_id is null or credential.revoked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'PIN_NOT_SET');
  end if;
  if private.pos_station_pin_rate_locked(target_organization_id, store_id, target_device_id)
    or (credential.locked_until is not null and credential.locked_until > now()) then
    return jsonb_build_object('ok', false, 'reason', 'PIN_LOCKED');
  end if;
  if coalesce(target_pin, '') !~ '^[0-9]{4,12}$'
    or char_length(target_pin) < access_policy.operator_pin_min_length
    or credential.pin_hash <> extensions.crypt(target_pin, credential.pin_hash) then
    next_failed_attempts := case
      when credential.failed_window_started_at is null
        or credential.failed_window_started_at < now() - interval '15 minutes' then 1
      else credential.failed_attempts + 1 end;
    locked := next_failed_attempts >= 5;
    update private.pos_shared_pin_credentials
    set failed_attempts = least(next_failed_attempts, 5),
        failed_window_started_at = case
          when next_failed_attempts = 1 then now() else credential.failed_window_started_at end,
        locked_until = case when locked then now() + interval '5 minutes'
          * power(2, least(credential.pos_lockout_count, 3)) else null end,
        pos_lockout_count = case when locked then least(credential.pos_lockout_count + 1, 100)
          else credential.pos_lockout_count end
    where organization_id = target_organization_id and store_id = store_id;
    rate_locked := private.record_pos_station_pin_failure(
      target_organization_id, store_id, target_device_id);
    locked := locked or rate_locked;
    return jsonb_build_object('ok', false,
      'reason', case when locked then 'PIN_LOCKED' else 'PIN_INVALID' end);
  end if;

  perform set_config('tindio.pos_pin_verified', 'true', true);
  update private.pos_shared_pin_credentials
  set failed_attempts = 0, failed_window_started_at = null, locked_until = null
  where organization_id = target_organization_id and store_id = store_id;
  perform set_config('tindio.pos_pin_verified', 'false', true);
  permission_version := private.pos_shared_permission_version(
    target_organization_id, store_id, shared_profile.id);
  expiry := date_trunc('second', clock_timestamp() + interval '5 minutes');
  session_expiry := date_trunc('second', clock_timestamp() + interval '8 hours');
  insert into public.pos_operator_sessions
    (organization_id, device_id, store_id, register_id,
     operator_kind, employee_id, access_policy_id, access_policy_version,
     permission_version, verification_method, expires_at)
  values (target_organization_id, target_device_id, store_id, register_id,
    'SHARED_LOCATION_OPERATOR', null, access_policy.id,
    access_policy.policy_version, permission_version, 'ONLINE_PIN', session_expiry)
  returning id into issued_session_id;
  return jsonb_build_object('ok', true, 'sessionId', issued_session_id,
    'organizationId', target_organization_id, 'deviceId', target_device_id,
    'storeId', store_id, 'registerId', register_id,
    'kind', 'SHARED_LOCATION_OPERATOR', 'employeeId', null,
    'displayName', 'Shared location', 'policyId', access_policy.id,
    'policyVersion', access_policy.policy_version,
    'permissionVersion', permission_version, 'expiresAt', expiry,
    'sessionExpiresAt', session_expiry);
end;
$$;

revoke all on function public.unlock_pos_station_employee_v1(uuid, uuid, text, text, uuid, text)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
revoke all on function public.unlock_pos_station_shared_v1(uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
grant execute on function public.unlock_pos_station_employee_v1(uuid, uuid, text, text, uuid, text)
  to tindio_station_api;
grant execute on function public.unlock_pos_station_shared_v1(uuid, uuid, text, text, text)
  to tindio_station_api;

revoke all on function private.pos_station_pin_rate_locked(uuid, uuid, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
revoke all on function private.record_pos_station_pin_failure(uuid, uuid, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
revoke all on function private.pos_employee_permission_version(uuid, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
revoke all on function private.pos_shared_permission_version(uuid, uuid, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;

notify pgrst, 'reload schema';
commit;
