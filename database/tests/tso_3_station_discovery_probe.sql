-- Run after 0024 on an isolated branch. Every fixture is rolled back by the
-- inner exception block, including access events and device heartbeat writes.
do $$
declare
  org_id uuid := '10000000-0000-4000-8000-000000000001';
  profile_id uuid := '10000000-0000-4000-8000-000000000002';
  employee_id uuid := '10000000-0000-4000-8000-000000000003';
  store_id uuid := '10000000-0000-4000-8000-000000000004';
  register_id uuid := '10000000-0000-4000-8000-000000000005';
  device_id uuid := '10000000-0000-4000-8000-000000000006';
  policy_id uuid := '10000000-0000-4000-8000-000000000007';
  role_id uuid := '10000000-0000-4000-8000-000000000008';
  secret text := repeat('a', 64);
  answer jsonb;
begin
  if not has_function_privilege('tindio_anon',
    'public.get_pos_station_bootstrap_v1(uuid,uuid,text,text)', 'EXECUTE')
    or not has_function_privilege('tindio_anon',
      'public.list_pos_station_operators_v1(uuid,uuid,text,text,text)', 'EXECUTE')
    or has_table_privilege('tindio_anon', 'private.employee_pin_credentials', 'SELECT')
    or has_table_privilege('tindio_anon', 'public.pos_access_policies', 'SELECT') then
    raise exception 'Station RPC grants are unsafe or incomplete.';
  end if;
  if not has_function_privilege('tindio_station_api',
    'public.get_pos_station_bootstrap_v1(uuid,uuid,text,text)', 'EXECUTE')
    or not has_function_privilege('tindio_station_api',
      'public.list_pos_station_operators_v1(uuid,uuid,text,text,text)', 'EXECUTE')
    or has_table_privilege('tindio_station_api', 'private.employee_pin_credentials', 'SELECT')
    or has_table_privilege('tindio_station_api', 'public.pos_access_policies', 'SELECT') then
    raise exception 'Station-only database role is unsafe or incomplete.';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anonymous') then
    if not has_function_privilege('anonymous',
      'public.get_pos_station_bootstrap_v1(uuid,uuid,text,text)', 'EXECUTE')
      or not has_function_privilege('anonymous',
        'public.list_pos_station_operators_v1(uuid,uuid,text,text,text)', 'EXECUTE')
      or has_table_privilege('anonymous', 'public.pos_access_policies', 'SELECT') then
      raise exception 'Neon anonymous station grants are unsafe or incomplete.';
    end if;
  end if;

  begin
    insert into public.profiles (id, full_name, email)
      values (profile_id, 'TSO Discovery Person', 'tso-discovery@example.test');
    insert into public.organizations (id, name, created_by)
      values (org_id, 'TSO Discovery Org', profile_id);
    insert into public.employees (id, organization_id, profile_id, employee_number)
      values (employee_id, org_id, profile_id, 'TSO_DISCOVERY');
    insert into public.stores (id, organization_id, name, code)
      values (store_id, org_id, 'TSO Discovery Store', 'TSO_DISC_STORE');
    insert into public.registers (id, organization_id, store_id, name, code)
      values (register_id, org_id, store_id, 'TSO Discovery Register', 'TSO_DISC_REG');
    insert into public.pos_devices
      (id, organization_id, store_id, register_id, name, registered_by_employee_id)
      values (device_id, org_id, store_id, register_id, 'TSO Discovery Station', employee_id);
    insert into private.pos_device_credentials (device_id, secret_hash)
      values (device_id, extensions.digest(secret, 'sha256'));
    insert into public.pos_access_policies
      (id, organization_id, store_id, access_mode, created_by_employee_id, updated_by_employee_id)
      values (policy_id, org_id, store_id, 'INDIVIDUAL_OPERATOR_PIN', employee_id, employee_id);
    insert into public.roles (id, organization_id, name, code)
      values (role_id, org_id, 'TSO Discovery Cashier', 'tso_discovery_cashier');
    insert into public.role_permissions (organization_id, role_id, permission_code)
      values (org_id, role_id, 'pos.access');
    insert into public.employee_roles (organization_id, employee_id, role_id)
      values (org_id, employee_id, role_id);
    insert into public.employee_stores (organization_id, employee_id, store_id)
      values (org_id, employee_id, store_id);

    answer := public.get_pos_station_bootstrap_v1(org_id, device_id, secret, '1.0.0');
    if answer ->> 'ok' <> 'true'
      or answer ->> 'storeId' <> store_id::text
      or answer #>> '{policy,mode}' <> 'INDIVIDUAL_OPERATOR_PIN'
      or answer -> 'currentOperator' <> 'null'::jsonb then
      raise exception 'Valid station bootstrap failed: %', answer;
    end if;

    answer := public.list_pos_station_operators_v1(org_id, device_id, secret, '1.0.0', 'discovery');
    if answer ->> 'ok' <> 'true'
      or jsonb_array_length(answer -> 'operators') <> 1
      or answer #>> '{operators,0,employeeId}' <> employee_id::text
      or answer #>> '{operators,0,pinReady}' <> 'false' then
      raise exception 'Eligible operator projection failed: %', answer;
    end if;

    answer := public.get_pos_station_bootstrap_v1(org_id, device_id, repeat('b', 64), '1.0.0');
    if answer ->> 'reason' <> 'STATION_BINDING_INVALID' then
      raise exception 'Wrong device secret was accepted: %', answer;
    end if;
    answer := public.get_pos_station_bootstrap_v1(
      '10000000-0000-4000-8000-000000000099', device_id, secret, '1.0.0');
    if answer ->> 'reason' <> 'STATION_BINDING_INVALID' then
      raise exception 'Cross-organization bootstrap was accepted: %', answer;
    end if;

    raise exception 'Rollback discovery probe.' using errcode = 'TX999';
  exception when sqlstate 'TX999' then
    null;
  end;
end;
$$;
