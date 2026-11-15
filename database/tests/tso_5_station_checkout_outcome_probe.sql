-- Rollback-only proof after 0020-0032 and 0044 on an isolated branch.
begin;
do $$
#variable_conflict use_variable
declare
  org_id uuid := '16000000-0000-4000-8000-000000000001';
  profile_id uuid := '16000000-0000-4000-8000-000000000002';
  employee_id uuid := '16000000-0000-4000-8000-000000000003';
  other_profile_id uuid := '16000000-0000-4000-8000-000000000014';
  other_employee_id uuid := '16000000-0000-4000-8000-000000000015';
  store_id uuid := '16000000-0000-4000-8000-000000000004';
  register_id uuid := '16000000-0000-4000-8000-000000000005';
  device_id uuid := '16000000-0000-4000-8000-000000000006';
  other_device_id uuid := '16000000-0000-4000-8000-000000000007';
  policy_id uuid := '16000000-0000-4000-8000-000000000008';
  role_id uuid := '16000000-0000-4000-8000-000000000009';
  product_id uuid := '16000000-0000-4000-8000-000000000010';
  method_id uuid := '16000000-0000-4000-8000-000000000011';
  sale_key uuid := '16000000-0000-4000-8000-000000000012';
  missing_key uuid := '16000000-0000-4000-8000-000000000013';
  secret text := repeat('e', 64);
  other_secret text := repeat('f', 64);
  first_session uuid;
  resumed_session uuid;
  other_session uuid;
  other_actor_session uuid;
  sale jsonb;
  outcome jsonb;
