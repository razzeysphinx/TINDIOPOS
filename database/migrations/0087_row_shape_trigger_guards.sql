-- Split table-dependent trigger branches without changing public writers or history.
begin;
set local search_path = pg_catalog;

create or replace function private.check_pos_financial_child_operator_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
declare parent_store_id uuid; parent_register_id uuid;
begin
  if tg_op = 'UPDATE' and old.operator_session_id is not null
    and new.operator_session_id is distinct from old.operator_session_id then
    raise exception 'Financial operator attribution is immutable.' using errcode = '23514';
  end if;
  if new.operator_session_id is null then return new; end if;

  if tg_table_name not in ('payments', 'receipts') then
    raise exception 'Unexpected financial operator scope trigger.' using errcode = '23514';
  end if;
  select sale.store_id, sale.register_id into parent_store_id, parent_register_id
  from public.sales sale
  where sale.id = new.sale_id and sale.organization_id = new.organization_id;

  if parent_store_id is null or not exists (
    select 1 from public.pos_operator_sessions session_row
    where session_row.id = new.operator_session_id
      and session_row.organization_id = new.organization_id
      and session_row.store_id = parent_store_id
      and session_row.register_id = parent_register_id
  ) then
    raise exception 'Financial operator session scope mismatch.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create function private.check_pos_refund_payment_operator_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
declare parent_store_id uuid; parent_register_id uuid;
begin
  if tg_op = 'UPDATE' and old.operator_session_id is not null
    and new.operator_session_id is distinct from old.operator_session_id then
    raise exception 'Financial operator attribution is immutable.' using errcode = '23514';
  end if;
  if new.operator_session_id is null then return new; end if;

  select refund.store_id, refund.register_id into parent_store_id, parent_register_id
  from public.refunds refund
  where refund.id = new.refund_id and refund.organization_id = new.organization_id;

  if parent_store_id is null or not exists (
    select 1 from public.pos_operator_sessions session_row
    where session_row.id = new.operator_session_id
      and session_row.organization_id = new.organization_id
      and session_row.store_id = parent_store_id
      and session_row.register_id = parent_register_id
  ) then
    raise exception 'Financial operator session scope mismatch.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function private.fence_station_support_cancel_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare kind text; key_id uuid;
begin
  if tg_table_name = 'refund_requests' then kind := 'refund';
  elsif tg_table_name = 'cash_movements' then kind := 'cash-movement';
  else kind := 'receipt-delivery'; end if;
  key_id := new.idempotency_key;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    new.organization_id::text || ':station-support:' || kind || ':' || key_id::text, 0));
  if exists (
    select 1 from private.station_support_cancellations c
    where c.organization_id = new.organization_id and c.operation_kind = kind and c.operation_key = key_id
  ) then
    raise exception 'This original station operation was cancelled.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create function private.fence_station_transfer_cancel_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare kind text; key_id uuid;
begin
  key_id := new.operation_id;
  select case when t.stock_request_id is null then 'transfer-receive' else 'stock-request-receive' end
  into kind from public.stock_transfers t
  where t.id = new.stock_transfer_id and t.organization_id = new.organization_id;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    new.organization_id::text || ':station-support:' || kind || ':' || key_id::text, 0));
  if exists (
    select 1 from private.station_support_cancellations c
    where c.organization_id = new.organization_id and c.operation_kind = kind and c.operation_key = key_id
  ) then
    raise exception 'This original station operation was cancelled.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function private.guard_purchasing_evidence_immutability()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Posted goods-receipt evidence is immutable.' using errcode = '23514';
end;
$$;

create function private.guard_purchase_order_immutability()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status in ('received', 'cancelled') then
    raise exception 'Terminal purchase orders are immutable.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create function private.guard_purchase_order_line_immutability()
returns trigger language plpgsql security definer set search_path = '' as $$
declare parent_status text;
begin
  select purchase_order.status into parent_status
  from public.purchase_orders purchase_order
  where purchase_order.id = old.purchase_order_id and purchase_order.organization_id = old.organization_id;
  if parent_status in ('received', 'cancelled') then
    raise exception 'Terminal purchase-order lines are immutable.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- New private triggers inherit their predecessor's owner and effective EXECUTE ACL,
