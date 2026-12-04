-- Full remaining return for fractional sale snapshots. Whole-unit partial returns remain supported.
-- Requires0084. Numeric expansion preserves every existing integer quantity.
begin;
alter table public.refund_items alter column quantity type numeric(14,3) using quantity::numeric(14,3);
alter table public.refund_items drop constraint refund_items_quantity_bounds;
alter table public.refund_items add constraint refund_items_quantity_bounds check(quantity>=0.001 and quantity<=10000);

create function private.refund_line_paid_value_v1(org uuid,target_sale uuid,item_id uuid,quantity numeric)
returns table(allocation_minor bigint,refund_minor bigint)
language plpgsql security definer set search_path='' as $valuation$
declare sale public.sales%rowtype;item public.sale_items%rowtype;weights numeric;preceding numeric;
 prior_quantity numeric;prior_minor bigint;
begin
 select * into sale from public.sales s where s.id=target_sale and s.organization_id=org and s.status='completed';
 select * into item from public.sale_items i where i.id=item_id and i.sale_id=target_sale and i.organization_id=org;
 if sale.id is null or item.id is null or quantity is null or quantity not between 0.001 and 10000 or quantity<>trunc(quantity,3) then
  raise exception 'Refund valuation needs a completed sale and valid item quantity.' using errcode='23514';end if;
 if sale.loyalty_redemption_minor>0 or exists(select 1 from public.payments p join public.payment_methods m
  on m.id=p.payment_method_id and m.organization_id=p.organization_id
  where p.sale_id=target_sale and p.organization_id=org and m.is_loyalty_redemption) then
  raise exception 'Loyalty-funded refunds require point restoration and cannot be returned as cash.' using errcode='23514';end if;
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


-- Keep the private integer signature as a compatibility adapter.
create or replace function private.refund_line_paid_value_v1(org uuid,target_sale uuid,item_id uuid,quantity integer)
returns table(allocation_minor bigint,refund_minor bigint) language sql security definer set search_path=''
as $compat$select * from private.refund_line_paid_value_v1(org,target_sale,item_id,quantity::numeric)$compat$;

