-- Synthetic fixture loaded inside a transaction held open by the live browser proof.
-- The harness rolls the transaction back after checking the completed sale.
do $$
#variable_conflict use_variable
declare
  org_id uuid := '17000000-0000-4000-8000-000000000001';
  profile_id uuid := '17000000-0000-4000-8000-000000000002';
  employee_id uuid := '17000000-0000-4000-8000-000000000003';
  store_id uuid := '17000000-0000-4000-8000-000000000004';
  register_id uuid := '17000000-0000-4000-8000-000000000005';
  device_id uuid := '17000000-0000-4000-8000-000000000006';
  policy_id uuid := '17000000-0000-4000-8000-000000000007';
  role_id uuid := '17000000-0000-4000-8000-000000000008';
  product_id uuid := '17000000-0000-4000-8000-000000000009';
  method_id uuid := '17000000-0000-4000-8000-000000000010';
  secret text := repeat('e', 64);
begin
  if exists (select 1 from public.organizations where id = org_id) then
    raise exception 'Live proof organization ID already exists';
  end if;
  insert into public.profiles (id, full_name, email)
    values (profile_id, 'Live Proof Cashier', 'tso5-live-proof@example.test');
  insert into public.profiles (id, full_name, email)
    values ('17000000-0000-4000-8000-000000000012',
      'Unprivileged Proof Employee', 'tso5-unprivileged@example.test');
  insert into public.profiles (id, full_name, email)
    values ('17000000-0000-4000-8000-000000000015',
      'Proof Manager', 'tso5-manager@example.test');
  insert into public.organizations (id, name, created_by)
    values (org_id, 'TSO-5 Live Browser Proof', profile_id);
  insert into public.employees (id, organization_id, profile_id, employee_number)
    values (employee_id, org_id, profile_id, 'TSO5_LIVE');
  insert into public.employees (id, organization_id, profile_id, employee_number)
    values ('17000000-0000-4000-8000-000000000013', org_id,
      '17000000-0000-4000-8000-000000000012', 'TSO5_LIMITED');
  insert into public.employees (id, organization_id, profile_id, employee_number)
    values ('17000000-0000-4000-8000-000000000016', org_id,
      '17000000-0000-4000-8000-000000000015', 'TSO5_MANAGER');
  insert into public.stores (id, organization_id, name, code)
    values (store_id, org_id, 'Live Proof Store', 'TSO5_LIVE');
  insert into public.registers (id, organization_id, store_id, name, code)
    values (register_id, org_id, store_id, 'Live Proof Register', 'TSO5_LIVE_REG');
  insert into public.pos_devices
    (id, organization_id, store_id, register_id, name, registered_by_employee_id)
    values (device_id, org_id, store_id, register_id,
      'Live Proof Station', employee_id);
  insert into private.pos_device_credentials (device_id, secret_hash)
    values (device_id, extensions.digest(secret, 'sha256'));
  insert into public.pos_access_policies
    (id, organization_id, store_id, access_mode, created_by_employee_id,
     updated_by_employee_id)
    values (policy_id, org_id, store_id, 'INDIVIDUAL_OPERATOR_PIN',
      employee_id, employee_id);
  insert into public.roles (id, organization_id, name, code)
    values (role_id, org_id, 'Live Proof Cashier', 'tso5_live_cashier');
  insert into public.roles (id, organization_id, name, code)
    values ('17000000-0000-4000-8000-000000000017', org_id,
      'Proof Manager', 'tso5_proof_manager');
  insert into public.role_permissions (organization_id, role_id, permission_code)
    select org_id, role_id, code from public.permissions
    where code in ('pos.access', 'sales.create', 'payments.accept',
      'shifts.open', 'shifts.close', 'receipts.view');
  insert into public.role_permissions (organization_id, role_id, permission_code)
    values (org_id, '17000000-0000-4000-8000-000000000017',
      'approvals.authorize');
  insert into public.employee_roles (organization_id, employee_id, role_id)
    values (org_id, employee_id, role_id);
  insert into public.employee_roles (organization_id, employee_id, role_id)
    values (org_id, '17000000-0000-4000-8000-000000000016',
      '17000000-0000-4000-8000-000000000017');
  insert into public.employee_stores (organization_id, employee_id, store_id)
    values (org_id, employee_id, store_id);
  insert into public.employee_stores (organization_id, employee_id, store_id)
    values (org_id, '17000000-0000-4000-8000-000000000013', store_id);
  insert into public.employee_stores (organization_id, employee_id, store_id)
    values (org_id, '17000000-0000-4000-8000-000000000016', store_id);
  insert into private.employee_pin_credentials (employee_id, pin_hash)
    values (employee_id, extensions.crypt('123456', extensions.gen_salt('bf', 8)));
  insert into private.employee_pin_credentials (employee_id, pin_hash)
    values ('17000000-0000-4000-8000-000000000016',
      extensions.crypt('246810', extensions.gen_salt('bf', 8)));
  insert into public.shifts (organization_id, store_id, register_id,
    opened_by_employee_id) values (org_id, store_id, register_id, employee_id);
  insert into public.products (id, organization_id, name, price_minor, track_inventory)
    values (product_id, org_id, 'Live Proof Bread', 100, true);
  insert into public.product_store_settings (organization_id, store_id, product_id)
    values (org_id, store_id, product_id);
  update public.inventory_levels level set quantity = 10
    where level.organization_id = org_id and level.store_id = store_id
      and level.product_id = product_id;
  insert into public.payment_methods (id, organization_id, name, code, payment_type)
    values (method_id, org_id, 'Live Proof Cash', 'TSO5_LIVE_CASH', 'CASH');
  insert into public.store_payment_methods (organization_id, store_id, payment_method_id)
    values (org_id, store_id, method_id);
end;
$$;
