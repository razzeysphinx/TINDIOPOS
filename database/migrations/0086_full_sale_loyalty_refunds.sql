-- Owner-approved policy: full-sale loyalty returns only. No points-to-cash conversion.
-- Preserve historical ledger rows and restore the exact original redemption.
begin;
alter table public.refunds add column loyalty_value_restored_minor bigint not null default 0;
alter table public.refunds add column loyalty_points_restored integer not null default 0;
alter table public.refunds add column loyalty_payment_id uuid references public.payments(id);
alter table public.refunds add constraint refunds_loyalty_restoration_bounds check(
 loyalty_value_restored_minor>=0 and loyalty_value_restored_minor<=total_minor and loyalty_points_restored>=0
 and ((loyalty_value_restored_minor=0 and loyalty_points_restored=0 and loyalty_payment_id is null) or (loyalty_value_restored_minor>0 and loyalty_points_restored>0 and loyalty_payment_id is not null)));
alter table public.loyalty_transactions drop constraint loyalty_transactions_entry_type_values;
alter table public.loyalty_transactions add constraint loyalty_transactions_entry_type_values check(entry_type in('SALE_EARN','REDEMPTION','REFUND_EARN_REVERSAL','MANUAL_ADJUSTMENT','REFUND_REDEMPTION_RESTORE'));
alter table public.loyalty_transactions drop constraint loyalty_transactions_entry_source;
alter table public.loyalty_transactions add constraint loyalty_transactions_entry_source check(
 (entry_type in('SALE_EARN','REDEMPTION') and sale_id is not null and refund_id is null)
 or (entry_type in('REFUND_EARN_REVERSAL','REFUND_REDEMPTION_RESTORE') and sale_id is not null and refund_id is not null)
 or (entry_type='MANUAL_ADJUSTMENT' and sale_id is null and refund_id is null));
alter table public.loyalty_transactions add constraint loyalty_transactions_restore_positive check(entry_type<>'REFUND_REDEMPTION_RESTORE' or points_delta>0);

create function private.require_full_loyalty_refund_v1(org uuid,target_sale uuid,items jsonb)
returns void language plpgsql security definer set search_path='' as $full$
declare sale public.sales%rowtype;redeemed_points bigint;loyalty_paid bigint;loyalty_count integer;total_paid bigint;
begin
 select * into sale from public.sales s where s.organization_id=org and s.id=target_sale and s.status='completed';
 if sale.id is null then raise exception 'The completed sale was not found.' using errcode='P0002';end if;
 if sale.loyalty_redemption_minor=0 and sale.loyalty_points_redeemed=0
  and not exists(select 1 from public.payments p join public.payment_methods m on m.id=p.payment_method_id and m.organization_id=p.organization_id
    where p.organization_id=org and p.sale_id=target_sale and m.is_loyalty_redemption) then return;end if;
 if sale.customer_id is null or sale.loyalty_redemption_minor<=0 or sale.loyalty_points_redeemed<=0 then
  raise exception 'The original loyalty redemption needs reconciliation.' using errcode='23514';end if;
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)<>(select count(*) from public.sale_items i where i.organization_id=org and i.sale_id=target_sale)
  or exists(select 1 from public.sale_items i where i.organization_id=org and i.sale_id=target_sale
    and not exists(select 1 from jsonb_array_elements(items) x where (x->>'sale_item_id')::uuid=i.id and (x->>'quantity')::numeric=i.quantity))
  or exists(select 1 from public.refunds r where r.organization_id=org and r.sale_id=target_sale and r.status='completed') then
  raise exception 'Loyalty-funded sales require a full-sale refund with no prior refunds.' using errcode='23514';end if;
 select -coalesce(sum(t.points_delta),0) into redeemed_points from public.loyalty_transactions t
 where t.organization_id=org and t.customer_id=sale.customer_id and t.sale_id=target_sale and t.entry_type='REDEMPTION';
 select coalesce(sum(p.amount_minor),0),count(*) filter(where m.is_loyalty_redemption),coalesce(sum(p.amount_minor) filter(where m.is_loyalty_redemption),0)
 into total_paid,loyalty_count,loyalty_paid from public.payments p join public.payment_methods m on m.id=p.payment_method_id and m.organization_id=p.organization_id
 where p.organization_id=org and p.sale_id=target_sale;
 if redeemed_points<>sale.loyalty_points_redeemed or loyalty_count<>1 or loyalty_paid<>sale.loyalty_redemption_minor or total_paid<>sale.total_minor then
  raise exception 'The original loyalty redemption needs reconciliation.' using errcode='23514';end if;
end;$full$;
revoke all on function private.require_full_loyalty_refund_v1(uuid,uuid,jsonb)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;

create or replace function private.refund_line_paid_value_v1(org uuid,target_sale uuid,item_id uuid,quantity numeric)
returns table(allocation_minor bigint,refund_minor bigint)
language plpgsql security definer set search_path='' as $valuation$
declare sale public.sales%rowtype;item public.sale_items%rowtype;weights numeric;preceding numeric;
 prior_quantity numeric;prior_minor bigint;
begin
 select * into sale from public.sales s where s.id=target_sale and s.organization_id=org and s.status='completed';
 select * into item from public.sale_items i where i.id=item_id and i.sale_id=target_sale and i.organization_id=org;
 if sale.id is null or item.id is null or quantity is null or quantity not between 0.001 and 10000 or quantity<>trunc(quantity,3) then
  raise exception 'Refund valuation needs a completed sale and valid item quantity.' using errcode='23514';end if;
 select sum(i.line_total_minor::numeric),coalesce(sum(i.line_total_minor::numeric) filter(where i.id<item_id),0)
 into weights,preceding from public.sale_items i where i.organization_id=org and i.sale_id=target_sale;
 if weights is null or weights<=0 then raise exception 'The original sale has no supported valuation snapshot.' using errcode='23514';end if;
 allocation_minor:=round((preceding+item.line_total_minor)*sale.total_minor/weights)::bigint
  -round(preceding*sale.total_minor/weights)::bigint;
 select coalesce(sum(i.quantity),0),coalesce(sum(i.line_total_minor),0) into prior_quantity,prior_minor
 from public.refund_items i join public.refunds r on r.id=i.refund_id and r.organization_id=i.organization_id
 where i.organization_id=org and i.sale_item_id=item_id and r.sale_id=target_sale and r.status='completed';
 if prior_quantity+quantity>item.quantity then
  raise exception 'This refund exceeds the quantity remaining on the original sale.' using errcode='23514';end if;
 if (item.quantity<>trunc(item.quantity) and quantity<>item.quantity-prior_quantity)
  or (item.quantity=trunc(item.quantity) and quantity<>trunc(quantity)) then
  raise exception 'Fractional sale lines must be returned in their full remaining quantity.' using errcode='23514';end if;
 refund_minor:=round(allocation_minor::numeric*(prior_quantity+quantity)/item.quantity)::bigint-prior_minor;
 if refund_minor<0 or prior_minor>allocation_minor then
  raise exception 'Prior refunds exceed the original paid allocation; reconciliation is required.' using errcode='23514';end if;
 return next;
