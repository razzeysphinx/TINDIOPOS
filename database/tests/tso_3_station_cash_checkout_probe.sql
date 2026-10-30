-- Run after 0030 on an isolated branch. TX999 removes all financial fixtures.
do $$
#variable_conflict use_variable
declare
  org_id uuid := '13000000-0000-4000-8000-000000000001';
  profile_id uuid := '13000000-0000-4000-8000-000000000002';
  employee_id uuid := '13000000-0000-4000-8000-000000000003';
  store_id uuid := '13000000-0000-4000-8000-000000000004';
  register_id uuid := '13000000-0000-4000-8000-000000000005';
  device_id uuid := '13000000-0000-4000-8000-000000000006';
  policy_id uuid := '13000000-0000-4000-8000-000000000007';
  role_id uuid := '13000000-0000-4000-8000-000000000008';
  shared_profile_id uuid := '13000000-0000-4000-8000-000000000009';
  product_id uuid := '13000000-0000-4000-8000-000000000010';
  method_id uuid := '13000000-0000-4000-8000-000000000011';
  first_key uuid := '13000000-0000-4000-8000-000000000012';
  second_key uuid := '13000000-0000-4000-8000-000000000013';
  third_key uuid := '13000000-0000-4000-8000-000000000014';
  composite_id uuid := '13000000-0000-4000-8000-000000000015';
  secret text := repeat('e', 64);
  items jsonb;
  unlocked jsonb;
  first_sale jsonb;
  replay jsonb;
  shared_sale jsonb;
  individual_session uuid;
  shared_session uuid;
  first_receipt uuid;
  shared_receipt uuid;
  receipt_detail jsonb;
  failure_context text;