-- including installations with customized default function privileges.
do $privileges$
declare mapping record; permission record; owner_name name; source_oid oid; target_oid oid;
begin
  for mapping in select * from (values
    ('private.check_pos_refund_payment_operator_scope()', 'private.check_pos_financial_child_operator_scope()'),
    ('private.fence_station_transfer_cancel_v1()', 'private.fence_station_support_cancel_v1()'),
    ('private.guard_purchase_order_immutability()', 'private.guard_purchasing_evidence_immutability()'),
    ('private.guard_purchase_order_line_immutability()', 'private.guard_purchasing_evidence_immutability()')
  ) functions(target_signature, source_signature) loop
    source_oid := mapping.source_signature::regprocedure;
    target_oid := mapping.target_signature::regprocedure;
    select role.rolname into owner_name from pg_proc p join pg_roles role on role.oid = p.proowner where p.oid = source_oid;
    execute format('alter function %s owner to %I', target_oid::regprocedure, owner_name);
    for permission in
      select distinct acl.grantee from pg_proc p,
        lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl where p.oid = target_oid
    loop
      execute format('revoke all on function %s from %s', target_oid::regprocedure,
        case when permission.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(permission.grantee)) end);
    end loop;
    for permission in
      select acl.grantee, acl.is_grantable from pg_proc p,
        lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
      where p.oid = source_oid and acl.privilege_type = 'EXECUTE'
    loop
      execute format('grant execute on function %s to %s%s', target_oid::regprocedure,
        case when permission.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(permission.grantee)) end,
        case when permission.is_grantable then ' with grant option' else '' end);
    end loop;
  end loop;
end;
$privileges$;

-- Retain trigger events, filters, arguments and enabled/replica/always state.
do $bindings$
declare mapping record; binding record; definition text;
begin
  for mapping in select * from (values
    ('public.refund_payments', 'check_refund_payments_operator_scope', 'private.check_pos_financial_child_operator_scope()', 'private.check_pos_refund_payment_operator_scope()'),
    ('public.stock_transfer_receipts', 'station_support_cancel_fence', 'private.fence_station_support_cancel_v1()', 'private.fence_station_transfer_cancel_v1()'),
    ('public.purchase_orders', 'purchase_orders_guard_terminal', 'private.guard_purchasing_evidence_immutability()', 'private.guard_purchase_order_immutability()'),
    ('public.purchase_order_lines', 'purchase_order_lines_guard_terminal', 'private.guard_purchasing_evidence_immutability()', 'private.guard_purchase_order_line_immutability()')
  ) triggers(relation_name, trigger_name, source_signature, target_signature) loop
    select t.oid,t.tgenabled,pg_get_triggerdef(t.oid) as definition into strict binding
    from pg_trigger t where t.tgrelid=mapping.relation_name::regclass
      and t.tgname=mapping.trigger_name and t.tgfoid=mapping.source_signature::regprocedure
      and not t.tgisinternal and t.tgconstraint=0;
    definition := replace(binding.definition, 'CREATE TRIGGER ', 'CREATE OR REPLACE TRIGGER ');
    definition := replace(definition,
      'EXECUTE FUNCTION ' || left(mapping.source_signature, -1),
      'EXECUTE FUNCTION ' || left(mapping.target_signature, -1));
    execute definition;
    if not exists (select 1 from pg_trigger t where t.oid=binding.oid
      and t.tgfoid=mapping.target_signature::regprocedure) then
      raise exception 'Trigger guard rebinding did not match the expected function.' using errcode = '23514';
    end if;
    execute format('alter table %s %s trigger %I', mapping.relation_name::regclass,
      case binding.tgenabled when 'D' then 'disable' when 'A' then 'enable always'
        when 'R' then 'enable replica' else 'enable' end, mapping.trigger_name);
  end loop;
end;
$bindings$;

commit;