end;$valuation$;
revoke all on function private.refund_line_paid_value_v1(uuid,uuid,uuid,numeric)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;



create or replace function public.quote_refund_sale_v1(target_organization_id uuid,target_sale_id uuid,target_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $quote$
declare context record;result jsonb;sale public.sales%rowtype;
begin
 if not (coalesce(private.has_permission(target_organization_id,'sales.refund'),false)
  or coalesce(private.has_permission(target_organization_id,'approvals.request'),false)) then
  raise exception 'Refund access is required.' using errcode='42501';end if;
 if not exists(select 1 from public.sales s where s.organization_id=target_organization_id and s.id=target_sale_id
  and private.has_store_read_scope(target_organization_id,s.store_id)) then
  raise exception 'The sale is outside your store access.' using errcode='42501';end if;
 select * into context from private.resolve_approval_context(target_organization_id,'sales.refund',jsonb_build_object('sale_id',target_sale_id,'items',target_items));
 select jsonb_object_agg(i.value->>'sale_item_id',v.refund_minor) into result
 from jsonb_array_elements(target_items) i(value)
 cross join lateral private.refund_line_paid_value_v1(target_organization_id,target_sale_id,(i.value->>'sale_item_id')::uuid,(i.value->>'quantity')::numeric) v;
 select * into sale from public.sales s where s.organization_id=target_organization_id and s.id=target_sale_id;
 return jsonb_build_object('totalMinor',context.amount_minor,'lineTotals',result,
  'cashTotalMinor',context.amount_minor-sale.loyalty_redemption_minor,
  'loyaltyValueMinor',sale.loyalty_redemption_minor,'loyaltyPointsToRestore',sale.loyalty_points_redeemed);
end;$quote$;
revoke all on function public.quote_refund_sale_v1(uuid,uuid,jsonb)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.quote_refund_sale_v1(uuid,uuid,jsonb) to tindio_authenticated;




CREATE OR REPLACE FUNCTION "private"."resolve_approval_context"("target_organization_id" "uuid", "target_operation_code" "text", "target_payload" "jsonb") RETURNS TABLE("store_id" "uuid", "register_id" "uuid", "amount_minor" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  target_sale_id uuid;
  target_shift_id uuid;
  target_item jsonb;
  target_sale_item_id uuid;
  target_quantity numeric;
  target_unit_price_minor bigint;
  valuation record;
  seen_items uuid[]:=array[]::uuid[];
  calculated_amount_minor bigint := 0;
begin
  if coalesce(jsonb_typeof(target_payload), '') <> 'object' then
    raise exception 'Approval details are invalid.' using errcode = '23514';
  end if;

  if target_operation_code = 'sales.refund' then
    begin
      target_sale_id := (target_payload ->> 'sale_id')::uuid;
    exception when others then
      raise exception 'A valid sale is required for a refund approval.' using errcode = '23514';
    end;

    select sale.store_id, sale.register_id
    into store_id, register_id
    from public.sales sale
    where sale.organization_id = target_organization_id
      and sale.id = target_sale_id
      and sale.status = 'completed';

    if store_id is null then
      raise exception 'The completed sale was not found.' using errcode = 'P0002';
    end if;

    if coalesce(jsonb_typeof(target_payload -> 'items'), '') <> 'array'
      or coalesce(jsonb_array_length(target_payload -> 'items'), 0) not between 1 and 100 then
      raise exception 'Select refund items before requesting approval.' using errcode = '23514';
    end if;

    perform private.require_full_loyalty_refund_v1(target_organization_id,target_sale_id,target_payload->'items');
    for target_item in select value from jsonb_array_elements(target_payload -> 'items') loop
      begin
        target_sale_item_id := (target_item ->> 'sale_item_id')::uuid;
        target_quantity := (target_item ->> 'quantity')::numeric;
      exception when others then
        raise exception 'Refund approval items are invalid.' using errcode = '23514';
      end;

      if target_sale_item_id=any(seen_items) then raise exception 'Each sale item can only appear once in a refund.' using errcode='23514';end if;
      seen_items:=array_append(seen_items,target_sale_item_id);
      select * into valuation from private.refund_line_paid_value_v1(target_organization_id,target_sale_id,target_sale_item_id,target_quantity);
      calculated_amount_minor:=calculated_amount_minor+valuation.refund_minor;
    end loop;

    amount_minor := calculated_amount_minor;
    return next;
    return;
  end if;

  if target_operation_code = 'cash.pay_out' then
    begin
      target_shift_id := (target_payload ->> 'shift_id')::uuid;
      amount_minor := (target_payload ->> 'amount_minor')::bigint;
    exception when others then
      raise exception 'Cash approval details are invalid.' using errcode = '23514';
    end;

    select shift.store_id, shift.register_id
    into store_id, register_id
    from public.shifts shift
    where shift.organization_id = target_organization_id
      and shift.id = target_shift_id
      and shift.status = 'open';

    if store_id is null or amount_minor <= 0 then
      raise exception 'The open shift or cash amount is invalid.' using errcode = '23514';
    end if;

    return next;
    return;
  end if;

  if target_operation_code = 'inventory.adjust' then
    begin
      store_id := (target_payload ->> 'store_id')::uuid;
    exception when others then
      raise exception 'Inventory approval details are invalid.' using errcode = '23514';
    end;

    if not exists (
      select 1
      from public.stores store
      where store.id = store_id
        and store.organization_id = target_organization_id
        and store.is_active
    ) then
      raise exception 'Select an active store for this inventory adjustment.' using errcode = '23514';
    end if;

    register_id := null;
    amount_minor := null;
    return next;
    return;
  end if;

  raise exception 'This approval operation is not available yet.' using errcode = '23514';
end;
$$;

CREATE OR REPLACE FUNCTION "private"."validate_refund_approval_payload"("target_organization_id" "uuid", "target_payload" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  target_sale_id uuid;
  target_receipt_id uuid;
  target_receipt_number bigint;
  target_payment_method_id uuid;
  target_item jsonb;
  target_sale_item_id uuid;
  target_quantity numeric;
  original_quantity numeric;
  refunded_quantity numeric;
  target_store_id uuid;
  requires_reference boolean;
  seen_item_ids uuid[] := array[]::uuid[];
begin
  begin
    target_sale_id := (target_payload ->> 'sale_id')::uuid;
    target_receipt_id := (target_payload ->> 'receipt_id')::uuid;
    target_receipt_number := (target_payload ->> 'receipt_number')::bigint;
    target_payment_method_id := (target_payload ->> 'payment_method_id')::uuid;
  exception when others then
    raise exception 'The refund approval no longer matches a valid receipt.' using errcode = '23514';
  end;

  select sale.store_id into target_store_id
  from public.sales sale
  join public.receipts receipt
    on receipt.organization_id = sale.organization_id
   and receipt.sale_id = sale.id
  where sale.organization_id = target_organization_id
    and sale.id = target_sale_id
    and sale.status = 'completed'
    and receipt.id = target_receipt_id
    and receipt.receipt_number = target_receipt_number;

  if target_store_id is null then
    raise exception 'This receipt is no longer refundable.' using errcode = '23514';
  end if;

  if coalesce(jsonb_typeof(target_payload -> 'items'), '') <> 'array'
    or coalesce(jsonb_array_length(target_payload -> 'items'), 0) not between 1 and 100 then
    raise exception 'Select refund items before requesting approval.' using errcode = '23514';
  end if;

  perform private.require_full_loyalty_refund_v1(target_organization_id,target_sale_id,target_payload->'items');
  for target_item in select value from jsonb_array_elements(target_payload -> 'items') loop
    begin
      target_sale_item_id := (target_item ->> 'sale_item_id')::uuid;
      target_quantity := (target_item ->> 'quantity')::numeric;
    exception when others then
      raise exception 'Refund approval items are invalid.' using errcode = '23514';
    end;

    if target_sale_item_id = any(seen_item_ids) or target_quantity is null or target_quantity not between 0.001 and 10000 or target_quantity<>trunc(target_quantity,3) then
      raise exception 'Refund approval items are invalid.' using errcode = '23514';
    end if;
    seen_item_ids := array_append(seen_item_ids, target_sale_item_id);
    perform * from private.refund_line_paid_value_v1(target_organization_id,target_sale_id,target_sale_item_id,target_quantity);

    select sale_item.quantity into original_quantity
    from public.sale_items sale_item
    where sale_item.organization_id = target_organization_id
      and sale_item.sale_id = target_sale_id
      and sale_item.id = target_sale_item_id;

    select coalesce(sum(refund_item.quantity), 0)::numeric into refunded_quantity
    from public.refund_items refund_item
    join public.refunds refund
      on refund.organization_id = refund_item.organization_id
     and refund.id = refund_item.refund_id
     and refund.sale_id = target_sale_id
     and refund.status = 'completed'
    where refund_item.organization_id = target_organization_id
      and refund_item.sale_item_id = target_sale_item_id;

    if original_quantity is null or target_quantity + refunded_quantity > original_quantity then
      raise exception 'One or more refund quantities are no longer available.' using errcode = '23514';
    end if;
  end loop;

  if (select c.amount_minor-s.loyalty_redemption_minor from public.sales s
    cross join lateral private.resolve_approval_context(target_organization_id,'sales.refund',target_payload) c
    where s.organization_id=target_organization_id and s.id=target_sale_id)=0 then return;end if;
  select payment_method.requires_reference into requires_reference
  from public.payment_methods payment_method
  join public.store_payment_methods store_method
    on store_method.organization_id = payment_method.organization_id
   and store_method.payment_method_id = payment_method.id
   and store_method.store_id = target_store_id
   and store_method.is_enabled
  where payment_method.organization_id = target_organization_id
    and payment_method.id = target_payment_method_id
    and payment_method.is_enabled and not payment_method.is_loyalty_redemption;

  if requires_reference is null then
    raise exception 'The selected refund method is no longer available.' using errcode = '23514';
  end if;
  if requires_reference and nullif(trim(coalesce(target_payload ->> 'reference_number', '')), '') is null then
    raise exception 'A reference is required for this refund method.' using errcode = '23514';
  end if;
end;
$$;

--
-- Name: validate_refund_approval_request_trigger(); Type: FUNCTION; Schema: private; Owner: postgres
--

CREATE OR REPLACE FUNCTION private.get_pos_receipt_detail_pre_tso8_v1_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_receipt_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
  can_access_store_receipts boolean := false;
  receipt_record record;
begin
  if target_organization_id is null or target_receipt_id is null then
    raise exception 'The POS receipt request is invalid.' using errcode = '23514';
  end if;

  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create'))
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'receipts.view')) then
    raise exception 'Receipt permission is required to view POS receipts.' using errcode = '42501';
  end if;

  actor_employee_id := (target_actor->>'employeeId')::uuid;
  if actor_employee_id is null then
    raise exception 'An active employee is required to view POS receipts.' using errcode = '42501';
  end if;

  can_access_store_receipts :=
    (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.refund'))
    or (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'approvals.authorize'));

  select
    receipt.id as receipt_id,
    receipt.receipt_number,
    receipt.issued_at,
    receipt.receipt_layout_snapshot,
    sale.id as sale_id,
    sale.store_id,
    sale.register_id,
    sale.cashier_employee_id,
    sale.customer_id,
    sale.currency_code,
    sale.organization_name_snapshot,
    sale.store_name_snapshot,
    sale.register_name_snapshot,
    sale.cashier_name_snapshot,
    sale.subtotal_minor,
    sale.discount_minor,
    sale.tax_minor,
    sale.total_minor, sale.loyalty_redemption_minor, sale.loyalty_points_redeemed
  into receipt_record
  from public.receipts receipt
  join public.sales sale
    on sale.id = receipt.sale_id
   and sale.organization_id = receipt.organization_id
  where receipt.id = target_receipt_id
    and receipt.organization_id = target_organization_id;

  if receipt_record.receipt_id is null then return null; end if;

  if not exists (
    select 1 from public.employee_stores employee_store
    where employee_store.organization_id = target_organization_id
      and employee_store.employee_id = actor_employee_id
      and employee_store.store_id = receipt_record.store_id
  ) or (receipt_record.cashier_employee_id <> actor_employee_id and not can_access_store_receipts) then
    raise exception 'Receipt access is not permitted for this POS employee.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'receipt', jsonb_build_object(
      'id', receipt_record.receipt_id,
      'number', receipt_record.receipt_number,
      'issuedAt', receipt_record.issued_at,
      'layout', receipt_record.receipt_layout_snapshot
    ),
    'customerEmail', (
      select customer.email from public.customers customer
      where customer.organization_id = target_organization_id
        and customer.id = receipt_record.customer_id
    ),
    'sale', jsonb_build_object(
      'id', receipt_record.sale_id,
      'storeId', receipt_record.store_id,
      'registerId', receipt_record.register_id,
      'currencyCode', receipt_record.currency_code,
      'organizationName', receipt_record.organization_name_snapshot,
      'storeName', receipt_record.store_name_snapshot,
      'registerName', receipt_record.register_name_snapshot,
      'cashierName', receipt_record.cashier_name_snapshot,
      'subtotalMinor', receipt_record.subtotal_minor,
      'discountMinor', receipt_record.discount_minor,
      'taxMinor', receipt_record.tax_minor,
      'loyaltyRedemptionMinor', receipt_record.loyalty_redemption_minor,
      'loyaltyPointsRedeemed', receipt_record.loyalty_points_redeemed,
      'totalMinor', receipt_record.total_minor
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', item.id,
        'name', case when item.variant_name_snapshot is null then item.product_name_snapshot else item.product_name_snapshot || ' · ' || item.variant_name_snapshot end,
        'sku', item.sku_snapshot,
        'quantity', item.quantity,
        'unit', item.unit_snapshot,
        'unitPriceMinor', item.unit_price_minor,
        'lineTotalMinor', item.line_total_minor
      ) order by item.created_at)
      from public.sale_items item
      where item.organization_id = target_organization_id and item.sale_id = receipt_record.sale_id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'name', payment.payment_method_name_snapshot,
        'type', payment.payment_method_type_snapshot,
        'amountMinor', payment.amount_minor,
        'tenderedMinor', payment.amount_tendered_minor,
        'changeMinor', payment.change_given_minor,
        'referenceNumber', payment.reference_number
      ) order by payment.created_at)
      from public.payments payment
      where payment.organization_id = target_organization_id and payment.sale_id = receipt_record.sale_id
    ), '[]'::jsonb),
    'refunds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', refund.id,
        'number', refund.refund_number,
        'totalMinor', refund.total_minor,
        'loyaltyPointsRestored', refund.loyalty_points_restored,
        'loyaltyValueRestoredMinor', refund.loyalty_value_restored_minor,
        'completedAt', refund.completed_at,
        'reason', refund.reason,
        'paymentName', refund_payment.payment_method_name_snapshot,
        'paymentReference', refund_payment.reference_number,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', refund_item.id,
            'saleItemId', refund_item.sale_item_id,
            'name', case when refund_item.variant_name_snapshot is null then refund_item.product_name_snapshot else refund_item.product_name_snapshot || ' · ' || refund_item.variant_name_snapshot end,
            'quantity', refund_item.quantity,
            'unit', refund_item.unit_snapshot,
            'lineTotalMinor', refund_item.line_total_minor
          ) order by refund_item.created_at)
          from public.refund_items refund_item
          where refund_item.organization_id = target_organization_id and refund_item.refund_id = refund.id
        ), '[]'::jsonb)
      ) order by refund.completed_at desc)
      from public.refunds refund
      left join public.refund_payments refund_payment
        on refund_payment.organization_id = refund.organization_id
       and refund_payment.refund_id = refund.id
      where refund.organization_id = target_organization_id
        and refund.sale_id = receipt_record.sale_id
        and refund.status = 'completed'
    ), '[]'::jsonb)
  );
