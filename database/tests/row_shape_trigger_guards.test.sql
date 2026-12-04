begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select is((select count(*)::integer from pg_trigger t join pg_class c on c.oid=t.tgrelid
  join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and not t.tgisinternal
  and t.tgname in ('check_payments_operator_scope','check_receipts_operator_scope','check_refund_payments_operator_scope',
    'station_support_cancel_fence','goods_receipts_guard_immutable','goods_receipt_lines_guard_immutable',
    'purchase_orders_guard_terminal','purchase_order_lines_guard_terminal')),11,
  'all eleven canonical guard trigger bindings remain present');

select is((
  select count(*)::integer from pg_trigger t join pg_class c on c.oid=t.tgrelid
  join pg_namespace n on n.oid=c.relnamespace join pg_proc target on target.oid=t.tgfoid
  join pg_proc source on source.oid=(case
    when t.tgname like 'check_%operator_scope' then 'private.check_pos_financial_child_operator_scope()'
    when t.tgname='station_support_cancel_fence' then 'private.fence_station_support_cancel_v1()'
    else 'private.guard_purchasing_evidence_immutability()' end)::regprocedure
  where n.nspname='public' and not t.tgisinternal
    and t.tgname in ('check_payments_operator_scope','check_receipts_operator_scope','check_refund_payments_operator_scope',
      'station_support_cancel_fence','goods_receipts_guard_immutable','goods_receipt_lines_guard_immutable',
      'purchase_orders_guard_terminal','purchase_order_lines_guard_terminal')
    and (target.proowner<>source.proowner or not target.prosecdef
      or target.proconfig is distinct from source.proconfig
      or (select jsonb_agg(jsonb_build_array(a.grantee,a.privilege_type,a.is_grantable) order by a.grantee,a.privilege_type,a.is_grantable)
        from aclexplode(coalesce(target.proacl,acldefault('f',target.proowner))) a)
        is distinct from
        (select jsonb_agg(jsonb_build_array(a.grantee,a.privilege_type,a.is_grantable) order by a.grantee,a.privilege_type,a.is_grantable)
        from aclexplode(coalesce(source.proacl,acldefault('f',source.proowner))) a))
),0,'guard functions retain predecessor owners, security settings and effective permissions');

-- Exercise the production trigger functions on minimal temporary row shapes.
-- Canonical public parent rows retain real session/store/organization bindings.
insert into auth.users(id,email,raw_user_meta_data)
values ('87878787-8787-4878-8787-878787878787','trigger-guards@tindio.test','{"full_name":"Trigger guard owner"}');
set local request.jwt.claim.sub = '87878787-8787-4878-8787-878787878787';
create temporary table guard_context(
  organization_id uuid,store_id uuid,register_id uuid,employee_id uuid,policy_id uuid,
  device_id uuid default gen_random_uuid(),session_id uuid default gen_random_uuid(),
  sale_id uuid default gen_random_uuid(),refund_id uuid default gen_random_uuid(),
  supplier_id uuid default gen_random_uuid(),destination_id uuid default gen_random_uuid(),
  warehouse_id uuid default gen_random_uuid(),request_id uuid default gen_random_uuid(),
  direct_transfer_id uuid default gen_random_uuid(),request_transfer_id uuid default gen_random_uuid()
);
insert into guard_context(organization_id,store_id,register_id)
select organization_id,store_id,register_id from public.bootstrap_organization('Trigger guard proof','Guard store','Guard register');
update guard_context c set employee_id=e.id from public.employees e
where e.organization_id=c.organization_id and e.profile_id='87878787-8787-4878-8787-878787878787';
insert into public.pos_access_policies(organization_id,access_mode,created_by_employee_id,updated_by_employee_id)
select organization_id,'INDIVIDUAL_OPERATOR_PIN',employee_id,employee_id from guard_context c
where not exists(select 1 from public.pos_access_policies p where p.organization_id=c.organization_id);
update guard_context c set policy_id=p.id from public.pos_access_policies p where p.organization_id=c.organization_id;
insert into public.pos_devices(id,organization_id,store_id,register_id,name,registered_by_employee_id)
select device_id,organization_id,store_id,register_id,'Guard device',employee_id from guard_context;
insert into public.pos_operator_sessions(id,organization_id,device_id,store_id,register_id,operator_kind,employee_id,
  access_policy_id,access_policy_version,permission_version,verification_method,expires_at)
select session_id,c.organization_id,device_id,c.store_id,register_id,'INDIVIDUAL_OPERATOR',employee_id,
  policy_id,p.policy_version,1,'ONLINE_PIN',now()+interval '1 hour'
from guard_context c join public.pos_access_policies p on p.id=c.policy_id;
select public.open_register_shift(organization_id,store_id,register_id,0,'Guard fixture shift') from guard_context;
insert into public.sales(id,organization_id,store_id,register_id,cashier_employee_id,currency_code,
  organization_name_snapshot,store_name_snapshot,register_name_snapshot,cashier_name_snapshot)