create or replace function public.quote_refund_sale_v1(target_organization_id uuid,target_sale_id uuid,target_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $quote$
declare context record;result jsonb;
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
 return jsonb_build_object('totalMinor',context.amount_minor,'lineTotals',result);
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

  select payment_method.requires_reference into requires_reference
  from public.payment_methods payment_method
  join public.store_payment_methods store_method
    on store_method.organization_id = payment_method.organization_id
   and store_method.payment_method_id = payment_method.id
   and store_method.store_id = target_store_id
   and store_method.is_enabled
  where payment_method.organization_id = target_organization_id
    and payment_method.id = target_payment_method_id
    and payment_method.is_enabled;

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

CREATE OR REPLACE FUNCTION private.get_pos_receipt_history_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_query" "text" DEFAULT NULL::"text", "target_before_receipt_number" bigint DEFAULT NULL::bigint, "target_limit" integer DEFAULT 25) RETURNS TABLE("receipt_id" "uuid", "sale_id" "uuid", "receipt_number" bigint, "issued_at" timestamp with time zone, "store_id" "uuid", "register_id" "uuid", "store_name" "text", "register_name" "text", "cashier_name" "text", "total_minor" bigint, "currency_code" "text", "refund_total_minor" bigint, "refund_count" bigint, "has_refundable_quantity" boolean, "payment_methods" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  actor_employee_id uuid;
  normalized_query text := nullif(btrim(target_query), '');
  normalized_receipt_query text;
  receipt_query_is_numeric boolean := false;
  can_access_store_receipts boolean := false;
begin
  if target_organization_id is null
    or target_limit is null
    or target_limit not between 1 and 50
    or (target_before_receipt_number is not null and target_before_receipt_number < 1)
    or (normalized_query is not null and char_length(normalized_query) > 100) then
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

  if normalized_query ~ '^#?[0-9]+$' then
    receipt_query_is_numeric := true;
    normalized_receipt_query := ltrim(regexp_replace(normalized_query, '^#', ''), '0');
    if normalized_receipt_query = '' then normalized_receipt_query := '0'; end if;
  end if;

  return query
  select
    receipt.id,
    sale.id,
    receipt.receipt_number,
    receipt.issued_at,
    sale.store_id,
    sale.register_id,
    sale.store_name_snapshot,
    sale.register_name_snapshot,
    sale.cashier_name_snapshot,
    sale.total_minor,
    sale.currency_code,
    refund_summary.total_minor,
    refund_summary.refund_count,
    quantity_summary.has_refundable_quantity,
    payment_summary.methods
  from public.receipts receipt
  join public.sales sale
    on sale.id = receipt.sale_id
   and sale.organization_id = receipt.organization_id
  left join lateral (
    select
      coalesce(sum(refund.total_minor), 0)::bigint as total_minor,
      count(refund.id)::bigint as refund_count
    from public.refunds refund
    where refund.organization_id = target_organization_id
      and refund.sale_id = sale.id
      and refund.status = 'completed'
  ) refund_summary on true
  left join lateral (
    select coalesce(bool_or(
      sale_item.quantity > coalesce(refund_quantity.total_quantity, 0)
    ), false) as has_refundable_quantity
    from public.sale_items sale_item
    left join lateral (
      select coalesce(sum(refund_item.quantity), 0)::numeric as total_quantity
      from public.refund_items refund_item
      join public.refunds refund
        on refund.id = refund_item.refund_id
       and refund.organization_id = refund_item.organization_id
       and refund.status = 'completed'
      where refund_item.organization_id = target_organization_id
        and refund.sale_id = sale.id
        and refund_item.sale_item_id = sale_item.id
    ) refund_quantity on true
    where sale_item.organization_id = target_organization_id
      and sale_item.sale_id = sale.id
  ) quantity_summary on true
  left join lateral (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', payment.payment_method_name_snapshot,
      'type', payment.payment_method_type_snapshot
    ) order by payment.created_at), '[]'::jsonb) as methods
    from public.payments payment
    where payment.organization_id = target_organization_id
      and payment.sale_id = sale.id
  ) payment_summary on true
  where receipt.organization_id = target_organization_id
 and (target_actor->>'kind'='HUMAN_ACCOUNT' or (sale.store_id=(target_actor->>'storeId')::uuid and sale.register_id=(target_actor->>'registerId')::uuid))
    and exists (
      select 1
      from public.employee_stores employee_store
      where employee_store.organization_id = target_organization_id
        and employee_store.employee_id = actor_employee_id
        and employee_store.store_id = sale.store_id
    )
    and (sale.cashier_employee_id = actor_employee_id or can_access_store_receipts)
    and (target_before_receipt_number is null or receipt.receipt_number < target_before_receipt_number)
    and (
      normalized_query is null
      or (
        receipt_query_is_numeric
        and ltrim(receipt.receipt_number::text, '0') = normalized_receipt_query
      )
      or (
        not receipt_query_is_numeric
        and (
          sale.store_name_snapshot ilike '%' || normalized_query || '%'
          or sale.register_name_snapshot ilike '%' || normalized_query || '%'
          or sale.cashier_name_snapshot ilike '%' || normalized_query || '%'
        )
      )
    )
  -- Receipt number is the cursor, so it must remain the leading sort key.
  order by receipt.receipt_number desc, receipt.issued_at desc
  limit target_limit;
end;
$_$;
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

  -- Loyalty tender is not cash. Keep exact historical replays above, but
  -- refuse new refunds until points restoration can be accounted for atomically.
  if original_sale.loyalty_redemption_minor > 0 or exists (
    select 1 from public.payments p join public.payment_methods m
      on m.id=p.payment_method_id and m.organization_id=p.organization_id
    where p.sale_id=target_sale_id and p.organization_id=target_organization_id
      and m.is_loyalty_redemption
  ) then
    raise exception 'Loyalty-funded refunds require point restoration and cannot be returned as cash.' using errcode='23514';
  end if;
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

  if calculated_total_minor > 0 then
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
      calculated_total_minor,
      normalized_reference_number
    );
  end if;

  update public.refunds refund
  set total_minor = calculated_total_minor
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
