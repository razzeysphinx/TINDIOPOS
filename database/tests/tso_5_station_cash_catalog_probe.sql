-- Rollback-only TSO-5 proof. Run after 0020-0026 and 0043 on an isolated branch.
begin;
do $$
#variable_conflict use_variable
declare
  org_id uuid := '15000000-0000-4000-8000-000000000001';
  profile_id uuid := '15000000-0000-4000-8000-000000000002';
  employee_id uuid := '15000000-0000-4000-8000-000000000003';
  store_id uuid := '15000000-0000-4000-8000-000000000004';
  other_store_id uuid := '15000000-0000-4000-8000-000000000005';
  register_id uuid := '15000000-0000-4000-8000-000000000006';
  device_id uuid := '15000000-0000-4000-8000-000000000007';
  policy_id uuid := '15000000-0000-4000-8000-000000000008';
  role_id uuid := '15000000-0000-4000-8000-000000000009';
  product_id uuid := '15000000-0000-4000-8000-000000000010';
  other_product_id uuid := '15000000-0000-4000-8000-000000000011';
  method_id uuid := '15000000-0000-4000-8000-000000000012';
  other_method_id uuid := '15000000-0000-4000-8000-000000000013';
  secret text := repeat('e', 64);
  unlocked jsonb;
  catalog jsonb;
  session_id uuid;