select sale_id,organization_id,store_id,register_id,employee_id,'PHP','Trigger guard proof','Guard store','Guard register','Guard owner' from guard_context;
insert into public.refunds(id,organization_id,sale_id,store_id,register_id,refunded_by_employee_id,refund_number,currency_code,reason)
select refund_id,organization_id,sale_id,store_id,register_id,employee_id,1,'PHP','Guard fixture refund' from guard_context;
insert into public.suppliers(id,organization_id,name) select supplier_id,organization_id,'Guard supplier' from guard_context;
insert into public.purchase_orders(organization_id,store_id,supplier_id,order_number,created_by_employee_id,operation_id,
  status,received_at,received_by_employee_id)
select organization_id,store_id,supplier_id,states.number,employee_id,gen_random_uuid(),states.status,
  case when states.status='received' then now() end,case when states.status='received' then employee_id end
from guard_context cross join (values(1,'draft'),(2,'received'),(3,'cancelled')) states(number,status);
insert into public.stores(id,organization_id,name,code)
select destination_id,organization_id,'Guard destination','GUARD_DEST' from guard_context;
insert into public.supply_chain_warehouses(id,organization_id,store_id,name,code,created_by_employee_id)
select warehouse_id,organization_id,store_id,'Guard warehouse','GUARD_WH',employee_id from guard_context;
insert into public.stock_requests(id,organization_id,request_number,requesting_store_id,source_warehouse_id,requested_by_employee_id,operation_id)
select request_id,organization_id,1,destination_id,warehouse_id,employee_id,gen_random_uuid() from guard_context;
insert into public.stock_transfers(id,organization_id,source_store_id,destination_store_id,transferred_by_employee_id,
  transfer_number,operation_id,stock_request_id,status,received_at,received_by_employee_id)
select c.direct_transfer_id,c.organization_id,c.store_id,c.destination_id,c.employee_id,1,gen_random_uuid(),null,'draft',null::timestamptz,null::uuid from guard_context c
union all
select c.request_transfer_id,c.organization_id,c.store_id,c.destination_id,c.employee_id,2,gen_random_uuid(),c.request_id,'draft',null,null from guard_context c;

create temporary table payments(id uuid,organization_id uuid,operator_session_id uuid,sale_id uuid);
create temporary table receipts(like pg_temp.payments);
create temporary table refund_payments(id uuid,organization_id uuid,operator_session_id uuid,refund_id uuid);
create temporary table refund_requests(organization_id uuid,idempotency_key uuid);
create temporary table cash_movements(like pg_temp.refund_requests);
create temporary table receipt_delivery_requests(like pg_temp.refund_requests);
create temporary table stock_transfer_receipts(organization_id uuid,operation_id uuid,stock_transfer_id uuid);
create temporary table goods_receipts(id uuid);
create temporary table goods_receipt_lines(id uuid);
create temporary table purchase_orders(id uuid,status text);
create temporary table purchase_order_lines(id uuid,organization_id uuid,purchase_order_id uuid);

do $bindings$
declare binding record;
begin
  for binding in
    select c.relname,t.tgname,p.oid::regprocedure as signature,t.tgtype
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    join pg_proc p on p.oid=t.tgfoid where n.nspname='public' and not t.tgisinternal
    and t.tgname in ('check_payments_operator_scope','check_receipts_operator_scope','check_refund_payments_operator_scope',
      'station_support_cancel_fence','goods_receipts_guard_immutable','goods_receipt_lines_guard_immutable',
      'purchase_orders_guard_terminal','purchase_order_lines_guard_terminal')
  loop
    execute format('create trigger %I before %s on pg_temp.%I for each row execute function %s',
      binding.tgname,case when binding.tgtype & 4 <> 0 then
        case when binding.tgtype & 16 <> 0 then 'insert or update' else 'insert' end else 'update or delete' end,
      binding.relname,binding.signature);
  end loop;
end;
$bindings$;

create function pg_temp.guard_proof() returns setof text language plpgsql as $$
declare c record;table_name text;parent_id uuid;row_id uuid;legacy_id uuid;key_id uuid;other_key uuid;
  entry record;header record;operation text;
