-- Preserve sale/refund history. New refunds use the paid sale allocation;
-- unit_price_minor remains the original display snapshot, not a net refund quote.
-- Additive column keeps old readers/writers compatible. Historical rows retain
-- their original unit-price invariant. No merchant rows are rewritten.
begin;
alter table public.refund_items add column valuation_basis_minor bigint;
alter table public.refund_items drop constraint refund_items_total_math;
alter table public.refund_items add constraint refund_items_total_math check (
 (valuation_basis_minor is null and line_total_minor=unit_price_minor*quantity)
 or (valuation_basis_minor is not null and valuation_basis_minor>=0 and line_total_minor<=valuation_basis_minor)
);
comment on column public.refund_items.valuation_basis_minor is 'Original sale-line paid allocation for new refunds; NULL preserves legacy unit-price valuation. Cumulative refund limits are enforced by the locked canonical writer.';

-- One valuation authority for approval thresholds, UI quotes and refund writes.
create function private.refund_line_paid_value_v1(org uuid,target_sale uuid,item_id uuid,quantity integer)
returns table(allocation_minor bigint,refund_minor bigint)
language plpgsql security definer set search_path='' as $valuation$
declare sale public.sales%rowtype;item public.sale_items%rowtype;weights numeric;preceding numeric;
 prior_quantity numeric;prior_minor bigint;
begin
 select * into sale from public.sales s where s.id=target_sale and s.organization_id=org and s.status='completed';
 select * into item from public.sale_items i where i.id=item_id and i.sale_id=target_sale and i.organization_id=org;
 if sale.id is null or item.id is null or quantity is null or quantity not between 1 and 10000 then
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
 refund_minor:=round(allocation_minor::numeric*(prior_quantity+quantity)/item.quantity)::bigint-prior_minor;
 if refund_minor<0 or prior_minor>allocation_minor then
  raise exception 'Prior refunds exceed the original paid allocation; reconciliation is required.' using errcode='23514';end if;
 return next;
end;$valuation$;
revoke all on function private.refund_line_paid_value_v1(uuid,uuid,uuid,integer)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;

create function public.quote_refund_sale_v1(target_organization_id uuid,target_sale_id uuid,target_items jsonb)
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
 cross join lateral private.refund_line_paid_value_v1(target_organization_id,target_sale_id,(i.value->>'sale_item_id')::uuid,(i.value->>'quantity')::integer) v;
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
  target_quantity integer;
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
        target_quantity := (target_item ->> 'quantity')::integer;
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