end;
$$;
create or replace function public.get_receipt_detail_bundle_v1(
  target_organization_id uuid,
  target_receipt_id uuid,
  include_reprint_extensions boolean default false,
  include_refund_methods boolean default false
) returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public, private
as $function$
  with receipt_row as (
    select id, sale_id, receipt_number, issued_at, receipt_layout_snapshot
    from public.receipts where id = target_receipt_id and organization_id = target_organization_id
  ), sale_row as (
    select s.id, s.store_id, s.customer_id, s.currency_code,
      s.organization_name_snapshot, s.store_name_snapshot,
      s.register_name_snapshot, s.cashier_name_snapshot,
      s.subtotal_minor, s.discount_minor, s.tax_minor, s.total_minor,
      private.resolve_sale_operator_attribution_v1(s.organization_id, s.id)
        as operator_attribution
    from public.sales s join receipt_row r on r.sale_id = s.id
    where s.organization_id = target_organization_id
  ), refund_rows as (
    select r.id, r.refund_number, r.total_minor, r.completed_at, r.reason, r.loyalty_value_restored_minor, r.loyalty_points_restored
    from public.refunds r join sale_row s on s.id = r.sale_id
    where r.organization_id = target_organization_id
  )
  select jsonb_build_object(
    'receipts', coalesce((select jsonb_agg(to_jsonb(x)) from receipt_row x), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(to_jsonb(x)) from sale_row x), '[]'::jsonb),
    'saleItems', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from (select i.id, i.product_name_snapshot, i.variant_name_snapshot, i.sku_snapshot, i.unit_snapshot, i.quantity, i.unit_price_minor, i.line_total_minor, i.created_at from public.sale_items i join sale_row s on s.id=i.sale_id where i.organization_id=target_organization_id) x), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from (select p.id, p.payment_method_name_snapshot, p.payment_method_type_snapshot, p.amount_minor, p.amount_tendered_minor, p.change_given_minor, p.reference_number, p.created_at from public.payments p join sale_row s on s.id=p.sale_id where p.organization_id=target_organization_id) x), '[]'::jsonb),
    'refunds', coalesce((select jsonb_agg(to_jsonb(x) order by x.completed_at desc) from refund_rows x), '[]'::jsonb),
    'refundItems', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from (select i.id, i.refund_id, i.sale_item_id, i.product_name_snapshot, i.variant_name_snapshot, i.quantity, i.unit_snapshot, i.line_total_minor, i.returned_to_stock, i.created_at from public.refund_items i join refund_rows r on r.id=i.refund_id where i.organization_id=target_organization_id) x), '[]'::jsonb),
    'refundPayments', coalesce((select jsonb_agg(to_jsonb(x)) from (select p.refund_id, p.payment_method_name_snapshot, p.reference_number from public.refund_payments p join refund_rows r on r.id=p.refund_id where p.organization_id=target_organization_id) x), '[]'::jsonb),
    'exchanges', coalesce((select jsonb_agg(to_jsonb(x)) from (select e.id, e.refund_id, e.replacement_sale_id, e.created_at from public.sale_exchanges e join refund_rows r on r.id=e.refund_id where e.organization_id=target_organization_id) x), '[]'::jsonb),
    'replacementReceipts', coalesce((select jsonb_agg(to_jsonb(x)) from (select r.sale_id, r.receipt_number from public.receipts r where r.organization_id=target_organization_id and r.sale_id in (select replacement_sale_id from public.sale_exchanges e join refund_rows f on f.id=e.refund_id where e.organization_id=target_organization_id)) x), '[]'::jsonb),
    'deliveries', case when include_reprint_extensions then coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id, recipient, status, created_at from public.receipt_delivery_requests where organization_id=target_organization_id and receipt_id=target_receipt_id order by created_at desc limit 5) x), '[]'::jsonb) else '[]'::jsonb end,
    'customerEmails', case when include_reprint_extensions then coalesce((select jsonb_agg(to_jsonb(x)) from (select c.email from public.customers c join sale_row s on s.customer_id=c.id where c.organization_id=target_organization_id) x), '[]'::jsonb) else '[]'::jsonb end,
    'paymentMethods', case when include_refund_methods then coalesce((select jsonb_agg(to_jsonb(x) order by x.sort_order, x.name) from (select id, name, payment_type, requires_reference, sort_order from public.payment_methods where organization_id=target_organization_id and is_enabled) x), '[]'::jsonb) else '[]'::jsonb end,
    'storePaymentMethods', case when include_refund_methods then coalesce((select jsonb_agg(to_jsonb(x)) from (select spm.payment_method_id from public.store_payment_methods spm join sale_row s on s.store_id=spm.store_id where spm.organization_id=target_organization_id and spm.is_enabled) x), '[]'::jsonb) else '[]'::jsonb end
  );
