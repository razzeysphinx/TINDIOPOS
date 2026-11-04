-- Run after 0033 on an isolated branch. TX999 rolls back every fixture.
do $$
#variable_conflict use_variable
declare
  org_id uuid := '14000000-0000-4000-8000-000000000001';
  profile_id uuid := '14000000-0000-4000-8000-000000000002';
  employee_id uuid := '14000000-0000-4000-8000-000000000003';
  store_id uuid := '14000000-0000-4000-8000-000000000004';
  register_id uuid := '14000000-0000-4000-8000-000000000005';
  device_id uuid := '14000000-0000-4000-8000-000000000006';
  policy_id uuid := '14000000-0000-4000-8000-000000000007';
  role_id uuid := '14000000-0000-4000-8000-000000000008';
  movement_key uuid := '14000000-0000-4000-8000-000000000009';
  other_key uuid := '14000000-0000-4000-8000-000000000010';
  secret text := repeat('e', 64);
  shift_id uuid;
  session_id uuid;
  answer jsonb;
  first_movement_id uuid;
  failure_context text;
begin
  if not has_function_privilege('tindio_station_api',
    'public.record_pos_station_cash_pay_in_v1(uuid,uuid,text,text,uuid,uuid,bigint,text,uuid)',
    'EXECUTE')
    or has_function_privilege('tindio_anon',
      'public.record_pos_station_cash_pay_in_v1(uuid,uuid,text,text,uuid,uuid,bigint,text,uuid)',
      'EXECUTE')
    or has_table_privilege('tindio_station_api', 'public.cash_movements', 'INSERT') then
    raise exception 'Station pay-in role boundary is unsafe.';
  end if;
  begin
    insert into public.profiles (id, full_name, email)
      values (profile_id, 'TSO Pay-in Cashier', 'tso-pay-in@example.test');
    insert into public.organizations (id, name, created_by)
      values (org_id, 'TSO Pay-in', profile_id);
    insert into public.employees (id, organization_id, profile_id, employee_number)
      values (employee_id, org_id, profile_id, 'TSO_PAY_IN');
    insert into public.stores (id, organization_id, name, code)
      values (store_id, org_id, 'TSO Pay-in Store', 'TSO_PAY_STORE');
    insert into public.registers (id, organization_id, store_id, name, code)
      values (register_id, org_id, store_id, 'TSO Pay-in Register', 'TSO_PAY_REG');
    insert into public.pos_devices
      (id, organization_id, store_id, register_id, name, registered_by_employee_id)
      values (device_id, org_id, store_id, register_id, 'TSO Pay-in Station', employee_id);
    insert into private.pos_device_credentials (device_id, secret_hash)
      values (device_id, extensions.digest(secret, 'sha256'));
    insert into public.pos_access_policies
      (id, organization_id, store_id, access_mode, created_by_employee_id,
       updated_by_employee_id)
      values (policy_id, org_id, store_id, 'INDIVIDUAL_OPERATOR_PIN',
        employee_id, employee_id);
    insert into public.roles (id, organization_id, name, code)
      values (role_id, org_id, 'TSO Pay-in Role', 'tso_pay_in_role');
    insert into public.role_permissions (organization_id, role_id, permission_code)
      select org_id, role_id, code from public.permissions
      where code in ('pos.access', 'cash.pay_in');
    insert into public.employee_roles (organization_id, employee_id, role_id)
      values (org_id, employee_id, role_id);
    insert into public.employee_stores (organization_id, employee_id, store_id)
      values (org_id, employee_id, store_id);
    insert into private.employee_pin_credentials (employee_id, pin_hash)
      values (employee_id, extensions.crypt('123456', extensions.gen_salt('bf', 8)));
    insert into public.shifts (organization_id, store_id, register_id,
      opened_by_employee_id) values (org_id, store_id, register_id, employee_id)
      returning id into shift_id;

    answer := public.unlock_pos_station_employee_v1(
      org_id, device_id, secret, '1.0.0', employee_id, '123456');
    if answer ->> 'ok' <> 'true' then
      raise exception 'Pay-in operator unlock failed: %', answer;
    end if;
    session_id := (answer ->> 'sessionId')::uuid;
    answer := public.record_pos_station_cash_pay_in_v1(
      org_id, device_id, secret, '1.0.0', session_id, shift_id,
      125, 'Petty cash return', movement_key);
    first_movement_id := (answer ->> 'movementId')::uuid;
    if answer ->> 'ok' <> 'true' or answer ->> 'wasReplayed' <> 'false'
      or answer ->> 'operatorSessionId' <> session_id::text
      or answer ->> 'employeeId' <> employee_id::text
      or not exists (select 1 from public.cash_movements movement
        where movement.id = first_movement_id and movement.amount_minor = 125
          and movement.operator_session_id = session_id
          and movement.employee_id = employee_id)
      or not exists (select 1 from public.audit_logs audit
        where audit.organization_id = org_id
          and audit.metadata ->> 'cash_movement_id' = first_movement_id::text
          and audit.operator_session_id = session_id) then
      raise exception 'Pay-in ledger/audit attribution failed: %', answer;
    end if;
    answer := public.record_pos_station_cash_pay_in_v1(
      org_id, device_id, secret, '1.0.0', session_id, shift_id,
      125, 'Petty cash return', movement_key);
    if answer ->> 'wasReplayed' <> 'true'
      or answer ->> 'movementId' <> first_movement_id::text then
      raise exception 'Pay-in replay failed: %', answer;
    end if;
    if public.record_pos_station_cash_pay_in_v1(
      org_id, device_id, secret, '1.0.0', session_id, shift_id,
      126, 'Petty cash return', movement_key) ->> 'reason' <> 'INVALID_REQUEST' then
      raise exception 'Changed pay-in reused an idempotency key.';
    end if;
    if public.record_pos_station_cash_pay_in_v1(
      org_id, device_id, repeat('f', 64), '1.0.0', session_id, shift_id,
      125, 'Petty cash return', other_key) ->> 'reason' <> 'STATION_BINDING_INVALID' then
      raise exception 'Wrong station secret was accepted for pay-in.';
    end if;
    if public.record_pos_station_cash_pay_in_v1(
      org_id, device_id, secret, '1.0.0', session_id,
      '14000000-0000-4000-8000-000000000099',
      125, 'Petty cash return', other_key) ->> 'reason' <> 'SHIFT_CLOSED' then
      raise exception 'Wrong shift was accepted for pay-in.';
    end if;
    delete from public.role_permissions where organization_id = org_id
      and role_id = role_id and permission_code = 'cash.pay_in';
    if public.record_pos_station_cash_pay_in_v1(
      org_id, device_id, secret, '1.0.0', session_id, shift_id,
      125, 'Petty cash return', other_key) ->> 'reason' <> 'PERMISSION_CHANGED' then
      raise exception 'Permission change did not invalidate pay-in.';
    end if;
    raise exception 'Rollback station pay-in probe.' using errcode = 'TX999';
  exception when sqlstate 'TX999' then null;
  end;
exception when others then
  get stacked diagnostics failure_context = PG_EXCEPTION_CONTEXT;
  raise exception 'Station pay-in probe failed: % / %', SQLERRM, failure_context;
end;
$$;