begin
  if not has_function_privilege('tindio_station_api',
      'public.get_pos_station_cash_checkout_outcome_v1(uuid,uuid,text,text,uuid,uuid)', 'EXECUTE')
    or has_function_privilege('tindio_anon',
      'public.get_pos_station_cash_checkout_outcome_v1(uuid,uuid,text,text,uuid,uuid)', 'EXECUTE')
    or has_table_privilege('tindio_station_api', 'public.checkout_requests', 'SELECT') then
    raise exception 'Outcome read role grants are unsafe';
  end if;
  insert into public.profiles (id, full_name, email)
    values (profile_id, 'Outcome Cashier', 'tso-outcome@example.test');
  insert into public.organizations (id, name, created_by)
    values (org_id, 'TSO Outcome Proof', profile_id);
  insert into public.employees (id, organization_id, profile_id, employee_number)
    values (employee_id, org_id, profile_id, 'TSO_OUTCOME');
  insert into public.stores (id, organization_id, name, code)
    values (store_id, org_id, 'Outcome Store', 'TSO_OUTCOME');
  insert into public.registers (id, organization_id, store_id, name, code)
    values (register_id, org_id, store_id, 'Outcome Register', 'TSO_OUTCOME_REG');
  insert into public.pos_devices
    (id, organization_id, store_id, register_id, name, registered_by_employee_id)
    values (device_id, org_id, store_id, register_id, 'Outcome Station', employee_id),
      (other_device_id, org_id, store_id, register_id, 'Other Station', employee_id);
  insert into private.pos_device_credentials (device_id, secret_hash)
    values (device_id, extensions.digest(secret, 'sha256')),
      (other_device_id, extensions.digest(other_secret, 'sha256'));
  insert into public.pos_access_policies
    (id, organization_id, store_id, access_mode, created_by_employee_id,
     updated_by_employee_id)
    values (policy_id, org_id, store_id, 'INDIVIDUAL_OPERATOR_PIN',
      employee_id, employee_id);
  insert into public.roles (id, organization_id, name, code)
    values (role_id, org_id, 'Outcome Cashier Role', 'tso_outcome_cashier');
  insert into public.role_permissions (organization_id, role_id, permission_code)
    select org_id, role_id, code from public.permissions
    where code in ('pos.access', 'sales.create', 'payments.accept',
      'shifts.open', 'approvals.authorize');
  insert into public.employee_roles (organization_id, employee_id, role_id)
    values (org_id, employee_id, role_id);
  insert into public.employee_stores (organization_id, employee_id, store_id)
    values (org_id, employee_id, store_id);
  insert into private.employee_pin_credentials (employee_id, pin_hash)
    values (employee_id, extensions.crypt('123456', extensions.gen_salt('bf', 8)));
  insert into public.shifts (organization_id, store_id, register_id,
    opened_by_employee_id) values (org_id, store_id, register_id, employee_id);
  insert into public.products (id, organization_id, name, price_minor, track_inventory)
    values (product_id, org_id, 'Outcome Bread', 100, false);
  insert into public.product_store_settings (organization_id, store_id, product_id)
    values (org_id, store_id, product_id);
  insert into public.payment_methods (id, organization_id, name, code, payment_type)
    values (method_id, org_id, 'Outcome Cash', 'TSO_OUTCOME_CASH', 'CASH');
  insert into public.store_payment_methods (organization_id, store_id, payment_method_id)
    values (org_id, store_id, method_id);

  first_session := (public.unlock_pos_station_employee_v1(
    org_id, device_id, secret, '1.0.0', employee_id, '123456') ->> 'sessionId')::uuid;
  if first_session is null then raise exception 'Initial unlock failed'; end if;
  outcome := public.get_pos_station_cash_checkout_outcome_v1(
    org_id, device_id, secret, '1.0.0', first_session, missing_key);
  if outcome ->> 'status' <> 'UNKNOWN' then
    raise exception 'Missing key was treated as completed: %', outcome;
  end if;
  sale := public.checkout_pos_station_cash_v1(
    org_id, store_id, register_id, device_id, secret, '1.0.0',
    first_session, sale_key,
    jsonb_build_array(jsonb_build_object(
      'product_id', product_id, 'variant_id', null, 'quantity', 2)),
    method_id, 250);
  if sale ->> 'ok' <> 'true' then raise exception 'Checkout failed: %', sale; end if;
  perform public.end_pos_operator_session_v1(
    org_id, device_id, secret, '1.0.0', first_session, 'LOCK');
  resumed_session := (public.unlock_pos_station_employee_v1(
    org_id, device_id, secret, '1.0.0', employee_id, '123456') ->> 'sessionId')::uuid;
  if resumed_session is null or resumed_session = first_session then
    raise exception 'New operator session was not issued';
  end if;
  outcome := public.get_pos_station_cash_checkout_outcome_v1(
    org_id, device_id, secret, '1.0.0', resumed_session, sale_key);
  if outcome ->> 'status' <> 'COMPLETED'
    or outcome ->> 'saleId' <> sale ->> 'saleId'
    or outcome ->> 'receiptId' <> sale ->> 'receiptId'
    or outcome ->> 'originalOperatorSessionId' <> first_session::text
    or outcome ->> 'currentOperatorSessionId' <> resumed_session::text
    or (outcome ->> 'totalMinor')::bigint <> 200
    or (outcome ->> 'changeMinor')::bigint <> 50 then
    raise exception 'Completed sale was not recovered: %', outcome;
  end if;
  if public.get_pos_station_cash_checkout_outcome_v1(
    org_id, device_id, repeat('0', 64), '1.0.0', resumed_session, sale_key
  ) ->> 'ok' <> 'false' then raise exception 'Wrong secret recovered sale'; end if;

  other_session := (public.unlock_pos_station_employee_v1(
    org_id, other_device_id, other_secret, '1.0.0', employee_id, '123456') ->> 'sessionId')::uuid;
  if other_session is null then raise exception 'Other station unlock failed'; end if;
  outcome := public.get_pos_station_cash_checkout_outcome_v1(
    org_id, other_device_id, other_secret, '1.0.0', other_session, sale_key);
  if outcome ->> 'status' <> 'UNKNOWN' then
    raise exception 'Another station recovered the sale: %', outcome;
  end if;
  perform public.end_pos_operator_session_v1(
    org_id, device_id, secret, '1.0.0', resumed_session, 'LOCK');

  insert into public.profiles (id, full_name, email)
    values (other_profile_id, 'Other Cashier', 'tso-other-outcome@example.test');
  insert into public.employees (id, organization_id, profile_id, employee_number)
    values (other_employee_id, org_id, other_profile_id, 'TSO_OTHER_OUTCOME');
  insert into public.employee_roles (organization_id, employee_id, role_id)
    values (org_id, other_employee_id, role_id);
  insert into public.employee_stores (organization_id, employee_id, store_id)
    values (org_id, other_employee_id, store_id);
  insert into private.employee_pin_credentials (employee_id, pin_hash)
    values (other_employee_id,
      extensions.crypt('123456', extensions.gen_salt('bf', 8)));
  other_actor_session := (public.unlock_pos_station_employee_v1(
    org_id, device_id, secret, '1.0.0', other_employee_id, '123456') ->> 'sessionId')::uuid;
  if other_actor_session is null then raise exception 'Other cashier unlock failed'; end if;
  outcome := public.get_pos_station_cash_checkout_outcome_v1(
    org_id, device_id, secret, '1.0.0', other_actor_session, sale_key);
  if outcome ->> 'status' <> 'UNKNOWN' then
    raise exception 'Another cashier recovered the sale: %', outcome;
  end if;
end;
$$;
rollback;