$function$;
CREATE OR REPLACE FUNCTION "public"."get_shift_audit_report_internal"("target_organization_id" "uuid", "target_shift_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  shift_record public.shifts%rowtype;
  cash_record record;
  viewer_employee_id uuid;
  can_manage_settings boolean := false;
  can_view_history boolean := false;
  can_view_audit boolean := false;
  opened_by_name text;
  closed_by_name text;
  store_name text;
  register_name text;
  gross_sales_minor bigint := 0;
  discounts_minor bigint := 0;
  tax_minor bigint := 0;
  sales_total_minor bigint := 0;
  sale_count integer := 0;
  refunds_minor bigint := 0;
  refund_count integer := 0;
  payment_breakdown jsonb := '[]'::jsonb;
  cash_movement_rows jsonb := '[]'::jsonb;
  audit_rows jsonb := '[]'::jsonb;
begin
  if target_organization_id is null or target_shift_id is null then
    raise exception 'The shift audit report request is invalid.' using errcode = '23514';
  end if;

  if (select private.current_profile_id()) is null then
    raise exception 'Sign in is required to view a shift audit report.' using errcode = '42501';
  end if;

  select private.current_employee_id(target_organization_id)
  into viewer_employee_id;

  if viewer_employee_id is null then
    raise exception 'An active employee profile is required to view a shift audit report.' using errcode = '42501';
  end if;

  select shift.*
  into shift_record
  from public.shifts shift
  where shift.id = target_shift_id
    and shift.organization_id = target_organization_id;

  if shift_record.id is null or shift_record.status <> 'closed' then
    raise exception 'The closed shift was not found.' using errcode = 'P0002';
  end if;

  can_manage_settings := (select private.has_permission(target_organization_id, 'settings.manage'));
  can_view_history := (select private.has_permission(target_organization_id, 'shifts.view_history'));

  if not can_manage_settings and not can_view_history then
    raise exception 'Shift history permission is required.' using errcode = '42501';
  end if;

  if not can_manage_settings and not exists (
    select 1
    from public.employee_stores employee_store
    where employee_store.organization_id = target_organization_id
      and employee_store.employee_id = viewer_employee_id
      and employee_store.store_id = shift_record.store_id
  ) then
    raise exception 'You are not assigned to this shift store.' using errcode = '42501';
  end if;

  select coalesce(profile.full_name, profile.email, 'Employee')
  into opened_by_name
  from public.employees employee
  join public.profiles profile on profile.id = employee.profile_id
  where employee.id = shift_record.opened_by_employee_id
    and employee.organization_id = target_organization_id;

  select coalesce(profile.full_name, profile.email, 'Employee')
  into closed_by_name
  from public.employees employee
  join public.profiles profile on profile.id = employee.profile_id
  where employee.id = shift_record.closed_by_employee_id
    and employee.organization_id = target_organization_id;

  select store.name
  into store_name
  from public.stores store
  where store.id = shift_record.store_id
    and store.organization_id = target_organization_id;

  select register.name
  into register_name
  from public.registers register
  where register.id = shift_record.register_id
    and register.organization_id = target_organization_id;

  select *
  into cash_record
  from private.calculate_shift_cash(shift_record.id);

  select
    coalesce(sum(sale.subtotal_minor), 0)::bigint,
    coalesce(sum(sale.discount_minor), 0)::bigint,
    coalesce(sum(sale.tax_minor), 0)::bigint,
    coalesce(sum(sale.total_minor), 0)::bigint,
    count(*)::integer
  into gross_sales_minor, discounts_minor, tax_minor, sales_total_minor, sale_count
  from public.sales sale
  where sale.organization_id = target_organization_id
    and sale.shift_id = shift_record.id;

  select
    coalesce(sum(refund.total_minor), 0)::bigint,
    count(*)::integer
  into refunds_minor, refund_count
  from public.refunds refund
  where refund.organization_id = target_organization_id
    and refund.shift_id = shift_record.id;

  with payment_activity as (
    select
      payment.payment_method_name_snapshot as payment_name,
      payment.payment_method_type_snapshot as payment_type,
      sum(payment.amount_minor)::bigint as sales_minor,
      0::bigint as refunds_minor,
      count(*)::integer as sale_payment_count,
      0::integer as refund_payment_count
    from public.payments payment
    join public.sales sale
      on sale.id = payment.sale_id
     and sale.organization_id = payment.organization_id
    where payment.organization_id = target_organization_id
      and sale.shift_id = shift_record.id
    group by payment.payment_method_name_snapshot, payment.payment_method_type_snapshot

    union all

    select
      refund_payment.payment_method_name_snapshot as payment_name,
      refund_payment.payment_method_type_snapshot as payment_type,
      0::bigint as sales_minor,
      sum(refund_payment.amount_minor)::bigint as refunds_minor,
      0::integer as sale_payment_count,
      count(*)::integer as refund_payment_count
    from public.refund_payments refund_payment
    join public.refunds refund
      on refund.id = refund_payment.refund_id
     and refund.organization_id = refund_payment.organization_id
    where refund_payment.organization_id = target_organization_id
      and refund.shift_id = shift_record.id
    group by refund_payment.payment_method_name_snapshot, refund_payment.payment_method_type_snapshot
    union all
    select original_payment.payment_method_name_snapshot,original_payment.payment_method_type_snapshot,
      0::bigint,sum(refund.loyalty_value_restored_minor)::bigint,0::integer,count(*)::integer
    from public.refunds refund join public.payments original_payment
      on original_payment.id=refund.loyalty_payment_id and original_payment.organization_id=refund.organization_id
    where refund.organization_id=target_organization_id and refund.shift_id=shift_record.id and refund.status='completed'
      and refund.loyalty_value_restored_minor>0
    group by original_payment.payment_method_name_snapshot,original_payment.payment_method_type_snapshot
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', breakdown.payment_name,
        'type', breakdown.payment_type,
        'salesMinor', breakdown.sales_minor,
        'refundsMinor', breakdown.refunds_minor,
        'netMinor', breakdown.sales_minor - breakdown.refunds_minor,
        'salePaymentCount', breakdown.sale_payment_count,
        'refundPaymentCount', breakdown.refund_payment_count
      )
      order by lower(breakdown.payment_name), breakdown.payment_type
    ),
    '[]'::jsonb
  )
  into payment_breakdown
  from (
    select
      payment_name,
      payment_type,
      sum(payment_activity.sales_minor)::bigint as sales_minor,
      sum(payment_activity.refunds_minor)::bigint as refunds_minor,
      sum(payment_activity.sale_payment_count)::integer as sale_payment_count,
      sum(payment_activity.refund_payment_count)::integer as refund_payment_count
    from payment_activity
    group by payment_name, payment_type
  ) breakdown;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', movement.id,
        'type', movement.movement_type,
        'amountMinor', movement.amount_minor,
        'reason', movement.reason,
        'createdAt', movement.created_at,
        'employee', coalesce(profile.full_name, profile.email, 'Employee')
      )
      order by movement.created_at desc, movement.id desc
    ),
    '[]'::jsonb
  )
  into cash_movement_rows
  from public.cash_movements movement
  left join public.employees employee
    on employee.id = movement.employee_id
   and employee.organization_id = movement.organization_id
  left join public.profiles profile on profile.id = employee.profile_id
  where movement.organization_id = target_organization_id
    and movement.shift_id = shift_record.id;

  can_view_audit := (select private.has_permission(target_organization_id, 'audit.view'));

  if can_view_audit then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', audit_event.id,
          'eventType', audit_event.event_type,
          'operationCode', audit_event.operation_code,
          'amountMinor', audit_event.amount_minor,
          'reason', audit_event.reason,
          'createdAt', audit_event.created_at,
          'actor', coalesce(profile.full_name, profile.email, 'System'),
          'metadata', audit_event.metadata
        )
        order by audit_event.created_at desc, audit_event.id desc
      ),
      '[]'::jsonb
    )
    into audit_rows
    from (
      select audit.*
      from public.audit_logs audit
      where audit.organization_id = target_organization_id
        and (
          audit.metadata ->> 'shift_id' = shift_record.id::text
          or audit.metadata ->> 'sale_id' in (
            select sale.id::text
            from public.sales sale
            where sale.organization_id = target_organization_id
              and sale.shift_id = shift_record.id
          )
        )
      order by audit.created_at desc, audit.id desc
      limit 100
    ) audit_event
    left join public.employees employee
      on employee.id = audit_event.actor_employee_id
     and employee.organization_id = audit_event.organization_id
    left join public.profiles profile on profile.id = employee.profile_id;
  end if;

  return jsonb_build_object(
    'shift', jsonb_build_object(
      'id', shift_record.id,
      'number', 'SHIFT-' || upper(left(shift_record.id::text, 8)),
      'store', coalesce(store_name, 'Store'),
      'register', coalesce(register_name, 'Register'),
      'openedBy', coalesce(opened_by_name, 'Employee'),
      'closedBy', coalesce(closed_by_name, 'Employee'),
      'openedAt', shift_record.opened_at,
      'closedAt', shift_record.closed_at,
      'openingCashMinor', shift_record.opening_cash_minor,
      'expectedCashMinor', shift_record.expected_cash_minor,
      'countedCashMinor', shift_record.counted_cash_minor,
      'differenceMinor', shift_record.difference_minor,
      'openingNote', shift_record.opening_note,
      'closingNote', shift_record.closing_note
    ),
    'cash', jsonb_build_object(
      'cashPaymentsMinor', cash_record.cash_sales_minor,
      'cashRefundsMinor', cash_record.cash_refunds_minor,
      'paidInMinor', cash_record.pay_ins_minor,
      'paidOutMinor', cash_record.pay_outs_minor,
      'calculatedExpectedCashMinor', cash_record.expected_cash_minor
    ),
    'sales', jsonb_build_object(
      'saleCount', sale_count,
      'grossSalesMinor', gross_sales_minor,
      'discountsMinor', discounts_minor,
      'taxMinor', tax_minor,
      'salesTotalMinor', sales_total_minor,
      'refundCount', refund_count,
      'refundsMinor', refunds_minor,
      'netSalesMinor', sales_total_minor - refunds_minor
    ),
    'paymentBreakdown', payment_breakdown,
    'cashMovements', cash_movement_rows,
    'audit', jsonb_build_object(
      'available', can_view_audit,
      'events', audit_rows,
      'lifecycle', jsonb_build_array(
        jsonb_build_object(
          'eventType', 'SHIFT_OPENED',
          'createdAt', shift_record.opened_at,
          'actor', coalesce(opened_by_name, 'Employee'),
          'reason', shift_record.opening_note
        ),
        jsonb_build_object(
          'eventType', 'SHIFT_CLOSED',
          'createdAt', shift_record.closed_at,
          'actor', coalesce(closed_by_name, 'Employee'),
          'reason', shift_record.closing_note
        )
      )
    )
  );