CREATE OR REPLACE FUNCTION "private"."authorize_sensitive_operation"("target_organization_id" "uuid", "target_operation_code" "text", "target_approval_request_id" "uuid", "target_expected_payload" "jsonb", "target_execution_idempotency_key" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
  required_permission text;
  decision text;
  context record;
  recorded_refund record;
begin
  actor_employee_id := private.current_employee_id(target_organization_id);
  required_permission := private.approval_operation_permission(target_operation_code);
  if actor_employee_id is null or required_permission is null then
    raise exception 'You are not authorized for this operation.' using errcode = '42501';
  end if;

  -- Exact retries use their recorded payout before any remaining-quantity or
  -- loyalty eligibility calculation. Approval/permission checks below still run.
  if target_operation_code='sales.refund' and target_execution_idempotency_key is not null then
    select q.actor_employee_id,q.request_payload,q.refund_id,r.total_minor,s.store_id,s.register_id
    into recorded_refund from public.refund_requests q
    left join public.refunds r on r.id=q.refund_id and r.organization_id=q.organization_id
    left join public.sales s on s.id=r.sale_id and s.organization_id=r.organization_id
    where q.organization_id=target_organization_id and q.idempotency_key=target_execution_idempotency_key;
    if found then
      if recorded_refund.actor_employee_id is distinct from actor_employee_id
        or recorded_refund.request_payload is distinct from (target_expected_payload-'receipt_id'-'receipt_number') then
        raise exception 'This refund key was already used for a different request.' using errcode='23505';end if;
      if recorded_refund.refund_id is null or recorded_refund.total_minor is null then
        raise exception 'The prior refund request did not complete. Try again with a new key.' using errcode='40001';end if;
      select recorded_refund.store_id as store_id,recorded_refund.register_id as register_id,recorded_refund.total_minor as amount_minor into context;
    else
      select * into context from private.resolve_approval_context(target_organization_id,target_operation_code,target_expected_payload);
    end if;
  else
    select * into context from private.resolve_approval_context(target_organization_id,target_operation_code,target_expected_payload);
  end if;
  decision := private.approval_decision(target_organization_id, target_operation_code, context.amount_minor);

  if decision = 'DENIED'
    and not (
      private.employee_has_permission(target_organization_id, actor_employee_id, 'approvals.bypass')
      and private.employee_has_permission(target_organization_id, actor_employee_id, required_permission)
    ) then
    raise exception 'This operation is disabled by the organization approval rule.' using errcode = '42501';
  end if;

  if decision = 'APPROVAL_REQUIRED'
    and not (
      private.employee_has_permission(target_organization_id, actor_employee_id, 'approvals.bypass')
      and private.employee_has_permission(target_organization_id, actor_employee_id, required_permission)
    ) then
    if target_approval_request_id is null then
      raise exception 'Manager approval is required for this operation.' using errcode = '42501';
    end if;
    perform private.activate_manager_approval(
      target_organization_id,
      target_approval_request_id,
      target_operation_code,
      target_expected_payload,
      target_execution_idempotency_key
    );
    return;
  end if;

  if target_approval_request_id is not null then
    perform private.activate_manager_approval(
      target_organization_id,
      target_approval_request_id,
      target_operation_code,
      target_expected_payload,
      target_execution_idempotency_key
    );
    return;
  end if;

  if not private.employee_has_permission(target_organization_id, actor_employee_id, required_permission) then
    raise exception 'Manager approval is required for this operation.' using errcode = '42501';
  end if;
end;
$$;

-- Match the existing station convention: unit price includes selected modifiers.
CREATE OR REPLACE FUNCTION private.checkout_advanced_sale_v2_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb", "target_customer_id" "uuid", "target_loyalty_redemption_points" integer, "target_discount_id" "uuid", "target_tax_rate_id" "uuid", "target_dining_option_id" "uuid", "target_open_ticket_id" "uuid",target_approval_request_id uuid,target_expected_total_minor bigint) RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  approval_payload jsonb; approval_rule text;
  actor_employee_id uuid; existing_request public.advanced_checkout_requests%rowtype; request_payload jsonb;
  selected_customer public.customers%rowtype; loyalty_program public.loyalty_programs%rowtype;
  selected_discount public.discounts%rowtype; selected_tax public.tax_rates%rowtype; selected_dining public.dining_options%rowtype;
  selected_ticket public.open_tickets%rowtype; selected_fake_method record; selected_payment record;
  normalized_items jsonb; quoted_lines jsonb := '[]'::jsonb; line jsonb; option_ids jsonb; option_snapshot jsonb;
  product_name text; variant_name text; sku text; item_unit text; base_price bigint; modifier_price bigint; quantity numeric(14, 3);
  subtotal bigint := 0; discount_total bigint := 0; tax_total bigint := 0; grand_total bigint; tax_inclusive boolean := false;
  loyalty_payment_method_id uuid; redemption_minor bigint := 0; earned_points integer := 0; customer_balance integer := 0;
  decorated_payments jsonb; synthetic_payment jsonb; synthetic_key uuid; checkout_result record; new_payment_summary jsonb := '[]'::jsonb;
  paid_total bigint := 0; change_total bigint := 0; remaining bigint; applied bigint; tendered bigint; payment_change bigint;
  payment_method_id uuid; payment_name text; payment_code text; payment_type text; payment_requires_reference boolean; payment_is_loyalty boolean;
  payment_reference text; payment_note text; requested_amount bigint; receipt_value bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text||':account-checkout:'||target_idempotency_key::text,0));
  if target_organization_id is null or target_store_id is null or target_register_id is null or target_idempotency_key is null then
    raise exception 'A store, register, and checkout key are required.' using errcode = '23514';
  end if;
  if (select (target_actor->>'employeeId')::uuid) is null or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create')) then
    raise exception 'Sales permission is required.' using errcode = '42501';
  end if;
  if target_items is null or jsonb_typeof(target_items) <> 'array' or jsonb_array_length(target_items) not between 1 and 100
    or target_payments is null or jsonb_typeof(target_payments) <> 'array' or jsonb_array_length(target_payments) not between 0 and 10
    or (jsonb_array_length(target_payments)=0 and coalesce(target_loyalty_redemption_points,0)=0) then
    raise exception 'Checkout items and payments must contain between 1 and their supported limit.' using errcode = '23514';
  end if;
  if coalesce(target_loyalty_redemption_points, 0) not between 0 and 100000000 then
    raise exception 'Loyalty redemption points must be between 0 and 100,000,000.' using errcode = '23514';
  end if;

  select employee.id into actor_employee_id from public.employees employee
  join public.employee_stores es on es.employee_id = employee.id and es.organization_id = employee.organization_id and es.store_id = target_store_id
  join public.registers register on register.id = target_register_id and register.organization_id = employee.organization_id and register.store_id = target_store_id and register.is_active
  where employee.organization_id = target_organization_id and employee.id = (target_actor->>'employeeId')::uuid and employee.status = 'active';
  if actor_employee_id is null then raise exception 'An active assigned employee and register are required.' using errcode = '42501'; end if;

  request_payload := jsonb_build_object('items', target_items, 'payments', target_payments, 'store_id', target_store_id, 'register_id', target_register_id, 'customer_id', target_customer_id, 'loyalty_redemption_points', coalesce(target_loyalty_redemption_points, 0), 'discount_id', target_discount_id, 'tax_rate_id', target_tax_rate_id, 'dining_option_id', target_dining_option_id, 'open_ticket_id', target_open_ticket_id,'discount_approval_id',target_approval_request_id,'expected_total_minor',target_expected_total_minor);
  if target_actor->>'kind'<>'HUMAN_ACCOUNT' then request_payload:=request_payload||jsonb_build_object('operator_session_id',target_actor->'sessionId','device_id',target_actor->'deviceId');end if;
  select * into existing_request from public.advanced_checkout_requests request where request.organization_id = target_organization_id and request.idempotency_key = target_idempotency_key for update;
  if found then
    if existing_request.actor_employee_id is distinct from actor_employee_id or existing_request.request_payload is distinct from request_payload then raise exception 'This checkout key was already used for a different request.' using errcode = '23505'; end if;
    if existing_request.sale_id is null then raise exception 'The prior checkout did not finish. Try again with a new checkout key.' using errcode = '40001'; end if;
    select receipt.receipt_number into receipt_value from public.receipts receipt where receipt.sale_id = existing_request.sale_id and receipt.organization_id = target_organization_id;
    select coalesce(jsonb_agg(jsonb_build_object('payment_method_id', payment.payment_method_id, 'name', payment.payment_method_name_snapshot, 'code', payment.payment_method_code_snapshot, 'type', payment.payment_method_type_snapshot, 'amount_minor', payment.amount_minor, 'amount_tendered_minor', payment.amount_tendered_minor, 'change_given_minor', payment.change_given_minor, 'reference_number', payment.reference_number, 'note', payment.note) order by payment.created_at, payment.id), '[]'::jsonb) into new_payment_summary from public.payments payment where payment.sale_id = existing_request.sale_id and payment.organization_id = target_organization_id;
    return query select sale.id, receipt_value, sale.total_minor, coalesce((select sum(payment.change_given_minor) from public.payments payment where payment.sale_id = sale.id), 0)::bigint, new_payment_summary, true from public.sales sale where sale.id = existing_request.sale_id and sale.organization_id = target_organization_id;
    return;
  end if;
  if target_actor->>'kind'='HUMAN_ACCOUNT' and exists(select 1 from private.account_checkout_cancellations c where c.organization_id=target_organization_id and c.idempotency_key=target_idempotency_key and c.employee_id=actor_employee_id) then raise exception 'This original checkout was cancelled. Start a new checkout key.' using errcode='23514';end if;
  perform private.require_actor_pos_shift_v1(target_actor,
    target_organization_id,
    target_store_id,
    target_register_id
  );

  insert into public.advanced_checkout_requests (organization_id, actor_employee_id, idempotency_key, request_payload) values (target_organization_id, actor_employee_id, target_idempotency_key, request_payload);

  select jsonb_agg(jsonb_build_object('product_id', item.value -> 'product_id', 'variant_id', coalesce(item.value -> 'variant_id', 'null'::jsonb), 'quantity', item.value -> 'quantity', 'unit_price_minor', coalesce(item.value -> 'unit_price_minor', 'null'::jsonb)) order by item.ordinality) into normalized_items from jsonb_array_elements(target_items) with ordinality item(value, ordinality);
  perform private.quote_checkout_subtotal(target_organization_id, target_store_id, normalized_items);

  for line in select value from jsonb_array_elements(target_items) loop
    if jsonb_typeof(line -> 'product_id') <> 'string' or coalesce(line ->> 'quantity', '') !~ '^(?:0|[1-9][0-9]{0,3})([.][0-9]{1,3})?' then raise exception 'Each checkout item must have valid item references and quantity.' using errcode = '23514'; end if;
    quantity := (line ->> 'quantity')::numeric(14, 3);
    if quantity <= 0 then raise exception 'Each checkout item must have a quantity greater than zero.' using errcode = '23514'; end if;
    if line ? 'item_note' and (
      jsonb_typeof(line -> 'item_note') <> 'string'
      or char_length(btrim(line ->> 'item_note')) not between 1 and 500
    ) then
      raise exception 'Item notes must contain between 1 and 500 characters.' using errcode = '23514';
    end if;
    if quantity <= 0 then raise exception 'Each checkout item must have a quantity greater than zero.' using errcode = '23514'; end if;
    if nullif(line ->> 'variant_id', '') is null then
      select product.name, null::text, product.sku, product.unit, coalesce(setting.price_override_minor, product.price_minor) into product_name, variant_name, sku, item_unit, base_price from public.products product join public.product_store_settings setting on setting.organization_id = product.organization_id and setting.product_id = product.id and setting.store_id = target_store_id and setting.is_available where product.id = (line ->> 'product_id')::uuid and product.organization_id = target_organization_id and product.status = 'active' and product.product_type = 'simple';
    else
      select product.name, variant.name, variant.sku, product.unit, variant.price_minor into product_name, variant_name, sku, item_unit, base_price from public.products product join public.product_store_settings setting on setting.organization_id = product.organization_id and setting.product_id = product.id and setting.store_id = target_store_id and setting.is_available join public.product_variants variant on variant.id = (line ->> 'variant_id')::uuid and variant.product_id = product.id and variant.organization_id = product.organization_id and variant.is_active where product.id = (line ->> 'product_id')::uuid and product.organization_id = target_organization_id and product.status = 'active' and product.product_type = 'variable';
    end if;
    if base_price is null then raise exception 'Every checkout item must be active and available at this store.' using errcode = '23514'; end if;
    if quantity <> trunc(quantity) and not exists (select 1 from public.products product where product.id = (line ->> 'product_id')::uuid and product.organization_id = target_organization_id and product.allow_fractional_quantity) then raise exception 'This product must be sold in whole units.' using errcode = '23514'; end if;
    if exists (select 1 from public.products product where product.id = (line ->> 'product_id')::uuid and product.organization_id = target_organization_id and product.is_variable_price) then
      if jsonb_typeof(line -> 'unit_price_minor') <> 'number' or coalesce(line ->> 'unit_price_minor', '') !~ '^[1-9][0-9]{0,9}$' then raise exception 'Enter a supported manual price for this product.' using errcode = '23514'; end if;
      base_price := (line ->> 'unit_price_minor')::bigint;
    elsif line ? 'unit_price_minor' and line -> 'unit_price_minor' <> 'null'::jsonb then
      raise exception 'Manual pricing is not enabled for this product.' using errcode = '23514';
    end if;
    option_ids := coalesce(line -> 'modifier_option_ids', '[]'::jsonb);
    if jsonb_typeof(option_ids) <> 'array' or jsonb_array_length(option_ids) > 50 or exists (select 1 from jsonb_array_elements(option_ids) option where jsonb_typeof(option) <> 'string' or option #>> '{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then raise exception 'Modifier selections are invalid.' using errcode = '23514'; end if;
    if (select count(*) from jsonb_array_elements_text(option_ids)) <> (select count(distinct value) from jsonb_array_elements_text(option_ids)) then raise exception 'Choose each modifier option only once.' using errcode = '23514'; end if;
    if exists (select 1 from jsonb_array_elements_text(option_ids) selected(option_id) left join public.modifier_options option on option.id = selected.option_id::uuid and option.organization_id = target_organization_id and option.is_active left join public.product_modifier_groups assignment on assignment.modifier_group_id = option.modifier_group_id and assignment.organization_id = option.organization_id and assignment.product_id = (line ->> 'product_id')::uuid where option.id is null or assignment.product_id is null) then raise exception 'One or more modifiers are unavailable for this product.' using errcode = '23514'; end if;
    if exists (select 1 from public.product_modifier_groups assignment join public.modifier_groups grp on grp.id = assignment.modifier_group_id and grp.organization_id = assignment.organization_id and grp.is_active left join public.modifier_options option on option.modifier_group_id = grp.id and option.organization_id = grp.organization_id and option.is_active and option.id in (select value::uuid from jsonb_array_elements_text(option_ids)) where assignment.organization_id = target_organization_id and assignment.product_id = (line ->> 'product_id')::uuid group by grp.id, grp.min_selections, grp.max_selections having count(option.id) < grp.min_selections or count(option.id) > grp.max_selections) then raise exception 'Choose the required number of options for each modifier group.' using errcode = '23514'; end if;
    select coalesce(sum(option.price_adjustment_minor), 0)::bigint, coalesce(jsonb_agg(jsonb_build_object('id', option.id, 'name', option.name, 'price_adjustment_minor', option.price_adjustment_minor) order by option.sort_order, lower(option.name)), '[]'::jsonb) into modifier_price, option_snapshot from public.modifier_options option where option.id in (select value::uuid from jsonb_array_elements_text(option_ids));
    subtotal := subtotal + round((base_price + modifier_price)::numeric * quantity)::bigint;
    quoted_lines := quoted_lines || jsonb_build_array(jsonb_build_object('product_id', line ->> 'product_id', 'variant_id', nullif(line ->> 'variant_id', ''), 'quantity', quantity, 'product_name', product_name, 'variant_name', variant_name, 'sku', sku, 'unit', item_unit, 'base_price_minor', base_price, 'modifier_total_minor', modifier_price, 'modifiers', option_snapshot, 'item_note', nullif(btrim(line ->> 'item_note'), '')));
  end loop;
  if subtotal <= 0 then raise exception 'A checkout total must be greater than zero.' using errcode = '23514'; end if;

  if target_discount_id is not null then select * into selected_discount from public.discounts discount where discount.id = target_discount_id and discount.organization_id = target_organization_id and discount.is_active for key share; if selected_discount.id is null then raise exception 'The selected discount is not active.' using errcode = '23514'; end if; discount_total := case when selected_discount.discount_type = 'percentage' then round(subtotal::numeric * selected_discount.percentage_bps / 10000)::bigint else selected_discount.amount_minor end; discount_total := least(discount_total, subtotal); end if;

  if target_tax_rate_id is not null then select * into selected_tax from public.tax_rates tax where tax.id = target_tax_rate_id and tax.organization_id = target_organization_id and tax.is_active for key share; elsif exists (select 1 from public.tax_rates tax where tax.organization_id = target_organization_id and tax.is_active and tax.is_default) then select * into selected_tax from public.tax_rates tax where tax.organization_id = target_organization_id and tax.is_active and tax.is_default for key share; end if;
  if selected_tax.id is not null then tax_inclusive := selected_tax.is_inclusive; tax_total := case when tax_inclusive then round((subtotal - discount_total)::numeric * selected_tax.rate_bps / (10000 + selected_tax.rate_bps))::bigint else round((subtotal - discount_total)::numeric * selected_tax.rate_bps / 10000)::bigint end; end if;
  grand_total := subtotal - discount_total + case when tax_inclusive then 0 else tax_total end;
  if grand_total <= 0 then raise exception 'The discount leaves no balance to collect.' using errcode = '23514'; end if;
  if target_dining_option_id is not null then select * into selected_dining from public.dining_options option where option.id = target_dining_option_id and option.organization_id = target_organization_id and option.is_active for key share; if selected_dining.id is null then raise exception 'The selected dining option is not active.' using errcode = '23514'; end if; end if;
  if target_open_ticket_id is not null then select * into selected_ticket from public.open_tickets ticket where ticket.id = target_open_ticket_id and ticket.organization_id = target_organization_id and ticket.store_id = target_store_id and ticket.register_id = target_register_id and ticket.status = 'open' for update; if selected_ticket.id is null then raise exception 'The selected open ticket is no longer available.' using errcode = '23514'; end if; end if;

  if target_customer_id is null and coalesce(target_loyalty_redemption_points, 0) > 0 then raise exception 'Assign a customer before redeeming loyalty points.' using errcode = '23514'; end if;
  if target_customer_id is not null then
    select * into selected_customer from public.customers customer where customer.id = target_customer_id and customer.organization_id = target_organization_id and customer.status = 'active' for update; if selected_customer.id is null then raise exception 'The selected customer is not active in this organization.' using errcode = '23514'; end if;
    select * into loyalty_program from public.loyalty_programs program where program.organization_id = target_organization_id for key share;
    if coalesce(target_loyalty_redemption_points, 0) > 0 then
      if loyalty_program.organization_id is null or not loyalty_program.is_enabled then raise exception 'Loyalty redemption is currently disabled.' using errcode = '23514'; end if;
      if target_loyalty_redemption_points < loyalty_program.minimum_redemption_points then raise exception 'This redemption is below the program minimum.' using errcode = '23514'; end if;
      select coalesce(sum(transaction.points_delta), 0)::integer into customer_balance from public.loyalty_transactions transaction where transaction.organization_id = target_organization_id and transaction.customer_id = target_customer_id; if customer_balance < target_loyalty_redemption_points then raise exception 'The customer does not have enough loyalty points.' using errcode = '23514'; end if;
      redemption_minor := target_loyalty_redemption_points::bigint * loyalty_program.redemption_value_minor; if redemption_minor > grand_total then raise exception 'Loyalty points cannot exceed this sale total.' using errcode = '23514'; end if;
      select method.id into loyalty_payment_method_id from public.payment_methods method join public.store_payment_methods store_method on store_method.organization_id = method.organization_id and store_method.payment_method_id = method.id and store_method.store_id = target_store_id and store_method.is_enabled where method.organization_id = target_organization_id and method.is_loyalty_redemption and method.is_enabled for key share; if loyalty_payment_method_id is null then raise exception 'Loyalty redemption is not enabled for this store.' using errcode = '23514'; end if;
    end if;
  end if;
  if redemption_minor > 0 then
    if jsonb_array_length(target_payments) >= 10 then raise exception 'Use at most nine customer payment entries when redeeming loyalty points.' using errcode = '23514'; end if;
    decorated_payments := jsonb_build_array(jsonb_build_object('payment_method_id', loyalty_payment_method_id, 'amount_minor', redemption_minor, '_tindio_loyalty', true)) || target_payments;
  else decorated_payments := target_payments; end if;

  approval_payload:=private.quote_account_discount_v1_for_actor_v1(target_actor,target_organization_id,target_store_id,target_register_id,target_idempotency_key,target_items,target_payments,target_customer_id,target_loyalty_redemption_points,target_discount_id,target_tax_rate_id,target_dining_option_id,target_open_ticket_id);
  if target_expected_total_minor is null or grand_total is distinct from target_expected_total_minor then raise exception 'The reviewed sale total changed.' using errcode='23514';end if;
  if target_discount_id is not null then
    if not private.employee_has_permission(target_organization_id,actor_employee_id,'discounts.apply') then raise exception 'Discount permission required.' using errcode='42501';end if;
    approval_rule:=private.approval_decision(target_organization_id,'discounts.apply',discount_total);
    if approval_rule='DENIED' then raise exception 'Discount denied by current policy.' using errcode='42501';end if;
    if approval_rule='APPROVAL_REQUIRED' then perform private.consume_station_discount_approval_v1(target_organization_id,target_approval_request_id,approval_payload,target_idempotency_key);end if;
  end if;
  select method.id, method.payment_type, method.requires_reference into selected_fake_method from public.payment_methods method join public.store_payment_methods store_method on store_method.organization_id = method.organization_id and store_method.payment_method_id = method.id and store_method.store_id = target_store_id and store_method.is_enabled where method.organization_id = target_organization_id and method.is_enabled and not method.is_loyalty_redemption order by method.sort_order, method.created_at limit 1 for key share; if selected_fake_method.id is null then raise exception 'No standard payment method is enabled for this store.' using errcode = '23514'; end if;
  synthetic_payment := jsonb_build_object('payment_method_id', selected_fake_method.id) || case when selected_fake_method.payment_type = 'CASH' then jsonb_build_object('amount_tendered_minor', private.quote_checkout_subtotal(target_organization_id, target_store_id, normalized_items)) else jsonb_build_object('amount_minor', private.quote_checkout_subtotal(target_organization_id, target_store_id, normalized_items)) end || case when selected_fake_method.requires_reference then jsonb_build_object('reference_number', 'TINDIO-INTERNAL') else '{}'::jsonb end;
  synthetic_key := (substr(md5('tindio-advanced:' || target_idempotency_key::text), 1, 8) || '-' || substr(md5('tindio-advanced:' || target_idempotency_key::text), 9, 4) || '-' || substr(md5('tindio-advanced:' || target_idempotency_key::text), 13, 4) || '-' || substr(md5('tindio-advanced:' || target_idempotency_key::text), 17, 4) || '-' || substr(md5('tindio-advanced:' || target_idempotency_key::text), 21, 12))::uuid;
  select * into checkout_result from private.checkout_sale_for_actor_v1(target_actor,target_organization_id, target_store_id, target_register_id, synthetic_key, normalized_items, jsonb_build_array(synthetic_payment));
  if checkout_result.was_replayed then raise exception 'The internal checkout was unexpectedly replayed. Start a new checkout.' using errcode = '40001'; end if;

  delete from public.payments payment where payment.sale_id = checkout_result.sale_id and payment.organization_id = target_organization_id;
  delete from public.sale_items sale_item where sale_item.sale_id = checkout_result.sale_id and sale_item.organization_id = target_organization_id;
  for line in select value from jsonb_array_elements(quoted_lines) loop
    insert into public.sale_items (organization_id, sale_id, product_id, variant_id, product_name_snapshot, variant_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price_minor, modifier_total_minor, modifiers_snapshot, item_note, line_total_minor)
    values (target_organization_id, checkout_result.sale_id, (line ->> 'product_id')::uuid, nullif(line ->> 'variant_id', '')::uuid, line ->> 'product_name', nullif(line ->> 'variant_name', ''), nullif(line ->> 'sku', ''), line ->> 'unit', (line ->> 'quantity')::numeric(14, 3), (line ->> 'base_price_minor')::bigint + (line ->> 'modifier_total_minor')::bigint, (line ->> 'modifier_total_minor')::bigint, line -> 'modifiers', nullif(btrim(line ->> 'item_note'), ''), round(((line ->> 'base_price_minor')::bigint + (line ->> 'modifier_total_minor')::bigint)::numeric * (line ->> 'quantity')::numeric(14, 3))::bigint);
  end loop;
  update public.sales sale set subtotal_minor = subtotal, discount_minor = discount_total, tax_minor = tax_total, tax_is_inclusive = tax_inclusive, total_minor = grand_total, discount_id = selected_discount.id, discount_name_snapshot = selected_discount.name, tax_rate_id = selected_tax.id, tax_name_snapshot = selected_tax.name, dining_option_id = selected_dining.id, dining_option_name_snapshot = selected_dining.name, open_ticket_id = selected_ticket.id, customer_id = target_customer_id, loyalty_redemption_minor = redemption_minor, loyalty_points_redeemed = coalesce(target_loyalty_redemption_points, 0) where sale.id = checkout_result.sale_id and sale.organization_id = target_organization_id;

  for selected_payment in select value, ordinality from jsonb_array_elements(decorated_payments) with ordinality payment(value, ordinality) order by ordinality loop
    remaining := grand_total - paid_total; if remaining <= 0 then raise exception 'No additional payment is needed for this sale.' using errcode = '23514'; end if;
    if jsonb_typeof(selected_payment.value -> 'payment_method_id') <> 'string' then raise exception 'Each payment must include a valid payment method.' using errcode = '23514'; end if;
    payment_method_id := (selected_payment.value ->> 'payment_method_id')::uuid;
    select method.name, method.code, method.payment_type, method.requires_reference, method.is_loyalty_redemption into payment_name, payment_code, payment_type, payment_requires_reference, payment_is_loyalty from public.payment_methods method join public.store_payment_methods store_method on store_method.organization_id = method.organization_id and store_method.payment_method_id = method.id and store_method.store_id = target_store_id and store_method.is_enabled where method.id = (selected_payment.value ->> 'payment_method_id')::uuid and method.organization_id = target_organization_id and method.is_enabled for key share;
    if payment_name is null then raise exception 'That payment method is not enabled for this store.' using errcode = '23514'; end if;
    if payment_is_loyalty and (selected_payment.ordinality <> 1 or redemption_minor = 0 or payment_method_id <> loyalty_payment_method_id or not coalesce((selected_payment.value ->> '_tindio_loyalty')::boolean, false)) then raise exception 'Loyalty payment can only be created from a validated redemption.' using errcode = '23514'; end if;
    if not payment_is_loyalty and selected_payment.value ? '_tindio_loyalty' then raise exception 'Invalid payment method.' using errcode = '23514'; end if;
    payment_reference := nullif(btrim(selected_payment.value ->> 'reference_number'), ''); payment_note := nullif(btrim(selected_payment.value ->> 'note'), ''); if payment_requires_reference and payment_reference is null then raise exception 'A reference number is required for the selected payment method.' using errcode = '23514'; end if;
    select settlement.applied_minor, settlement.tendered_minor, settlement.change_minor into applied, tendered, payment_change from private.settle_checkout_payment(payment_type, nullif(selected_payment.value ->> 'amount_minor', '')::bigint, nullif(selected_payment.value ->> 'amount_tendered_minor', '')::bigint, remaining) settlement;
    insert into public.payments (organization_id, sale_id, payment_method_id, payment_method_name_snapshot, payment_method_code_snapshot, payment_method_type_snapshot, amount_minor, amount_tendered_minor, change_given_minor, reference_number, note) values (target_organization_id, checkout_result.sale_id, payment_method_id, payment_name, payment_code, payment_type, applied, tendered, payment_change, payment_reference, payment_note);
    paid_total := paid_total + applied; change_total := change_total + coalesce(payment_change, 0); new_payment_summary := new_payment_summary || jsonb_build_array(jsonb_build_object('payment_method_id', payment_method_id, 'name', payment_name, 'code', payment_code, 'type', payment_type, 'amount_minor', applied, 'amount_tendered_minor', tendered, 'change_given_minor', payment_change, 'reference_number', payment_reference, 'note', payment_note));
  end loop;
  if paid_total <> grand_total then
    raise exception 'Payments must exactly cover the sale total before completion.'
      using errcode = '23514',
        detail = format(
          'checkout_function=private.checkout_advanced_sale expected_minor=%s applied_minor=%s',
          grand_total,
          paid_total
        );
  end if;
  if target_customer_id is not null and loyalty_program.is_enabled then earned_points := floor((grand_total - redemption_minor)::numeric / loyalty_program.earn_spend_minor)::integer * loyalty_program.earn_points; update public.sales set loyalty_points_earned = earned_points where id = checkout_result.sale_id and organization_id = target_organization_id; if redemption_minor > 0 then insert into public.loyalty_transactions (organization_id, customer_id, sale_id, entry_type, points_delta, note) values (target_organization_id, target_customer_id, checkout_result.sale_id, 'REDEMPTION', -target_loyalty_redemption_points, 'Redeemed during advanced POS checkout'); end if; if earned_points > 0 then insert into public.loyalty_transactions (organization_id, customer_id, sale_id, entry_type, points_delta, note) values (target_organization_id, target_customer_id, checkout_result.sale_id, 'SALE_EARN', earned_points, 'Earned from advanced POS checkout'); end if; end if;
  if selected_ticket.id is not null then update public.open_tickets set status = 'completed', sale_id = checkout_result.sale_id where id = selected_ticket.id and organization_id = target_organization_id; end if;
  update public.advanced_checkout_requests set state = 'completed', sale_id = checkout_result.sale_id, completed_at = now() where organization_id = target_organization_id and idempotency_key = target_idempotency_key;
  return query select checkout_result.sale_id, checkout_result.receipt_number, grand_total, change_total, new_payment_summary, false;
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
  selected_quantity integer;
  selected_return_to_stock boolean;
  already_refunded_quantity integer;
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
      selected_quantity := (refund_item_value ->> 'quantity')::integer;
      selected_return_to_stock := coalesce(
        (refund_item_value ->> 'return_to_stock')::boolean,
        true
      );
    exception
      when others then
        raise exception 'Each refund line needs a valid sale item and whole quantity.'
          using errcode = '23514';
    end;

    if selected_quantity not between 1 and 10000 then
      raise exception 'Refund quantities must be whole numbers between 1 and 10000.'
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

    select coalesce(sum(refund_item.quantity), 0)::integer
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
