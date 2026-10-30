-- Run after 0027 on an isolated branch. The inner TX999 exception rolls back
-- every fixture while preserving failed assertions.
do $$
declare
  org_id uuid := '12000000-0000-4000-8000-000000000001';
  profile_id uuid := '12000000-0000-4000-8000-000000000002';
  employee_id uuid := '12000000-0000-4000-8000-000000000003';
  store_id uuid := '12000000-0000-4000-8000-000000000004';
  register_id uuid := '12000000-0000-4000-8000-000000000005';
  device_id uuid := '12000000-0000-4000-8000-000000000006';
  policy_id uuid := '12000000-0000-4000-8000-000000000007';
  session_id uuid := '12000000-0000-4000-8000-000000000008';
  other_session_id uuid := '12000000-0000-4000-8000-000000000009';
  sale_id uuid := '12000000-0000-4000-8000-000000000010';
  legacy_sale_id uuid := '12000000-0000-4000-8000-000000000012';
  payment_method_id uuid;
  payment_id uuid;
  receipt_id uuid;
begin
  begin
    insert into public.profiles (id, full_name, email)
      values (profile_id, 'TSO Sale Cashier', 'tso-sale@example.test');
    insert into public.organizations (id, name, created_by)
      values (org_id, 'TSO Sale Org', profile_id);
    insert into public.employees (id, organization_id, profile_id, employee_number)
      values (employee_id, org_id, profile_id, 'TSO_SALE');
    insert into public.stores (id, organization_id, name, code)
      values (store_id, org_id, 'TSO Sale Store', 'TSO_SALE_STORE');
    insert into public.registers (id, organization_id, store_id, name, code)
      values (register_id, org_id, store_id, 'TSO Sale Register', 'TSO_SALE_REG');
    insert into public.pos_devices
      (id, organization_id, store_id, register_id, name, registered_by_employee_id)
      values (device_id, org_id, store_id, register_id, 'TSO Sale Station', employee_id);
    insert into public.pos_access_policies
      (id, organization_id, store_id, access_mode, created_by_employee_id, updated_by_employee_id)
      values (policy_id, org_id, store_id, 'INDIVIDUAL_OPERATOR_PIN', employee_id, employee_id);
    insert into public.pos_operator_sessions
      (id, organization_id, device_id, store_id, register_id, operator_kind,
       employee_id, access_policy_id, access_policy_version,
       permission_version, verification_method, expires_at)
      values
      (session_id, org_id, device_id, store_id, register_id,
       'INDIVIDUAL_OPERATOR', employee_id, policy_id, 1, 1,
       'ONLINE_PIN', now() + interval '1 hour'),
      (other_session_id, org_id, device_id, store_id, register_id,
       'INDIVIDUAL_OPERATOR', employee_id, policy_id, 1, 1,
       'ONLINE_PIN', now() + interval '1 hour');
    insert into public.shifts
      (organization_id, store_id, register_id, opened_by_employee_id)
      values (org_id, store_id, register_id, employee_id);
    insert into public.sales
      (id, organization_id, store_id, register_id, cashier_employee_id,
       currency_code, organization_name_snapshot, store_name_snapshot,
       register_name_snapshot, cashier_name_snapshot, operator_session_id)
      values (sale_id, org_id, store_id, register_id, employee_id,
        'PHP', 'TSO Sale Org', 'TSO Sale Store', 'TSO Sale Register',
        'Client supplied name', session_id);
    if not exists (select 1 from public.sales sale
      where sale.id = sale_id and sale.operator_session_id = session_id
        and sale.operator_kind = 'INDIVIDUAL_OPERATOR'
        and sale.operator_label_snapshot = 'TSO Sale Cashier'
        and sale.cashier_name_snapshot = 'TSO Sale Cashier') then
      raise exception 'Individual sale operator identity was not derived.';
    end if;
    insert into public.sales
      (id, organization_id, store_id, register_id, cashier_employee_id,
       currency_code, organization_name_snapshot, store_name_snapshot,
       register_name_snapshot, cashier_name_snapshot)
      values (legacy_sale_id, org_id, store_id, register_id, employee_id,
        'PHP', 'TSO Sale Org', 'TSO Sale Store', 'TSO Sale Register',
        'Legacy Cashier');
    if not exists (select 1 from public.sales sale where sale.id = legacy_sale_id
      and sale.operator_session_id is null and sale.operator_kind is null
      and sale.cashier_name_snapshot = 'Legacy Cashier') then
      raise exception 'Account-linked sale compatibility changed.';
    end if;

    begin
      update public.sales set operator_session_id = other_session_id where id = sale_id;
      raise exception 'Sale operator attribution was mutable.';
    exception when check_violation then null;
    end;

    select id into payment_method_id from public.payment_methods
      where organization_id = org_id and code = 'CASH';
    if payment_method_id is null then
      raise exception 'Seeded cash payment method is unavailable.';
    end if;
    insert into public.payments
      (organization_id, sale_id, amount_minor, amount_tendered_minor,
       change_given_minor, payment_method_id, payment_method_name_snapshot,
       payment_method_code_snapshot, payment_method_type_snapshot)
      values (org_id, sale_id, 100, 100, 0, payment_method_id,
        'Cash', 'CASH', 'CASH') returning id into payment_id;
    if (select operator_session_id from public.payments where id = payment_id)
      is distinct from session_id then
      raise exception 'Payment did not inherit sale operator session.';
    end if;
    begin
      insert into public.payments
        (organization_id, sale_id, amount_minor, amount_tendered_minor,
         change_given_minor, payment_method_id, payment_method_name_snapshot,
         payment_method_code_snapshot, payment_method_type_snapshot,
         operator_session_id)
        values (org_id, sale_id, 100, 100, 0, payment_method_id,
          'Cash', 'CASH', 'CASH', other_session_id);
      raise exception 'Mismatched payment session was accepted.';
    exception when check_violation then null;
    end;

    insert into public.receipts (organization_id, sale_id, receipt_number)
      values (org_id, sale_id, 1) returning id into receipt_id;
    if (select operator_session_id from public.receipts where id = receipt_id)
      is distinct from session_id then
      raise exception 'Receipt did not inherit sale operator session.';
    end if;
    begin
      update public.receipts set operator_session_id = other_session_id
        where id = receipt_id;
      raise exception 'Receipt operator session was mutable.';
    exception when check_violation then null;
    end;

    raise exception 'Rollback sale attribution probe.' using errcode = 'TX999';
  exception when sqlstate 'TX999' then null;
  end;
end;
$$;