begin
  select * into c from guard_context;
  foreach table_name in array array['payments','receipts','refund_payments'] loop
    parent_id:=case when table_name='refund_payments' then c.refund_id else c.sale_id end;
    row_id:=gen_random_uuid();legacy_id:=gen_random_uuid();
    return next lives_ok(format('insert into pg_temp.%I values(%L,%L,%L,%L)',table_name,row_id,c.organization_id,c.session_id,parent_id),table_name||' accepts the matching parent session');
    return next lives_ok(format('insert into pg_temp.%I values(%L,%L,null,%L)',table_name,legacy_id,c.organization_id,parent_id),table_name||' preserves nullable legacy attribution');
    return next throws_ok(format('insert into pg_temp.%I values(%L,%L,%L,%L)',table_name,gen_random_uuid(),c.organization_id,gen_random_uuid(),parent_id),
      '23514','Financial operator session scope mismatch.',table_name||' rejects an unknown session');
    return next throws_ok(format('insert into pg_temp.%I values(%L,%L,%L,%L)',table_name,gen_random_uuid(),gen_random_uuid(),c.session_id,parent_id),
      '23514','Financial operator session scope mismatch.',table_name||' rejects another organization');
    return next throws_ok(format('update pg_temp.%I set operator_session_id=%L where id=%L',table_name,gen_random_uuid(),row_id),
      '23514','Financial operator attribution is immutable.',table_name||' rejects attribution replacement');
    return next throws_ok(format('update pg_temp.%I set operator_session_id=null where id=%L',table_name,row_id),
      '23514','Financial operator attribution is immutable.',table_name||' rejects attribution removal');
    return next lives_ok(format('update pg_temp.%I set operator_session_id=%L where id=%L',table_name,c.session_id,legacy_id),table_name||' retains valid legacy attribution attachment');
  end loop;

  for entry in select * from (values
    ('refund_requests','refund',null::uuid),('cash_movements','cash-movement',null::uuid),
    ('receipt_delivery_requests','receipt-delivery',null::uuid),
    ('stock_transfer_receipts','transfer-receive',c.direct_transfer_id),
    ('stock_transfer_receipts','stock-request-receive',c.request_transfer_id)
  ) cases(table_name,kind,transfer_id) loop
    key_id:=gen_random_uuid();other_key:=gen_random_uuid();
    insert into private.station_support_cancellations(organization_id,operation_kind,operation_key,employee_id,device_id,original_session_id,request_payload)
    values(c.organization_id,entry.kind,key_id,c.employee_id,c.device_id,c.session_id,'{}');
    operation:=case when entry.transfer_id is null then
      format('insert into pg_temp.%I values(%L,%L)',entry.table_name,c.organization_id,other_key) else
      format('insert into pg_temp.%I values(%L,%L,%L)',entry.table_name,c.organization_id,other_key,entry.transfer_id) end;
    return next lives_ok(operation,entry.kind||' allows a different operation key');
    operation:=case when entry.transfer_id is null then
      format('insert into pg_temp.%I values(%L,%L)',entry.table_name,c.organization_id,key_id) else
      format('insert into pg_temp.%I values(%L,%L,%L)',entry.table_name,c.organization_id,key_id,entry.transfer_id) end;
    return next throws_ok(operation,'23514','This original station operation was cancelled.',entry.kind||' fences the cancelled operation');
    delete from private.station_support_cancellations where organization_id=c.organization_id and operation_kind=entry.kind and operation_key=key_id;
    insert into private.station_support_cancellations(organization_id,operation_kind,operation_key,employee_id,device_id,original_session_id,request_payload)
    values(c.organization_id,case when entry.kind='refund' then 'cash-movement' else 'refund' end,key_id,c.employee_id,c.device_id,c.session_id,'{}');
    return next lives_ok(operation,entry.kind||' keeps operation kinds separate');
  end loop;

  foreach table_name in array array['goods_receipts','goods_receipt_lines'] loop
    row_id:=gen_random_uuid();execute format('insert into pg_temp.%I values(%L)',table_name,row_id);
    return next throws_ok(format('update pg_temp.%I set id=id where id=%L',table_name,row_id),'23514',
      'Posted goods-receipt evidence is immutable.',table_name||' rejects updates');
    return next throws_ok(format('delete from pg_temp.%I where id=%L',table_name,row_id),'23514',
      'Posted goods-receipt evidence is immutable.',table_name||' rejects deletion');
  end loop;
  for header in select id,status from public.purchase_orders where organization_id=c.organization_id loop
    insert into pg_temp.purchase_orders values(header.id,header.status);
    row_id:=gen_random_uuid();insert into pg_temp.purchase_order_lines values(row_id,c.organization_id,header.id);
    if header.status='draft' then
      return next lives_ok(format('update pg_temp.purchase_orders set status=status where id=%L',header.id),'draft purchase orders remain editable');
      return next lives_ok(format('delete from pg_temp.purchase_orders where id=%L',header.id),'draft purchase orders remain deletable');
      return next lives_ok(format('update pg_temp.purchase_order_lines set id=id where id=%L',row_id),'draft purchase-order lines remain editable');
      return next lives_ok(format('delete from pg_temp.purchase_order_lines where id=%L',row_id),'draft purchase-order lines remain deletable');
    else
      return next throws_ok(format('update pg_temp.purchase_orders set status=status where id=%L',header.id),'23514','Terminal purchase orders are immutable.',header.status||' purchase orders reject updates');
      return next throws_ok(format('delete from pg_temp.purchase_orders where id=%L',header.id),'23514','Terminal purchase orders are immutable.',header.status||' purchase orders reject deletion');
      return next throws_ok(format('update pg_temp.purchase_order_lines set id=id where id=%L',row_id),'23514','Terminal purchase-order lines are immutable.',header.status||' purchase-order lines reject updates');
      return next throws_ok(format('delete from pg_temp.purchase_order_lines where id=%L',row_id),'23514','Terminal purchase-order lines are immutable.',header.status||' purchase-order lines reject deletion');
    end if;
  end loop;
end;
$$;
select * from pg_temp.guard_proof();
select * from finish();
rollback;