end;
$$;

CREATE OR REPLACE FUNCTION private.refund_sale_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_sale_id" "uuid", "target_payment_method_id" "uuid", "target_idempotency_key" "uuid", "target_reason" "text", "target_reference_number" "text", "target_items" "jsonb") RETURNS TABLE("refund_id" "uuid", "refund_number" bigint, "total_minor" bigint, "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
  existing_actor_employee_id uuid;
  existing_payload jsonb;
  existing_refund_id uuid;
  original_sale public.sales%rowtype;
  original_item public.sale_items%rowtype;
  refund_item_value jsonb;
  selected_sale_item_id uuid;
  selected_quantity numeric;
  selected_return_to_stock boolean;
  already_refunded_quantity numeric;
  calculated_total_minor bigint := 0;
  sale_line_total numeric;
  preceding_line_total numeric;
  allocated_line_minor bigint;
  already_refunded_minor bigint;
  selected_total_minor bigint;
  prior_sale_refund_minor bigint;
  new_refund_id uuid;
  new_refund_number bigint;
  current_quantity numeric(14, 3);
  next_quantity numeric(14, 3);
  payment_method_record public.payment_methods%rowtype;
  cash_refund_minor bigint;
  restored_payment_id uuid;
  canonical_payload jsonb;
  normalized_reason text;
  normalized_reference_number text;
  seen_sale_item_ids uuid[] := array[]::uuid[];
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text||':station-support:'||('refund')||':'||target_idempotency_key::text,0));
  if target_organization_id is null
    or target_sale_id is null
    or target_idempotency_key is null then
    raise exception 'A sale and refund key are required.' using errcode = '23514';
  end if;

  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.refund')) then
    raise exception 'Sales refund permission is required.' using errcode = '42501';
  end if;

  normalized_reason := trim(coalesce(target_reason, ''));
  normalized_reference_number := nullif(trim(coalesce(target_reference_number, '')), '');

  if char_length(normalized_reason) not between 2 and 500 then
    raise exception 'A refund reason must contain between 2 and 500 characters.'
      using errcode = '23514';
  end if;

  if normalized_reference_number is not null
    and char_length(normalized_reference_number) not between 1 and 120 then
    raise exception 'A refund reference must contain at most 120 characters.'
      using errcode = '23514';
  end if;

  if coalesce(jsonb_typeof(target_items), '') <> 'array'
    or coalesce(jsonb_array_length(target_items), 0) not between 1 and 100 then
    raise exception 'Select between 1 and 100 sale items to refund.' using errcode = '23514';
  end if;

  -- A missing return_to_stock flag retains the established behavior (restore
  -- tracked stock). When supplied, it must be a JSON boolean: strings such as
  -- "true", numeric values, and JSON null are rejected instead of coerced.
  if exists (
    select 1
    from jsonb_array_elements(target_items) as item(value)
    where jsonb_typeof(item.value) <> 'object'
      or (
        item.value ? 'return_to_stock'
        and jsonb_typeof(item.value -> 'return_to_stock') <> 'boolean'
      )
  ) then
    raise exception 'Each refund line must provide return_to_stock as a boolean when supplied.'
      using errcode = '23514';
  end if;

  select sale.*
  into original_sale
  from public.sales sale
  where sale.id = target_sale_id
    and sale.organization_id = target_organization_id
    and sale.status = 'completed'
  for update;

  if original_sale.id is null then
    raise exception 'The completed sale was not found.' using errcode = 'P0002';
  end if;

  select employee.id
  into actor_employee_id
  from public.employees employee
  join public.employee_stores employee_store
    on employee_store.employee_id = employee.id
   and employee_store.organization_id = employee.organization_id
   and employee_store.store_id = original_sale.store_id
  join public.stores store
    on store.id = original_sale.store_id
   and store.organization_id = original_sale.organization_id
   and store.is_active
  where employee.organization_id = target_organization_id
    and employee.id = (target_actor->>'employeeId')::uuid
    and employee.status = 'active';

  if actor_employee_id is null then
    raise exception 'An active employee assignment for the original sale store is required.'
      using errcode = '42501';
  end if;

  canonical_payload := jsonb_build_object(
    'items', target_items,
    'payment_method_id', target_payment_method_id,
    'reason', normalized_reason,
    'reference_number', normalized_reference_number,
    'sale_id', target_sale_id
  );

  select
    request.actor_employee_id,
    request.request_payload,
    request.refund_id
  into
    existing_actor_employee_id,
    existing_payload,
    existing_refund_id
  from public.refund_requests request
  where request.organization_id = target_organization_id
    and request.idempotency_key = target_idempotency_key
  for update;

  if found then
    if existing_actor_employee_id is distinct from actor_employee_id
      or existing_payload is distinct from canonical_payload then
      raise exception 'This refund key was already used for a different request.'
        using errcode = '23505';
    end if;

    if existing_refund_id is null then
      raise exception 'The prior refund request did not complete. Try again with a new key.'
        using errcode = '40001';
    end if;

    return query
    select refund.id, refund.refund_number, refund.total_minor, true
    from public.refunds refund
    where refund.id = existing_refund_id
      and refund.organization_id = target_organization_id;
    return;
  end if;

  perform private.require_full_loyalty_refund_v1(target_organization_id,target_sale_id,target_items);
  select sum(i.line_total_minor::numeric) into sale_line_total
  from public.sale_items i where i.sale_id=target_sale_id and i.organization_id=target_organization_id;
  if sale_line_total is null or sale_line_total<=0 then
    raise exception 'The original sale has no supported valuation snapshot.' using errcode='23514';
  end if;
  select coalesce(sum(r.total_minor),0) into prior_sale_refund_minor from public.refunds r
  where r.organization_id=target_organization_id and r.sale_id=target_sale_id and r.status='completed';

  -- Lock stock projections in a stable order before the line loop. This keeps
  -- independent refunds from acquiring inventory locks in conflicting orders.
  perform 1
  from public.inventory_levels level
  join public.sale_items sale_item
    on sale_item.organization_id = level.organization_id
   and sale_item.product_id = level.product_id
   and sale_item.variant_id is not distinct from level.variant_id
  where level.organization_id = target_organization_id
    and level.store_id = original_sale.store_id
    and sale_item.sale_id = target_sale_id
    and sale_item.id in (
      select (item.value ->> 'sale_item_id')::uuid
      from jsonb_array_elements(target_items) as item(value)
    )
    and exists (
      select 1
      from public.inventory_movements movement
      where movement.organization_id = target_organization_id
        and movement.store_id = original_sale.store_id
        and movement.product_id = sale_item.product_id
        and movement.variant_id is not distinct from sale_item.variant_id
        and movement.movement_type = 'SALE'
        and movement.source_type = 'sale'
        and movement.source_id = target_sale_id
    )
  order by level.product_id, level.variant_id nulls first
  for update;

  insert into public.refund_requests (
    organization_id,
    actor_employee_id,
    idempotency_key,
    request_payload
  )
  values (
    target_organization_id,
    actor_employee_id,
    target_idempotency_key,
    canonical_payload
  );

  new_refund_number := nextval('private.tindio_refund_number_sequence'::regclass);

  insert into public.refunds (
    organization_id,
    sale_id,
    store_id,
    register_id,
    refunded_by_employee_id,
    refund_number,
    currency_code,
    reason
  )
  values (
    target_organization_id,
    target_sale_id,
    original_sale.store_id,
    original_sale.register_id,
    actor_employee_id,
    new_refund_number,
    original_sale.currency_code,
    normalized_reason
  )
  returning id into new_refund_id;

  for refund_item_value in
    select item.value
    from jsonb_array_elements(target_items) as item(value)
    order by item.value ->> 'sale_item_id'
  loop
    begin
      selected_sale_item_id := (refund_item_value ->> 'sale_item_id')::uuid;
      selected_quantity := (refund_item_value ->> 'quantity')::numeric;
      selected_return_to_stock := coalesce(
        (refund_item_value ->> 'return_to_stock')::boolean,
        true
      );
    exception
      when others then
        raise exception 'Each refund line needs a valid sale item and supported quantity.'
          using errcode = '23514';
    end;

    if selected_quantity is null or selected_quantity not between 0.001 and 10000 or selected_quantity<>trunc(selected_quantity,3) then
      raise exception 'Refund quantities must be between 0.001 and 10000 with at most three decimal places.'
        using errcode = '23514';
    end if;

    if selected_sale_item_id = any(seen_sale_item_ids) then
      raise exception 'Each sale item can only appear once in a refund.'
        using errcode = '23514';
    end if;
    seen_sale_item_ids := array_append(seen_sale_item_ids, selected_sale_item_id);

    select sale_item.*
    into original_item
    from public.sale_items sale_item
    where sale_item.id = selected_sale_item_id
      and sale_item.organization_id = target_organization_id
      and sale_item.sale_id = target_sale_id
    for update;

    if original_item.id is null then
      raise exception 'One or more selected items do not belong to this sale.'
        using errcode = '23514';
    end if;

    select coalesce(sum(refund_item.quantity), 0)::numeric
    into already_refunded_quantity
    from public.refund_items refund_item
    join public.refunds prior_refund
      on prior_refund.id = refund_item.refund_id
     and prior_refund.organization_id = refund_item.organization_id
    where refund_item.organization_id = target_organization_id
      and refund_item.sale_item_id = original_item.id
      and prior_refund.sale_id = target_sale_id
      and prior_refund.status = 'completed';

    if already_refunded_quantity + selected_quantity > original_item.quantity then
      raise exception 'This refund exceeds the quantity remaining on the original sale.'
        using errcode = '23514';
    end if;

    select v.allocation_minor,v.refund_minor into allocated_line_minor,selected_total_minor
    from private.refund_line_paid_value_v1(target_organization_id,target_sale_id,original_item.id,selected_quantity) v;

    insert into public.refund_items (
      organization_id,
      refund_id,
      sale_item_id,
      product_id,
      variant_id,
      product_name_snapshot,
      variant_name_snapshot,
      sku_snapshot,
      unit_snapshot,
      quantity,
      unit_price_minor,
      line_total_minor,
      returned_to_stock,
      valuation_basis_minor
    )
    values (
      target_organization_id,
      new_refund_id,
      original_item.id,
      original_item.product_id,
      original_item.variant_id,
      original_item.product_name_snapshot,
      original_item.variant_name_snapshot,
      original_item.sku_snapshot,
      original_item.unit_snapshot,
      selected_quantity,
      original_item.unit_price_minor,
      selected_total_minor,
      selected_return_to_stock,
      allocated_line_minor
    );

    calculated_total_minor := calculated_total_minor
      + selected_total_minor;

    if selected_return_to_stock and exists (
      select 1
      from public.inventory_movements movement
      where movement.organization_id = target_organization_id
        and movement.store_id = original_sale.store_id
        and movement.product_id = original_item.product_id
        and movement.variant_id is not distinct from original_item.variant_id
        and movement.movement_type = 'SALE'
        and movement.source_type = 'sale'
        and movement.source_id = target_sale_id
    ) then
      select level.quantity
      into current_quantity
      from public.inventory_levels level
      where level.organization_id = target_organization_id
        and level.store_id = original_sale.store_id
        and level.product_id = original_item.product_id
        and level.variant_id is not distinct from original_item.variant_id;

      if current_quantity is null then
        raise exception 'The stock projection is unavailable for a tracked sale item.'
          using errcode = '23514';
      end if;

      next_quantity := current_quantity + selected_quantity;

      update public.inventory_levels
      set
        quantity = next_quantity,
        updated_at = now()
      where organization_id = target_organization_id
        and store_id = original_sale.store_id
        and product_id = original_item.product_id
        and variant_id is not distinct from original_item.variant_id;

      insert into public.inventory_movements (
        organization_id,
        store_id,
        product_id,
        variant_id,
        quantity_delta,
        quantity_before,
        quantity_after,
        movement_type,
        actor_employee_id,
        reason,
        source_type,
        source_id
      )
      values (
        target_organization_id,
        original_sale.store_id,
        original_item.product_id,
        original_item.variant_id,
        selected_quantity,
        current_quantity,
        next_quantity,
        'REFUND',
        actor_employee_id,
        normalized_reason,
        'refund',
        new_refund_id
      );
    end if;
  end loop;

  if prior_sale_refund_minor+calculated_total_minor>original_sale.total_minor then
    raise exception 'Refunds cannot exceed the original paid sale total.' using errcode='23514';
  end if;

  cash_refund_minor:=calculated_total_minor-original_sale.loyalty_redemption_minor;
  if cash_refund_minor > 0 then
    if target_payment_method_id is null then
      raise exception 'Select the method used to return the payment.' using errcode = '23514';
    end if;

    select payment_method.*
    into payment_method_record
    from public.payment_methods payment_method
    join public.store_payment_methods store_payment_method
      on store_payment_method.organization_id = payment_method.organization_id
     and store_payment_method.payment_method_id = payment_method.id
     and store_payment_method.store_id = original_sale.store_id
     and store_payment_method.is_enabled
    where payment_method.organization_id = target_organization_id
      and payment_method.id = target_payment_method_id
      and payment_method.is_enabled
      and not payment_method.is_loyalty_redemption;

    if payment_method_record.id is null then
      raise exception 'Select an enabled payment method for the original sale store.'
        using errcode = '23514';
    end if;

    if payment_method_record.requires_reference and normalized_reference_number is null then
      raise exception 'A reference is required for this refund payment method.'
        using errcode = '23514';
    end if;

    insert into public.refund_payments (
      organization_id,
      refund_id,
      payment_method_id,
      payment_method_name_snapshot,
      payment_method_code_snapshot,
      payment_method_type_snapshot,
      amount_minor,
      reference_number
    )
    values (
      target_organization_id,
      new_refund_id,
      payment_method_record.id,
      payment_method_record.name,
      payment_method_record.code,
      payment_method_record.payment_type,
      cash_refund_minor,
      normalized_reference_number
    );
  end if;

  if original_sale.loyalty_redemption_minor>0 then
    select p.id into restored_payment_id from public.payments p join public.payment_methods m on m.id=p.payment_method_id and m.organization_id=p.organization_id
    where p.organization_id=target_organization_id and p.sale_id=target_sale_id and m.is_loyalty_redemption;
    insert into public.loyalty_transactions(organization_id,customer_id,sale_id,refund_id,entry_type,points_delta,note)
    values(target_organization_id,original_sale.customer_id,target_sale_id,new_refund_id,'REFUND_REDEMPTION_RESTORE',original_sale.loyalty_points_redeemed,'Original redeemed points restored for full-sale refund');
  end if;

  update public.refunds refund
  set total_minor = calculated_total_minor, loyalty_value_restored_minor=original_sale.loyalty_redemption_minor, loyalty_points_restored=original_sale.loyalty_points_redeemed, loyalty_payment_id=restored_payment_id
  where refund.id = new_refund_id
    and refund.organization_id = target_organization_id;

  update public.refund_requests request
  set
    state = 'completed',
    refund_id = new_refund_id,
    completed_at = now()
  where request.organization_id = target_organization_id
    and request.idempotency_key = target_idempotency_key;

  return query
  select new_refund_id, new_refund_number, calculated_total_minor, false;
end;
$$;

commit;
