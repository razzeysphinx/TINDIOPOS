-- Run after 0025 on an isolated branch. The TX999 subtransaction leaves no
-- employees, PINs, sessions, events, or rate counters behind.
do $$
#variable_conflict use_variable
declare
  org_id uuid := '11000000-0000-4000-8000-000000000001';
  profile_id uuid := '11000000-0000-4000-8000-000000000002';
  employee_id uuid := '11000000-0000-4000-8000-000000000003';
  store_id uuid := '11000000-0000-4000-8000-000000000004';
  register_id uuid := '11000000-0000-4000-8000-000000000005';
  device_id uuid := '11000000-0000-4000-8000-000000000006';
  policy_id uuid := '11000000-0000-4000-8000-000000000007';
  role_id uuid := '11000000-0000-4000-8000-000000000008';
  shared_profile_id uuid := '11000000-0000-4000-8000-000000000009';
  secret text := repeat('c', 64);
  answer jsonb;
  issued_session uuid;
  stale_session uuid;
  failure_index integer;
begin
  if not has_function_privilege('tindio_station_api',
    'public.unlock_pos_station_employee_v1(uuid,uuid,text,text,uuid,text)', 'EXECUTE')
    or not has_function_privilege('tindio_station_api',
      'public.unlock_pos_station_shared_v1(uuid,uuid,text,text,text)', 'EXECUTE')
    or has_function_privilege('tindio_anon',
      'public.unlock_pos_station_employee_v1(uuid,uuid,text,text,uuid,text)', 'EXECUTE')
    or has_table_privilege('tindio_station_api', 'private.pos_station_pin_rate_limits', 'SELECT') then
    raise exception 'Online unlock grants are unsafe or incomplete.';
  end if;

  begin
    insert into public.profiles (id, full_name, email)
      values (profile_id, 'TSO Unlock Cashier', 'tso-unlock@example.test');
    insert into public.organizations (id, name, created_by)
      values (org_id, 'TSO Unlock Org', profile_id);
    insert into public.employees (id, organization_id, profile_id, employee_number)
      values (employee_id, org_id, profile_id, 'TSO_UNLOCK');
    insert into public.stores (id, organization_id, name, code)
      values (store_id, org_id, 'TSO Unlock Store', 'TSO_UNLOCK_STORE');
    insert into public.registers (id, organization_id, store_id, name, code)
      values (register_id, org_id, store_id, 'TSO Unlock Register', 'TSO_UNLOCK_REG');
    insert into public.pos_devices
      (id, organization_id, store_id, register_id, name, registered_by_employee_id)
      values (device_id, org_id, store_id, register_id, 'TSO Unlock Station', employee_id);
    insert into private.pos_device_credentials (device_id, secret_hash)
      values (device_id, extensions.digest(secret, 'sha256'));
    insert into public.pos_access_policies
      (id, organization_id, store_id, access_mode, created_by_employee_id, updated_by_employee_id)
      values (policy_id, org_id, store_id, 'INDIVIDUAL_OPERATOR_PIN', employee_id, employee_id);
    insert into public.roles (id, organization_id, name, code)
      values (role_id, org_id, 'TSO Unlock Cashier Role', 'tso_unlock_cashier');
    insert into public.role_permissions (organization_id, role_id, permission_code)
      values (org_id, role_id, 'pos.access');
    insert into public.employee_roles (organization_id, employee_id, role_id)
      values (org_id, employee_id, role_id);
    insert into public.employee_stores (organization_id, employee_id, store_id)
      values (org_id, employee_id, store_id);
    insert into private.employee_pin_credentials (employee_id, pin_hash)
      values (employee_id, extensions.crypt('123456', extensions.gen_salt('bf', 8)));

    answer := public.unlock_pos_station_employee_v1(
      org_id, device_id, secret, '1.0.0', employee_id, '000000');
    if answer ->> 'reason' <> 'PIN_INVALID'
      or (select failed_attempts from private.employee_pin_credentials credential
        where credential.employee_id = employee_id) <> 1 then
      raise exception 'Individual failure did not persist: %', answer;
    end if;
    answer := public.unlock_pos_station_employee_v1(
      org_id, device_id, secret, '1.0.0', employee_id, '123456');
    issued_session := (answer ->> 'sessionId')::uuid;
    if answer ->> 'ok' <> 'true'
      or answer ->> 'kind' <> 'INDIVIDUAL_OPERATOR'
      or answer ->> 'employeeId' <> employee_id::text
      or (select failed_attempts from private.employee_pin_credentials credential
        where credential.employee_id = employee_id) <> 0
      or not exists (select 1 from public.pos_operator_sessions session
        where session.id = issued_session and session.employee_id = employee_id
          and session.store_id = store_id and session.device_id = device_id
          and session.expires_at = (answer ->> 'sessionExpiresAt')::timestamptz
          and session.expires_at > (answer ->> 'expiresAt')::timestamptz) then
      raise exception 'Individual unlock attribution failed: %', answer;
    end if;

    answer := public.unlock_pos_station_employee_v1(
      org_id, device_id, secret, '1.0.0', employee_id, '123456');
    if answer ->> 'reason' <> 'OPERATOR_LOCKED' then
      raise exception 'Second active operator was accepted: %', answer;
    end if;
    answer := public.validate_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', issued_session);
    if answer ->> 'ok' <> 'true'
      or answer #>> '{session,employeeId}' <> employee_id::text
      or answer #>> '{station,storeId}' <> store_id::text then
      raise exception 'Individual session state failed: %', answer;
    end if;
    insert into public.role_permissions (organization_id, role_id, permission_code)
      values (org_id, role_id, 'sales.create');
    answer := public.validate_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', issued_session);
    if answer ->> 'reason' <> 'PERMISSION_CHANGED' then
      raise exception 'Individual role change did not invalidate grant: %', answer;
    end if;
    delete from public.role_permissions role_permission
      where role_permission.organization_id = org_id
        and role_permission.role_id = role_id
        and role_permission.permission_code = 'sales.create';
    answer := public.end_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', issued_session, 'LOCK');
    if answer ->> 'state' <> 'LOCKED' then
      raise exception 'Individual lock failed: %', answer;
    end if;
    answer := public.validate_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', issued_session);
    if answer ->> 'reason' <> 'GRANT_REVOKED' then
      raise exception 'Locked grant stayed active: %', answer;
    end if;

    insert into public.pos_shared_permission_profiles
      (id, organization_id, name, permission_codes,
       created_by_employee_id, updated_by_employee_id)
      values (shared_profile_id, org_id, 'TSO Shared Sale',
        array['pos.access', 'sales.create', 'payments.accept'], employee_id, employee_id);
    update public.pos_access_policies
      set access_mode = 'SHARED_LOCATION_PIN',
        shared_permission_profile_id = shared_profile_id,
        policy_version = 2, updated_at = now()
      where id = policy_id;
    insert into private.pos_shared_pin_credentials
      (organization_id, store_id, pin_hash, rotated_by_employee_id)
      values (org_id, store_id,
        extensions.crypt('654321', extensions.gen_salt('bf', 8)), employee_id);

    answer := public.unlock_pos_station_shared_v1(
      org_id, device_id, secret, '1.0.0', '000000');
    if answer ->> 'reason' <> 'PIN_INVALID'
      or (select failed_attempts from private.pos_shared_pin_credentials credential
        where credential.organization_id = org_id and credential.store_id = store_id) <> 1 then
      raise exception 'Shared failure did not persist: %', answer;
    end if;
    answer := public.unlock_pos_station_shared_v1(
      org_id, device_id, secret, '1.0.0', '654321');
    issued_session := (answer ->> 'sessionId')::uuid;
    if answer ->> 'ok' <> 'true'
      or answer ->> 'kind' <> 'SHARED_LOCATION_OPERATOR'
      or answer -> 'employeeId' <> 'null'::jsonb
      or (select failed_attempts from private.pos_shared_pin_credentials credential
        where credential.organization_id = org_id and credential.store_id = store_id) <> 0
      or not exists (select 1 from public.pos_operator_sessions session
        where session.id = issued_session and session.employee_id is null
          and session.operator_kind = 'SHARED_LOCATION_OPERATOR'
          and session.expires_at > (answer ->> 'expiresAt')::timestamptz) then
      raise exception 'Shared unlock attribution/reset failed: %', answer;
    end if;
    answer := public.validate_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', issued_session);
    if answer ->> 'ok' <> 'true'
      or answer #>> '{session,kind}' <> 'SHARED_LOCATION_OPERATOR'
      or answer #> '{session,employeeId}' <> 'null'::jsonb then
      raise exception 'Shared session state failed: %', answer;
    end if;
    answer := public.end_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', issued_session,
      'REVOKE', 'MANUAL_REVOKE');
    if answer ->> 'state' <> 'REVOKED' then
      raise exception 'Shared revoke failed: %', answer;
    end if;
    answer := public.validate_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', issued_session);
    if answer ->> 'reason' <> 'GRANT_REVOKED' then
      raise exception 'Revoked grant stayed active: %', answer;
    end if;

    update public.pos_shared_permission_profiles
      set permission_codes = array['pos.access', 'devices.manage'],
        version = 2, updated_at = now()
      where id = shared_profile_id;
    answer := public.unlock_pos_station_shared_v1(
      org_id, device_id, secret, '1.0.0', '654321');
    if answer ->> 'reason' <> 'OPERATOR_UNAUTHORIZED' then
      raise exception 'Shared management permission was accepted: %', answer;
    end if;
    update public.pos_shared_permission_profiles
      set permission_codes = array['pos.access', 'sales.create'],
        version = 3, updated_at = now()
      where id = shared_profile_id;

    insert into public.pos_operator_sessions
      (organization_id, device_id, store_id, register_id,
       operator_kind, employee_id, access_policy_id,
       access_policy_version, permission_version, verification_method,
       opened_at, last_seen_at, expires_at)
    values (org_id, device_id, store_id, register_id,
      'SHARED_LOCATION_OPERATOR', null, policy_id, 2,
      private.pos_shared_permission_version(org_id, store_id, shared_profile_id),
      'ONLINE_PIN', now() - interval '10 minutes',
      now() - interval '10 minutes', now() + interval '8 hours')
    returning id into issued_session;
    answer := public.validate_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', issued_session);
    if answer ->> 'reason' <> 'OPERATOR_LOCKED'
      or not exists (select 1 from public.pos_operator_sessions session
        where session.id = issued_session and session.locked_at is not null) then
      raise exception 'Inactive session was not locked: %', answer;
    end if;

    insert into public.pos_operator_sessions
      (organization_id, device_id, store_id, register_id,
       operator_kind, employee_id, access_policy_id,
       access_policy_version, permission_version, verification_method,
       opened_at, last_seen_at, expires_at)
    values (org_id, device_id, store_id, register_id,
      'SHARED_LOCATION_OPERATOR', null, policy_id, 2,
      private.pos_shared_permission_version(org_id, store_id, shared_profile_id),
      'ONLINE_PIN', now() - interval '10 minutes',
      now() - interval '10 minutes', now() + interval '8 hours')
    returning id into stale_session;
    answer := public.unlock_pos_station_shared_v1(
      org_id, device_id, secret, '1.0.0', '654321');
    issued_session := (answer ->> 'sessionId')::uuid;
    if answer ->> 'ok' <> 'true'
      or not exists (select 1 from public.pos_operator_sessions session
        where session.id = stale_session and session.locked_at is not null) then
      raise exception 'New unlock did not retire stale session: %', answer;
    end if;
    perform public.end_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', issued_session, 'LOCK');

    for failure_index in 1..5 loop
      answer := public.unlock_pos_station_shared_v1(
        org_id, device_id, secret, '1.0.0', '000000');
    end loop;
    if answer ->> 'reason' <> 'PIN_LOCKED'
      or (select failed_attempts from private.pos_shared_pin_credentials credential
        where credential.organization_id = org_id and credential.store_id = store_id) <> 5
      or (select count(*) from private.pos_station_pin_rate_limits limit_row
        where limit_row.organization_id = org_id) <> 3 then
      raise exception 'Shared lockout/rate limits failed: %', answer;
    end if;
    answer := public.unlock_pos_station_shared_v1(
      org_id, device_id, repeat('d', 64), '1.0.0', '654321');
    if answer ->> 'reason' <> 'STATION_BINDING_INVALID' then
      raise exception 'Wrong station secret reached PIN verifier: %', answer;
    end if;
    if (select count(*) from private.pos_access_events event
        where event.organization_id = org_id and event.event_code = 'OPERATOR_UNLOCKED') <> 5
      or not exists (select 1 from private.pos_access_events event
        where event.organization_id = org_id and event.device_id = device_id
          and event.event_code = 'EMPLOYEE_PIN_FAILED')
      or not exists (select 1 from private.pos_access_events event
        where event.organization_id = org_id and event.store_id = store_id
          and event.event_code = 'SHARED_PIN_LOCKED') then
      raise exception 'Unlock audit events are missing.';
    end if;

    raise exception 'Rollback unlock probe.' using errcode = 'TX999';
  exception when sqlstate 'TX999' then null;
  end;
end;
$$;