begin
  if not has_function_privilege('tindio_station_api',
    'public.checkout_pos_station_cash_v1(uuid,uuid,uuid,uuid,text,text,uuid,uuid,jsonb,uuid,bigint)',
    'EXECUTE')
    or has_function_privilege('tindio_anon',
      'public.checkout_pos_station_cash_v1(uuid,uuid,uuid,uuid,text,text,uuid,uuid,jsonb,uuid,bigint)',
      'EXECUTE')
    or has_table_privilege('tindio_station_api', 'public.sales', 'INSERT') then
    raise exception 'Station checkout role boundary is unsafe.';
  end if;
  if not has_function_privilege('tindio_station_api',
    'public.get_pos_station_receipt_detail_v1(uuid,uuid,text,text,uuid,uuid)',
    'EXECUTE')
    or has_function_privilege('tindio_anon',
      'public.get_pos_station_receipt_detail_v1(uuid,uuid,text,text,uuid,uuid)',
      'EXECUTE') then
    raise exception 'Station receipt role boundary is unsafe.';
  end if;
  begin
    insert into public.profiles (id, full_name, email)
      values (profile_id, 'TSO Cashier', 'tso-cash-checkout@example.test');
    insert into public.organizations (id, name, created_by)
      values (org_id, 'TSO Cash Checkout', profile_id);
    insert into public.employees (id, organization_id, profile_id, employee_number)
      values (employee_id, org_id, profile_id, 'TSO_CASH');
    insert into public.stores (id, organization_id, name, code)
      values (store_id, org_id, 'TSO Cash Store', 'TSO_CASH_STORE');
    insert into public.registers (id, organization_id, store_id, name, code)
      values (register_id, org_id, store_id, 'TSO Cash Register', 'TSO_CASH_REG');
    insert into public.pos_devices
      (id, organization_id, store_id, register_id, name, registered_by_employee_id)
      values (device_id, org_id, store_id, register_id, 'TSO Cash Station', employee_id);
    insert into private.pos_device_credentials (device_id, secret_hash)
      values (device_id, extensions.digest(secret, 'sha256'));
    insert into public.pos_access_policies
      (id, organization_id, store_id, access_mode, created_by_employee_id,
       updated_by_employee_id)
      values (policy_id, org_id, store_id, 'INDIVIDUAL_OPERATOR_PIN',
        employee_id, employee_id);
    insert into public.roles (id, organization_id, name, code)
      values (role_id, org_id, 'TSO Cashier Role', 'tso_cashier_role');
    insert into public.role_permissions (organization_id, role_id, permission_code)
      select org_id, role_id, code from public.permissions
      where code in ('pos.access', 'sales.create', 'payments.accept',
        'reports.view', 'receipts.view', 'shifts.open',
        'approvals.authorize');
    insert into public.employee_roles (organization_id, employee_id, role_id)
      values (org_id, employee_id, role_id);
    insert into public.employee_stores (organization_id, employee_id, store_id)
      values (org_id, employee_id, store_id);
    insert into private.employee_pin_credentials (employee_id, pin_hash)
      values (employee_id, extensions.crypt('123456', extensions.gen_salt('bf', 8)));
    insert into public.shifts (organization_id, store_id, register_id,
      opened_by_employee_id) values (org_id, store_id, register_id, employee_id);
    insert into public.products (id, organization_id, name, price_minor, track_inventory)
      values (product_id, org_id, 'TSO Tracked Item', 100, true);
    insert into public.product_store_settings (organization_id, store_id, product_id)
      values (org_id, store_id, product_id);
    update public.inventory_levels level set quantity = 10
      where level.organization_id = org_id and level.store_id = store_id
        and level.product_id = product_id;
    insert into public.payment_methods (id, organization_id, name, code, payment_type)
      values (method_id, org_id, 'TSO Cash', 'TSO_CASH', 'CASH');
    insert into public.store_payment_methods (organization_id, store_id, payment_method_id)
      values (org_id, store_id, method_id);
    items := jsonb_build_array(jsonb_build_object(
      'product_id', product_id, 'variant_id', null, 'quantity', 2));

    unlocked := public.unlock_pos_station_employee_v1(
      org_id, device_id, secret, '1.0.0', employee_id, '123456');
    individual_session := (unlocked ->> 'sessionId')::uuid;
    if unlocked ->> 'ok' <> 'true' then
      raise exception 'Individual unlock failed: %', unlocked;
    end if;
    first_sale := public.checkout_pos_station_cash_v1(
      org_id, store_id, register_id, device_id, secret, '1.0.0',
      individual_session, first_key, items, method_id, 250);
    if first_sale ->> 'ok' <> 'true'
      or first_sale ->> 'employeeId' <> employee_id::text
      or first_sale ->> 'operatorKind' <> 'INDIVIDUAL_OPERATOR'
      or (first_sale ->> 'totalMinor')::bigint <> 200
      or (first_sale ->> 'changeMinor')::bigint <> 50 then
      raise exception 'Individual checkout failed: %', first_sale;
    end if;
    replay := public.checkout_pos_station_cash_v1(
      org_id, store_id, register_id, device_id, secret, '1.0.0',
      individual_session, first_key, items, method_id, 250);
    if replay ->> 'wasReplayed' <> 'true'
      or (replay ->> 'saleId') <> (first_sale ->> 'saleId') then
      raise exception 'Station checkout replay failed: %', replay;
    end if;
    if (select level.quantity from public.inventory_levels level
      where level.organization_id = org_id and level.store_id = store_id
        and level.product_id = product_id) <> 8
      or not exists (select 1 from public.inventory_movements movement
        where movement.source_id = (first_sale ->> 'saleId')::uuid
          and movement.actor_employee_id = employee_id
          and movement.operator_session_id = individual_session) then
      raise exception 'Individual stock attribution failed.';
    end if;
    select receipt.id into first_receipt from public.receipts receipt
      where receipt.sale_id = (first_sale ->> 'saleId')::uuid;
    if first_sale ->> 'receiptId' <> first_receipt::text then
      raise exception 'Individual checkout returned the wrong receipt ID.';
    end if;
    receipt_detail := public.get_pos_station_receipt_detail_v1(
      org_id, device_id, secret, '1.0.0', individual_session, first_receipt);
    if receipt_detail ->> 'ok' <> 'true'
      or receipt_detail #>> '{detail,sale,cashierName}' <> 'TSO Cashier'
      or receipt_detail #>> '{detail,receipt,id}' <> first_receipt::text then
      raise exception 'Individual station receipt read failed: %', receipt_detail;
    end if;
    begin
      update public.products set price_minor = 300 where id = product_id;
      perform public.checkout_pos_station_cash_v1(
        org_id, store_id, register_id, device_id, secret, '1.0.0',
        individual_session, third_key, items, method_id, 250);
      raise exception 'Checkout ignored the current product price.';
    exception when check_violation then null;
    end;
    begin
      perform public.checkout_pos_station_cash_v1(
        org_id, store_id, register_id, device_id, secret, '1.0.0',
        individual_session, third_key, items, method_id, 1);
      raise exception 'Checkout accepted insufficient cash.';
    exception when check_violation then null;
    end;
    begin
      update public.shifts shift set status = 'closed'
        where shift.organization_id = org_id and shift.register_id = register_id;
      perform public.checkout_pos_station_cash_v1(
        org_id, store_id, register_id, device_id, secret, '1.0.0',
        individual_session, third_key, items, method_id, 250);
      raise exception 'Checkout accepted a closed shift.';
    exception when check_violation then null;
    end;
    perform public.end_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', individual_session, 'LOCK');

    insert into public.pos_shared_permission_profiles
      (id, organization_id, name, permission_codes,
       created_by_employee_id, updated_by_employee_id)
      values (shared_profile_id, org_id, 'Shared Cash',
        array['pos.access', 'sales.create', 'payments.accept', 'receipts.view'],
        employee_id, employee_id);
    update public.pos_access_policies set
      access_mode = 'SHARED_LOCATION_PIN', shared_permission_profile_id = shared_profile_id,
      allow_shared_drawer_sales = false, policy_version = 2
      where id = policy_id;
    insert into private.pos_shared_pin_credentials
      (organization_id, store_id, pin_hash, rotated_by_employee_id)
      values (org_id, store_id,
        extensions.crypt('654321', extensions.gen_salt('bf', 8)), employee_id);
    unlocked := public.unlock_pos_station_shared_v1(
      org_id, device_id, secret, '1.0.0', '654321');
    shared_session := (unlocked ->> 'sessionId')::uuid;
    if unlocked ->> 'ok' <> 'true' then
      raise exception 'Shared unlock failed: %', unlocked;
    end if;
    if public.checkout_pos_station_cash_v1(
      org_id, store_id, register_id, device_id, secret, '1.0.0',
      shared_session, second_key,
      jsonb_build_array(jsonb_build_object(
        'product_id', product_id, 'variant_id', null, 'quantity', 1)),
      method_id, 100) ->> 'reason' <> 'OPERATOR_UNAUTHORIZED' then
      raise exception 'Disabled shared drawer allowed a sale.';
    end if;
    perform public.end_pos_operator_session_v1(
      org_id, device_id, secret, '1.0.0', shared_session, 'LOCK');
    update public.pos_access_policies set
      allow_shared_drawer_sales = true, policy_version = 3
      where id = policy_id;
    unlocked := public.unlock_pos_station_shared_v1(
      org_id, device_id, secret, '1.0.0', '654321');
    shared_session := (unlocked ->> 'sessionId')::uuid;
    if unlocked ->> 'ok' <> 'true' then
      raise exception 'Shared unlock after drawer enable failed: %', unlocked;
    end if;
    begin
      delete from public.role_permissions permission
        where permission.organization_id = org_id
          and permission.role_id = role_id
          and permission.permission_code = 'approvals.authorize';
      perform public.checkout_pos_station_cash_v1(
        org_id, store_id, register_id, device_id, secret, '1.0.0',
        shared_session, third_key, items, method_id, 250);
      raise exception 'Shared sale accepted a nonmanager shift custodian.';
    exception when check_violation then null;
    end;
    shared_sale := public.checkout_pos_station_cash_v1(
      org_id, store_id, register_id, device_id, secret, '1.0.0',
      shared_session, second_key,
      jsonb_build_array(jsonb_build_object(
        'product_id', product_id, 'variant_id', null, 'quantity', 1)),
      method_id, 100);
    if shared_sale ->> 'ok' <> 'true'
      or shared_sale -> 'employeeId' <> 'null'::jsonb
      or shared_sale ->> 'operatorKind' <> 'SHARED_LOCATION_OPERATOR'
      or (shared_sale ->> 'totalMinor')::bigint <> 100
      or not exists (select 1 from public.sales sale
        where sale.id = (shared_sale ->> 'saleId')::uuid
          and sale.cashier_employee_id is null
          and sale.operator_session_id = shared_session
          and sale.shift_id in (select shift.id from public.shifts shift
            where shift.opened_by_employee_id = employee_id))
      or not exists (select 1 from public.inventory_movements movement
        where movement.source_id = (shared_sale ->> 'saleId')::uuid
          and movement.actor_employee_id is null
          and movement.operator_session_id = shared_session)
      or not exists (select 1 from public.payments payment
        where payment.sale_id = (shared_sale ->> 'saleId')::uuid
          and payment.operator_session_id = shared_session)
      or not exists (select 1 from public.receipts receipt
        where receipt.sale_id = (shared_sale ->> 'saleId')::uuid
          and receipt.operator_session_id = shared_session) then
      raise exception 'Shared checkout attribution failed: %', shared_sale;
    end if;
    if (select level.quantity from public.inventory_levels level
      where level.organization_id = org_id and level.store_id = store_id
        and level.product_id = product_id) <> 7 then
      raise exception 'Shared stock decrement failed.';
    end if;
    select receipt.id into shared_receipt from public.receipts receipt
      where receipt.sale_id = (shared_sale ->> 'saleId')::uuid;
    if shared_sale ->> 'receiptId' <> shared_receipt::text then
      raise exception 'Shared checkout returned the wrong receipt ID.';
    end if;
    receipt_detail := public.get_pos_station_receipt_detail_v1(
      org_id, device_id, secret, '1.0.0', shared_session, shared_receipt);
    if receipt_detail ->> 'ok' <> 'true'
      or receipt_detail #>> '{detail,sale,cashierName}' <> 'Shared location'
      or receipt_detail #>> '{detail,receipt,id}' <> shared_receipt::text
      or receipt_detail -> 'employeeId' <> 'null'::jsonb then
      raise exception 'Shared station receipt read failed: %', receipt_detail;
    end if;
    if public.get_pos_station_receipt_detail_v1(
      org_id, device_id, secret, '1.0.0', shared_session, first_receipt)
      ->> 'reason' <> 'OPERATOR_UNAUTHORIZED' then
      raise exception 'Shared session read another operator receipt.';
    end if;
    if public.get_pos_station_receipt_detail_v1(
      org_id, device_id, repeat('f', 64), '1.0.0', shared_session, shared_receipt)
      ->> 'reason' <> 'STATION_BINDING_INVALID' then
      raise exception 'Wrong device secret read a station receipt.';
    end if;
    insert into public.products
      (id, organization_id, name, price_minor, track_inventory, is_composite)
      values (composite_id, org_id, 'TSO Composite', 150, true, true);
    insert into public.product_store_settings (organization_id, store_id, product_id)
      values (org_id, store_id, composite_id);
    insert into public.product_components
      (organization_id, product_id, component_product_id, quantity_per_composite)
      values (org_id, composite_id, product_id, 2);
    replay := public.checkout_pos_station_cash_v1(
      org_id, store_id, register_id, device_id, secret, '1.0.0',
      shared_session, third_key,
      jsonb_build_array(jsonb_build_object(
        'product_id', composite_id, 'variant_id', null, 'quantity', 1)),
      method_id, 200);
    if replay ->> 'ok' <> 'true'
      or (replay ->> 'totalMinor')::bigint <> 150
      or (select level.quantity from public.inventory_levels level
        where level.organization_id = org_id and level.store_id = store_id
          and level.product_id = product_id) <> 5
      or not exists (select 1 from public.inventory_movements movement
        where movement.source_id = (replay ->> 'saleId')::uuid
          and movement.source_type = 'composite_sale'
          and movement.product_id = product_id
          and movement.quantity_delta = -2
          and movement.actor_employee_id is null
          and movement.operator_session_id = shared_session) then
      raise exception 'Shared composite stock attribution failed: %', replay;
    end if;
    if public.checkout_pos_station_cash_v1(
      org_id, store_id, register_id, device_id, repeat('f', 64), '1.0.0',
      shared_session, third_key, items, method_id, 250) ->> 'reason'
      <> 'STATION_BINDING_INVALID' then
      raise exception 'Wrong station secret was accepted for checkout.';
    end if;
    if public.checkout_pos_station_cash_v1(
      org_id, store_id, '13000000-0000-4000-8000-000000000099',
      device_id, secret, '1.0.0', shared_session, third_key,
      items, method_id, 250) ->> 'reason' <> 'STATION_BINDING_INVALID' then
      raise exception 'Wrong register was accepted for checkout.';
    end if;
    begin
      perform public.checkout_pos_station_cash_v1(
        org_id, store_id, register_id, device_id, secret, '1.0.0',
        shared_session, first_key, items, method_id, 250);
      raise exception 'Another operator reused an idempotency key.';
    exception when unique_violation then null;
    end;
    update public.pos_shared_permission_profiles set
      permission_codes = array['pos.access', 'sales.create'], version = 2
      where id = shared_profile_id;
    if public.checkout_pos_station_cash_v1(
      org_id, store_id, register_id, device_id, secret, '1.0.0',
      shared_session, third_key, items, method_id, 250) ->> 'reason'
      <> 'PERMISSION_CHANGED' then
      raise exception 'Permission change did not invalidate checkout.';
    end if;
    update public.pos_access_policies set
      allow_shared_drawer_sales = false, policy_version = 4
      where id = policy_id;
    if public.checkout_pos_station_cash_v1(
      org_id, store_id, register_id, device_id, secret, '1.0.0',
      shared_session, third_key, items, method_id, 250) ->> 'reason'
      <> 'POLICY_CHANGED' then
      raise exception 'Policy change did not invalidate checkout.';
    end if;

    -- Report and account receipt access need a real Neon Auth JWT. The direct
    -- SQL owner connection cannot emulate auth.user_id() from pg_session_jwt.

    raise exception 'Rollback station cash checkout probe.' using errcode = 'TX999';
  exception when sqlstate 'TX999' then null;
  end;
exception when others then
  get stacked diagnostics failure_context = PG_EXCEPTION_CONTEXT;
  raise exception 'Station checkout probe failed: % / %', SQLERRM, failure_context;
end;
$$;
