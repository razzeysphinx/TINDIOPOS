-- Run on an isolated Neon branch after the canonical installer through 0022.
-- This exercises the old account-linked employee RPC path and rolls back all
-- fixtures. The provider adapter currently resolves identity_links using the
-- historical 'supabase' provider label even when auth.user_id() is Neon-owned.
begin;

insert into public.profiles (id, full_name, email)
values ('00000000-0000-4000-8000-000000000101', 'TSO RPC Employee', 'tso-rpc@example.test');
insert into public.organizations (id, name, created_by)
values ('00000000-0000-4000-8000-000000000201', 'TSO RPC Org',
  '00000000-0000-4000-8000-000000000101');
insert into public.employees (id, organization_id, profile_id, employee_number)
values ('00000000-0000-4000-8000-000000000301',
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000101', 'TSO_RPC_1');
insert into public.stores (id, organization_id, name, code)
values ('00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000201', 'TSO RPC Store', 'TSO_RPC_STORE');
insert into public.registers (id, organization_id, store_id, name, code)
values ('00000000-0000-4000-8000-000000000501',
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000401', 'TSO RPC Register', 'TSO_RPC_REG');
insert into private.identity_links (provider, provider_subject, profile_id)
values ('supabase', '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000101');
insert into public.roles (id, organization_id, name, code)
values ('00000000-0000-4000-8000-000000000e01',
  '00000000-0000-4000-8000-000000000201', 'TSO RPC Manager', 'tso_rpc_manager');
insert into public.employee_roles (organization_id, employee_id, role_id)
values ('00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000301',
  '00000000-0000-4000-8000-000000000e01');
insert into public.employee_stores (organization_id, employee_id, store_id)
values ('00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000301',
  '00000000-0000-4000-8000-000000000401');
insert into public.role_permissions (organization_id, role_id, permission_code)
select '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000e01', code
from public.permissions
where code in ('shifts.open', 'shifts.close', 'pos.access', 'sales.create',
  'sales.refund', 'payments.accept');
insert into public.products (id, organization_id, name, price_minor, track_inventory)
values ('00000000-0000-4000-8000-000000000f01',
  '00000000-0000-4000-8000-000000000201', 'TSO RPC Item', 100, false);
insert into public.product_store_settings (organization_id, store_id, product_id)
values ('00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000f01');
insert into public.payment_methods (id, organization_id, name, code, payment_type)
values ('00000000-0000-4000-8000-000000000c01',
  '00000000-0000-4000-8000-000000000201', 'TSO RPC Cash', 'TSO_RPC_CASH', 'CASH');
insert into public.store_payment_methods (organization_id, store_id, payment_method_id)
values ('00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000c01');

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000000101","role":"authenticated"}', true);
do $$
begin
  if private.current_employee_id('00000000-0000-4000-8000-000000000201')
      is distinct from '00000000-0000-4000-8000-000000000301'::uuid
    or not private.has_permission('00000000-0000-4000-8000-000000000201', 'shifts.open') then
    raise exception 'Legacy identity or permission resolution failed.';
  end if;
end;
$$;

create temporary table tso_opened on commit drop as
select * from public.open_register_shift(
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000501', 0, 'TSO RPC open');
create temporary table tso_checkout on commit drop as
select * from public.checkout_cash_sale(
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000501', 100,
  '00000000-0000-4000-8000-000000000a11',
  '[{"product_id":"00000000-0000-4000-8000-000000000f01","quantity":1}]'::jsonb);
create temporary table tso_checkout_replay on commit drop as
select * from public.checkout_cash_sale(
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000501', 100,
  '00000000-0000-4000-8000-000000000a11',
  '[{"product_id":"00000000-0000-4000-8000-000000000f01","quantity":1}]'::jsonb);
create temporary table tso_refund on commit drop as
select * from public.refund_sale(
  '00000000-0000-4000-8000-000000000201',
  (select sale_id from tso_checkout),
  '00000000-0000-4000-8000-000000000c01',
  '00000000-0000-4000-8000-000000000a12',
  'TSO RPC refund', null,
  jsonb_build_array(jsonb_build_object(
    'sale_item_id', (select id from public.sale_items
      where sale_id = (select sale_id from tso_checkout) limit 1),
    'quantity', 1)), null);
create temporary table tso_refund_replay on commit drop as
select * from public.refund_sale(
  '00000000-0000-4000-8000-000000000201',
  (select sale_id from tso_checkout),
  '00000000-0000-4000-8000-000000000c01',
  '00000000-0000-4000-8000-000000000a12',
  'TSO RPC refund', null,
  jsonb_build_array(jsonb_build_object(
    'sale_item_id', (select id from public.sale_items
      where sale_id = (select sale_id from tso_checkout) limit 1),
    'quantity', 1)), null);
create temporary table tso_closed on commit drop as
select * from public.close_register_shift(
  '00000000-0000-4000-8000-000000000201',
  (select shift_id from tso_opened), 0, 'TSO RPC close');

do $$
begin
  if (select count(*) from public.shifts
      where status = 'closed' and opening_operator_session_id is null
        and closing_operator_session_id is null) <> 1
    or (select count(*) from public.sales where operator_session_id is null) <> 1
    or (select count(*) from public.payments where operator_session_id is null) <> 1
    or (select count(*) from public.receipts where operator_session_id is null) <> 1
    or (select count(*) from public.refunds where operator_session_id is null) <> 1
    or (select count(*) from public.refund_payments where operator_session_id is null) <> 1
    or (select count(*) from tso_checkout where total_minor = 100 and not was_replayed) <> 1
    or (select count(*) from tso_checkout_replay
        where sale_id = (select sale_id from tso_checkout) and was_replayed) <> 1
    or (select count(*) from tso_refund where total_minor = 100 and not was_replayed) <> 1
    or (select count(*) from tso_refund_replay
        where refund_id = (select refund_id from tso_refund) and was_replayed) <> 1
    or (select count(*) from tso_closed
        where shift_id = (select shift_id from tso_opened)
          and expected_cash_minor = 0 and counted_cash_minor = 0
          and difference_minor = 0) <> 1 then
    raise exception 'Legacy TSO-2 RPC compatibility failed.';
  end if;
end;
$$;

select 'TSO-2 legacy RPC probe passed' as result;
rollback;
