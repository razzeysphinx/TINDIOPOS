-- Automatic PIN entry uses actual credential length, never guessed prefixes.
-- Existing hashes stay valid; unknown lengths use one full-PIN Continue.
-- Four-digit routine policy is explicit. Owner quick access and sensitive
-- approval minimums retain their 6+ rules. No current policy or PIN is changed.
begin;
alter table private.employee_pin_credentials add column pin_length smallint check(pin_length between 4 and 12),add column pin_length_hash text,add column pos_pin_hash text;
alter table private.pos_shared_pin_credentials add column pin_length smallint check(pin_length between 4 and 12),add column pin_length_hash text;
CREATE OR REPLACE FUNCTION public.get_pos_station_bootstrap_v1(target_organization_id uuid, target_device_id uuid, target_secret text, target_app_version text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  station record;
  access_policy public.pos_access_policies%rowtype;
  current_session public.pos_operator_sessions%rowtype;
  current_name text;
begin
  if target_organization_id is null or target_device_id is null
    or coalesce(target_secret, '') !~ '^[0-9A-Fa-f]{64}$'
    or nullif(btrim(coalesce(target_app_version, '')), '') is null
    or char_length(target_app_version) > 80 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  if not exists (
    select 1 from public.organizations organization
    where organization.id = target_organization_id and organization.status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end if;

  begin
    select verified.device_id, verified.store_id, verified.register_id,
      verified.device_name, verified.app_version
    into station
    from private.verify_pos_device_credential(
      target_organization_id, target_device_id, target_secret, target_app_version
    ) verified;
  exception when insufficient_privilege then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end;

  if station.device_id is null or not exists (
    select 1 from public.registers register_row
    where register_row.id = station.register_id
      and register_row.organization_id = target_organization_id
      and register_row.store_id = station.store_id
      and register_row.is_active
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end if;

  select policy.* into access_policy
  from public.pos_access_policies policy
  where policy.organization_id = target_organization_id
    and (policy.store_id = station.store_id or policy.store_id is null)
  order by (policy.store_id is not null) desc
  limit 1;

  if access_policy.id is null then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_LOCKED');
  end if;

  select session.* into current_session
  from public.pos_operator_sessions session
  where session.organization_id = target_organization_id
    and session.device_id = station.device_id
    and session.store_id = station.store_id
    and session.register_id = station.register_id
    and session.locked_at is null and session.revoked_at is null
    and session.expires_at > now()
    and session.last_seen_at > now() - make_interval(secs => access_policy.auto_lock_seconds)
    and session.access_policy_id = access_policy.id
    and session.access_policy_version = access_policy.policy_version
  order by session.opened_at desc, session.id desc
  limit 1;

  if access_policy.owner_quick_access_enabled and current_session.id is not null
    and not private.pos_employee_is_owner(target_organization_id,current_session.employee_id) then current_session.id:=null;end if;
  if current_session.id is not null and current_session.employee_id is not null then
    select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
    into current_name
    from public.employees employee
    join public.profiles profile on profile.id = employee.profile_id
    where employee.id = current_session.employee_id
      and employee.organization_id = target_organization_id
      and employee.status = 'active';
    if current_name is null then current_session.id := null; end if;
  end if;

  return jsonb_build_object(
    'ok', true, 'protocolVersion', 1,
    'organizationId', target_organization_id,
    'storeId', station.store_id, 'registerId', station.register_id,
    'deviceId', station.device_id, 'deviceName', station.device_name,
    'policy', jsonb_build_object(
      'id', access_policy.id, 'version', access_policy.policy_version,
      'mode', case when access_policy.owner_quick_access_enabled then 'OWNER_QUICK_ACCESS' else access_policy.access_mode end,
      'pinMinLength', access_policy.operator_pin_min_length,
      'pinLength', (select case when c.pin_length_hash=c.pin_hash then c.pin_length else null end from private.pos_shared_pin_credentials c where c.organization_id=target_organization_id and c.store_id=station.store_id and c.revoked_at is null),
      'autoLockSeconds', access_policy.auto_lock_seconds,
      'lockOnBackground', access_policy.lock_on_background,
      'lockAfterCheckout', access_policy.lock_after_checkout,
      'offlineUnlockEnabled', false
    ),
    'currentOperator', case
      when current_session.id is null then null
      when current_session.operator_kind = 'SHARED_LOCATION_OPERATOR' then
        jsonb_build_object('kind', 'SHARED_LOCATION_OPERATOR',
          'employeeId', null, 'displayName', 'Shared location')
      else jsonb_build_object('kind', 'INDIVIDUAL_OPERATOR',
        'employeeId', current_session.employee_id, 'displayName', current_name)
    end
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_pos_station_operators_v1(target_organization_id uuid, target_device_id uuid, target_secret text, target_app_version text, target_search text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  bootstrap jsonb;
  search_text text;
  operators jsonb;
begin
  bootstrap := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version
  );
  if bootstrap ->> 'ok' <> 'true' then return bootstrap; end if;
  if bootstrap #>> '{policy,mode}' not in ('INDIVIDUAL_OPERATOR_PIN','OWNER_QUICK_ACCESS') then
    return jsonb_build_object('ok', false, 'reason', 'ACCESS_MODE_MISMATCH');
  end if;
  search_text := lower(btrim(coalesce(target_search, '')));
  if char_length(search_text) > 80 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'employeeId', eligible.id,
    'employeeNumber', eligible.employee_number,
    'displayName', eligible.display_name,
    'pinReady', eligible.pin_ready, 'pinLength', eligible.pin_length
  ) order by lower(eligible.display_name), eligible.id), '[]'::jsonb)
  into operators
  from (
    select employee.id, employee.employee_number,
      coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number) as display_name,
      (credential.employee_id is not null and ((bootstrap#>>'{policy,mode}'='INDIVIDUAL_OPERATOR_PIN' and (bootstrap#>>'{policy,pinMinLength}')::integer<=4 and credential.pos_pin_hash is not null) or credential.pin_length is null or credential.pin_length_hash is distinct from credential.pin_hash or credential.pin_length>=(bootstrap#>>'{policy,pinMinLength}')::integer)) as pin_ready,
      case when bootstrap#>>'{policy,mode}'='INDIVIDUAL_OPERATOR_PIN' and (bootstrap#>>'{policy,pinMinLength}')::integer<=4 and credential.pos_pin_hash is not null then 4
        when credential.pin_length_hash=credential.pin_hash then credential.pin_length else null end as pin_length
    from public.employees employee
    join public.profiles profile on profile.id = employee.profile_id
    join public.employee_stores assignment
      on assignment.organization_id = employee.organization_id
      and assignment.employee_id = employee.id
      and assignment.store_id = (bootstrap ->> 'storeId')::uuid
    left join private.employee_pin_credentials credential
      on credential.employee_id = employee.id
    where employee.organization_id = target_organization_id
      and employee.status = 'active'
      and (bootstrap #>> '{policy,mode}' <> 'OWNER_QUICK_ACCESS'
        or private.pos_employee_is_owner(target_organization_id,employee.id))
      and private.employee_has_permission(target_organization_id, employee.id, 'pos.access')
      and (search_text = '' or lower(employee.employee_number) like '%' || search_text || '%'
        or lower(coalesce(profile.full_name, '')) like '%' || search_text || '%')
    order by lower(coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)), employee.id
    limit 100
  ) eligible;

  return jsonb_build_object('ok', true, 'operators', operators);
end;
$function$;

CREATE OR REPLACE FUNCTION public.unlock_pos_station_employee_v1(target_organization_id uuid, target_device_id uuid, target_secret text, target_app_version text, target_employee_id uuid, target_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if station #>> '{policy,mode}' not in ('INDIVIDUAL_OPERATOR_PIN','OWNER_QUICK_ACCESS') then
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
  if actor.id is null or (access_policy.owner_quick_access_enabled
    and not private.pos_employee_is_owner(target_organization_id,target_employee_id)) or not exists (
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
  if access_policy.access_mode='INDIVIDUAL_OPERATOR_PIN' and access_policy.operator_pin_min_length<=4 and credential.pos_pin_hash is not null then
    credential.pin_hash:=credential.pos_pin_hash;
  end if;
  if private.pos_station_pin_rate_locked(target_organization_id, store_id, target_device_id)
    or (credential.locked_until is not null and credential.locked_until > now()) then
    return jsonb_build_object('ok', false, 'reason', 'PIN_LOCKED');
  end if;
  if coalesce(target_pin, '') !~ '^[0-9]{4,12}$'
    or char_length(target_pin)<access_policy.operator_pin_min_length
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
  set pin_length=case when pin_hash=credential.pin_hash then char_length(target_pin) else pin_length end,
      pin_length_hash=case when pin_hash=credential.pin_hash then credential.pin_hash else pin_length_hash end,
      failed_attempts = 0, failed_window_started_at = null,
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
$function$;

CREATE OR REPLACE FUNCTION public.unlock_pos_station_shared_v1(target_organization_id uuid, target_device_id uuid, target_secret text, target_app_version text, target_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  set pin_length=char_length(target_pin),pin_length_hash=credential.pin_hash,
      failed_attempts = 0, failed_window_started_at = null, locked_until = null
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
$function$;

CREATE OR REPLACE FUNCTION public.save_pos_individual_access_policy_v1(target_organization_id uuid, target_store_id uuid, target_pin_min_length integer, target_auto_lock_seconds integer, target_lock_on_background boolean, target_lock_after_checkout boolean, target_expected_version bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if target_pin_min_length is null or target_pin_min_length not between 4 and 12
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
$function$;

CREATE OR REPLACE FUNCTION public.save_pos_shared_access_policy_v1(target_organization_id uuid, target_store_id uuid, target_pin_min_length integer, target_auto_lock_seconds integer, target_lock_on_background boolean, target_lock_after_checkout boolean, target_allow_shared_drawer_sales boolean, target_expected_version bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if target_pin_min_length is null or target_pin_min_length not between 4 and 12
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
$function$;

CREATE OR REPLACE FUNCTION public.rotate_pos_shared_pin_back_office_v1(target_organization_id uuid, target_store_id uuid, target_pin text, target_expected_version bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if coalesce(target_pin, '') !~ '^[0-9]{4,12}$'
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
  update private.pos_shared_pin_credentials set pin_length=char_length(target_pin),pin_length_hash=pin_hash
    where organization_id=target_organization_id and store_id=target_store_id;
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
$function$;

-- A separate POS-only hash cannot approve an action or authenticate attendance.
-- Keep the existing security/attendance PIN intact.
create or replace function public.set_employee_pos_pin_v1(
 target_organization_id uuid,target_employee_id uuid,target_pin text
) returns jsonb language plpgsql security definer set search_path='' as $pospin$
declare actor uuid; credential private.employee_pin_credentials%rowtype;
begin
 actor:=private.current_employee_id(target_organization_id);
 if actor is null or not exists(select 1 from public.organizations o where o.id=target_organization_id and o.status='active') or (actor<>target_employee_id and
   (not private.has_permission(target_organization_id,'employees.manage')
    or not private.can_access_employee_store_scope(target_organization_id,target_employee_id))) then
   return jsonb_build_object('ok',false,'reason','ACCESS_FORBIDDEN');
 end if;
 if coalesce(target_pin,'') !~ '^[0-9]{4}$' or not exists(
   select 1 from public.employees e where e.id=target_employee_id
     and e.organization_id=target_organization_id and e.status='active'
 ) then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 if not exists(select 1 from public.pos_access_policies p where p.organization_id=target_organization_id
   and p.store_id is null and p.access_mode='INDIVIDUAL_OPERATOR_PIN'
   and not p.owner_quick_access_enabled and p.operator_pin_min_length=4) then
   return jsonb_build_object('ok',false,'reason','POLICY_NOT_ELIGIBLE');
 end if;
 select * into credential from private.employee_pin_credentials c where c.employee_id=target_employee_id for update;
 if credential.employee_id is null then return jsonb_build_object('ok',false,'reason','SECURITY_PIN_REQUIRED');end if;
 update private.employee_pin_credentials set pos_pin_hash=extensions.crypt(target_pin,extensions.gen_salt('bf',12))
   where employee_id=target_employee_id;
 update public.pos_operator_sessions set revoked_at=now(),revoke_reason='POS_PIN_CHANGED'
   where organization_id=target_organization_id and employee_id=target_employee_id and revoked_at is null;
 perform private.write_audit_log(target_organization_id,'EMPLOYEE_POS_PIN_SET',null,actor,
   target_employee_id,null,null,null,null,null,'{}'::jsonb);
 return jsonb_build_object('ok',true);
end;
$pospin$;
revoke all on function public.set_employee_pos_pin_v1(uuid,uuid,text) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.set_employee_pos_pin_v1(uuid,uuid,text) to tindio_authenticated;

create or replace function private.invalidate_employee_pos_pin_v1() returns trigger
language plpgsql security definer set search_path='' as $resetpin$
begin
 if new.pin_hash is distinct from old.pin_hash then
   new.pos_pin_hash:=null;new.pin_length:=null;new.pin_length_hash:=null;
 end if;
 return new;
end;
$resetpin$;
revoke all on function private.invalidate_employee_pos_pin_v1() from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
create trigger employee_pos_pin_security_reset before update of pin_hash on private.employee_pin_credentials
 for each row execute function private.invalidate_employee_pos_pin_v1();

commit;