begin
  if not has_function_privilege('tindio_station_api',
    'public.get_pos_station_cash_catalog_v1(uuid,uuid,text,text,uuid,text,integer)', 'EXECUTE')
    or has_function_privilege('tindio_anon',
      'public.get_pos_station_cash_catalog_v1(uuid,uuid,text,text,uuid,text,integer)', 'EXECUTE')
    or has_function_privilege('tindio_authenticated',
      'public.get_pos_station_cash_catalog_v1(uuid,uuid,text,text,uuid,text,integer)', 'EXECUTE')
    or has_table_privilege('tindio_station_api', 'public.products', 'SELECT')
    or has_table_privilege('tindio_station_api', 'public.payment_methods', 'SELECT') then
    raise exception 'Station catalog grants are unsafe';
  end if;

  insert into public.profiles (id, full_name, email)
    values (profile_id, 'TSO Catalog Operator', 'tso-catalog@example.test');
  insert into public.organizations (id, name, created_by)
    values (org_id, 'TSO Catalog Proof', profile_id);
  insert into public.employees (id, organization_id, profile_id, employee_number)
    values (employee_id, org_id, profile_id, 'TSO_CATALOG');
  insert into public.stores (id, organization_id, name, code) values
    (store_id, org_id, 'Catalog Store', 'TSO_CAT_ONE'),
    (other_store_id, org_id, 'Other Store', 'TSO_CAT_TWO');
  insert into public.registers (id, organization_id, store_id, name, code)
    values (register_id, org_id, store_id, 'Catalog Register', 'TSO_CAT_REG');
  insert into public.pos_devices
    (id, organization_id, store_id, register_id, name, registered_by_employee_id)
    values (device_id, org_id, store_id, register_id, 'Catalog Station', employee_id);
  insert into private.pos_device_credentials (device_id, secret_hash)
    values (device_id, extensions.digest(secret, 'sha256'));
  insert into public.pos_access_policies
    (id, organization_id, store_id, access_mode, created_by_employee_id,
     updated_by_employee_id)
    values (policy_id, org_id, store_id, 'INDIVIDUAL_OPERATOR_PIN',
      employee_id, employee_id);
  insert into public.roles (id, organization_id, name, code)
    values (role_id, org_id, 'Catalog Cashier', 'tso_catalog_cashier');
  insert into public.role_permissions (organization_id, role_id, permission_code)
    select org_id, role_id, code from public.permissions
    where code in ('pos.access', 'sales.create', 'payments.accept');
  insert into public.employee_roles (organization_id, employee_id, role_id)
    values (org_id, employee_id, role_id);
  insert into public.employee_stores (organization_id, employee_id, store_id)
    values (org_id, employee_id, store_id);
  insert into private.employee_pin_credentials (employee_id, pin_hash)
    values (employee_id, extensions.crypt('123456', extensions.gen_salt('bf', 8)));
  insert into public.products (id, organization_id, name, price_minor, track_inventory) values
    (product_id, org_id, 'Catalog Bread', 125, false),
    (other_product_id, org_id, 'Other Product', 999, false);
  insert into public.product_store_settings (organization_id, store_id, product_id) values
    (org_id, store_id, product_id),
    (org_id, other_store_id, other_product_id);
  insert into public.payment_methods (id, organization_id, name, code, payment_type) values
    (method_id, org_id, 'Station Cash', 'TSO_CAT_CASH', 'CASH'),
    (other_method_id, org_id, 'Other Cash', 'TSO_CAT_OTHER', 'CASH');
  insert into public.store_payment_methods (organization_id, store_id, payment_method_id) values
    (org_id, store_id, method_id),
    (org_id, other_store_id, other_method_id);

  unlocked := public.unlock_pos_station_employee_v1(
    org_id, device_id, secret, '1.0.0', employee_id, '123456');
  if unlocked ->> 'ok' <> 'true' then raise exception 'Unlock failed: %', unlocked; end if;
  session_id := (unlocked ->> 'sessionId')::uuid;
  catalog := public.get_pos_station_cash_catalog_v1(
    org_id, device_id, secret, '1.0.0', session_id, 'Bread', 10);
  if catalog ->> 'ok' <> 'true'
    or catalog ->> 'currencyCode' <> 'PHP'
    or catalog ->> 'storeId' <> store_id::text
    or catalog ->> 'operatorSessionId' <> session_id::text
    or jsonb_array_length(catalog -> 'items') <> 1
    or catalog #>> '{items,0,productId}' <> product_id::text
    or (catalog #>> '{items,0,priceMinor}')::bigint <> 125
    or not exists (select 1 from jsonb_array_elements(catalog -> 'cashPaymentMethods') method
      where method ->> 'id' = method_id::text)
    or exists (select 1 from jsonb_array_elements(catalog -> 'cashPaymentMethods') method
      where method ->> 'id' = other_method_id::text) then
    raise exception 'Scoped station catalog failed: %', catalog;
  end if;
  if public.get_pos_station_cash_catalog_v1(
    org_id, device_id, repeat('f', 64), '1.0.0', session_id, '', 50
  ) ->> 'ok' <> 'false' then raise exception 'Wrong device secret read catalog'; end if;
  if public.get_pos_station_cash_catalog_v1(
    '15000000-0000-4000-8000-000000000099', device_id, secret, '1.0.0', session_id, '', 50
  ) ->> 'ok' <> 'false' then raise exception 'Wrong organization read catalog'; end if;
  if public.get_pos_station_cash_catalog_v1(
    org_id, device_id, secret, '1.0.0', session_id, '', 101
  ) ->> 'reason' <> 'INVALID_REQUEST' then raise exception 'Limit bound failed'; end if;
  delete from public.role_permissions permission
    where permission.organization_id = org_id and permission.role_id = role_id
      and permission.permission_code = 'payments.accept';
  if public.get_pos_station_cash_catalog_v1(
    org_id, device_id, secret, '1.0.0', session_id, '', 50
  ) ->> 'reason' <> 'PERMISSION_CHANGED' then
    raise exception 'Permission change did not invalidate catalog access';
  end if;
  insert into public.role_permissions (organization_id, role_id, permission_code)
    values (org_id, role_id, 'payments.accept');
  perform public.end_pos_operator_session_v1(
    org_id, device_id, secret, '1.0.0', session_id, 'LOCK');
  if public.get_pos_station_cash_catalog_v1(
    org_id, device_id, secret, '1.0.0', session_id, '', 50
  ) ->> 'reason' <> 'GRANT_REVOKED' then
    raise exception 'Locked session read catalog';
  end if;
end;
$$;
rollback;
