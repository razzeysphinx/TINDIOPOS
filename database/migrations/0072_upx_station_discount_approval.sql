-- Action-bound station discount approvals. Existing financial versions and keys remain unchanged.
begin;
create or replace function private.quote_station_discount_v1(target_organization_id uuid,target_store_id uuid,target_register_id uuid,target_session_id uuid,target_idempotency_key uuid,target_items jsonb,target_payments jsonb,target_pricing jsonb)
returns jsonb language plpgsql security definer set search_path='' as $quote$
declare
  actor_employee_id uuid;
  selected_discount public.discounts%rowtype;selected_tax public.tax_rates%rowtype;
  discount_total bigint:=0;tax_total bigint:=0;grand_total bigint;tax_inclusive boolean:=false;
  cumulative_gross numeric:=0;cumulative_discount bigint:=0;cumulative_tax bigint:=0;
  line_discount bigint;line_tax bigint;allocation record;
  organization_name_snapshot text;
  store_name_snapshot text;
  register_name_snapshot text;
  cashier_name_snapshot text;
  sale_currency_code text;
  checkout_request_id uuid;
  existing_actor_employee_id uuid;
  existing_operator_session_id uuid;
  existing_payload jsonb;
  existing_sale_id uuid;
  existing_payment_summary jsonb;
  canonical_payload jsonb;
  checkout_line record;
  payment_input record;
  product_name_snapshot text;
  variant_name_snapshot text;
  sku_snapshot text;
  unit_snapshot text;
  resolved_price_minor bigint;
  modifier_price bigint; option_ids jsonb;option_snapshot jsonb;line jsonb;
  permits_fractional boolean; permits_manual boolean;
  tracks_inventory boolean;
  current_quantity numeric(14, 3);
  next_quantity numeric(14, 3);
  next_line_total_minor bigint;
  calculated_subtotal_minor bigint := 0;
  calculated_paid_minor bigint := 0;
  calculated_change_minor bigint := 0;
  remaining_minor bigint;
  requested_amount_minor bigint;
  tendered_minor bigint;
  applied_minor bigint;
  payment_change_minor bigint;
  selected_payment_method_id uuid;
  selected_payment_method_name text;
  selected_payment_method_code text;
  selected_payment_method_type text;
  selected_requires_reference boolean;
  selected_reference_number text;
  selected_note text;
  new_sale_id uuid;
  new_receipt_number bigint;
  new_payment_summary jsonb := '[]'::jsonb;
begin
  if target_organization_id is null
    or target_store_id is null
    or target_register_id is null
    or target_idempotency_key is null then
    raise exception 'A store, register, and checkout key are required.'
      using errcode = '23514';
  end if;

  if target_items is null or jsonb_typeof(target_items) <> 'array' then
    raise exception 'Checkout items must be an array.' using errcode = '23514';
  end if;

  if jsonb_array_length(target_items) not between 1 and 100 then
    raise exception 'A checkout must contain between 1 and 100 items.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(target_items) as item(item_value)
    where jsonb_typeof(item.item_value) <> 'object'
      or jsonb_typeof(item.item_value -> 'product_id') <> 'string'
      or coalesce(item.item_value ->> 'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or (
        item.item_value ? 'variant_id'
        and item.item_value -> 'variant_id' <> 'null'::jsonb
        and (
          jsonb_typeof(item.item_value -> 'variant_id') <> 'string'
          or coalesce(item.item_value ->> 'variant_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        )
      )
      or coalesce(item.item_value ->> 'quantity', '') !~ '^(10000|0|[1-9][0-9]{0,3})([.][0-9]{1,3})?$'
      or (item.item_value->>'quantity')::numeric>10000
      or (item.item_value->>'quantity')::numeric<=0
  ) then
    raise exception 'Each checkout item must have valid item references and quantity.'
      using errcode = '23514';
  end if;

  if target_payments is null or jsonb_typeof(target_payments) <> 'array' then
    raise exception 'Checkout payments must be an array.' using errcode = '23514';
  end if;

  if jsonb_array_length(target_payments) not between 1 and 10 then
    raise exception 'A checkout must contain between 1 and 10 payments.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(target_payments) as payment(payment_value)
    where jsonb_typeof(payment.payment_value) <> 'object'
      or jsonb_typeof(payment.payment_value -> 'payment_method_id') <> 'string'
      or coalesce(payment.payment_value ->> 'payment_method_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or (
        payment.payment_value ? 'amount_minor'
        and (
          jsonb_typeof(payment.payment_value -> 'amount_minor') <> 'number'
          or coalesce(payment.payment_value ->> 'amount_minor', '') !~ '^[0-9]{1,13}$'
        )
      )
      or (
        payment.payment_value ? 'amount_tendered_minor'
        and (
          jsonb_typeof(payment.payment_value -> 'amount_tendered_minor') <> 'number'
          or coalesce(payment.payment_value ->> 'amount_tendered_minor', '') !~ '^[0-9]{1,13}$'
        )
      )
      or (
        payment.payment_value ? 'reference_number'
        and jsonb_typeof(payment.payment_value -> 'reference_number') not in ('string', 'null')
      )
      or (
        payment.payment_value ? 'note'
        and jsonb_typeof(payment.payment_value -> 'note') not in ('string', 'null')
      )
      or char_length(coalesce(payment.payment_value ->> 'reference_number', '')) > 120
      or char_length(coalesce(payment.payment_value ->> 'note', '')) > 500
  ) then
    raise exception 'Each payment must include a valid payment method and supported amounts.'
      using errcode = '23514';
  end if;


 select s.employee_id,o.currency_code into actor_employee_id,sale_currency_code from public.pos_operator_sessions s join public.organizations o on o.id=s.organization_id and o.status='active'
 where s.id=target_session_id and s.organization_id=target_organization_id and s.store_id=target_store_id and s.register_id=target_register_id and s.operator_kind='INDIVIDUAL_OPERATOR';
 if actor_employee_id is null then raise exception 'An individual operator is required.' using errcode='23514';end if;
  for checkout_line in
    select (value->>'product_id')::uuid as product_id,nullif(value->>'variant_id','')::uuid as variant_id,
      (value->>'quantity')::numeric(14,3) as quantity,value as configuration
    from jsonb_array_elements(target_items) with ordinality item(value,line_number)
    order by product_id,variant_id nulls first,line_number
  loop
    product_name_snapshot := null;
    variant_name_snapshot := null;
    sku_snapshot := null;
    unit_snapshot := null;
    resolved_price_minor := null;
    tracks_inventory := null;

    if checkout_line.variant_id is null then
      select
        product.name,
        null::text,
        product.sku,
        product.unit,
        coalesce(setting.price_override_minor,product.price_minor),
        product.track_inventory
      into
        product_name_snapshot,
        variant_name_snapshot,
        sku_snapshot,
        unit_snapshot,
        resolved_price_minor,
        tracks_inventory
      from public.products product
      join public.product_store_settings setting
        on setting.organization_id = product.organization_id
       and setting.product_id = product.id
       and setting.store_id = target_store_id
       and setting.is_available
      where product.id = checkout_line.product_id
        and product.organization_id = target_organization_id
        and product.status = 'active'
        and product.product_type = 'simple'
      for share of product;
    else
      select
        product.name,
        variant.name,
        variant.sku,
        product.unit,
        variant.price_minor,
        product.track_inventory
      into
        product_name_snapshot,
        variant_name_snapshot,
        sku_snapshot,
        unit_snapshot,
        resolved_price_minor,
        tracks_inventory
      from public.products product
      join public.product_store_settings setting
        on setting.organization_id = product.organization_id
       and setting.product_id = product.id
       and setting.store_id = target_store_id
       and setting.is_available
      join public.product_variants variant
        on variant.id = checkout_line.variant_id
       and variant.product_id = product.id
       and variant.organization_id = product.organization_id
       and variant.is_active
      where product.id = checkout_line.product_id
        and product.organization_id = target_organization_id
        and product.status = 'active'
        and product.product_type = 'variable'
      for share of product, variant;
    end if;

    if resolved_price_minor is null then
      raise exception 'Every checkout item must be active and available at this store.'
        using errcode = '23514';
    end if;

    line:=checkout_line.configuration;
    select allow_fractional_quantity,is_variable_price and checkout_line.variant_id is null into permits_fractional,permits_manual
      from public.products where organization_id=target_organization_id and id=checkout_line.product_id;
    if checkout_line.quantity<>trunc(checkout_line.quantity) and not permits_fractional then
      raise exception 'This product must be sold in whole units.' using errcode='23514';end if;
    if permits_manual then
      if jsonb_typeof(line->'unit_price_minor') is distinct from 'number' or coalesce(line->>'unit_price_minor','')!~'^[1-9][0-9]{0,9}$' then
        raise exception 'Enter a supported manual price for this product.' using errcode='23514';end if;
      resolved_price_minor:=(line->>'unit_price_minor')::bigint;
    elsif line->'unit_price_minor' is not null and line->'unit_price_minor'<>'null'::jsonb then
      raise exception 'Manual pricing is not enabled for this product.' using errcode='23514';end if;
    if jsonb_array_length(coalesce(line->'modifier_option_ids','[]'::jsonb))>0 and not exists(
      select 1 from public.organization_features where organization_id=target_organization_id and feature_key='modifiers' and is_enabled) then
      raise exception 'Modifiers are not enabled for this business.' using errcode='23514';end if;
    perform 1 from public.product_modifier_groups assignment join public.modifier_groups grp
      on grp.id=assignment.modifier_group_id and grp.organization_id=assignment.organization_id
      where assignment.organization_id=target_organization_id and assignment.product_id=checkout_line.product_id for share of assignment,grp;
    perform 1 from public.modifier_options opt where opt.organization_id=target_organization_id
      and opt.id in(select value::uuid from jsonb_array_elements_text(coalesce(line->'modifier_option_ids','[]'::jsonb))) for share;
    option_ids := coalesce(line -> 'modifier_option_ids', '[]'::jsonb);
    if jsonb_typeof(option_ids) <> 'array' or jsonb_array_length(option_ids) > 50 or exists (select 1 from jsonb_array_elements(option_ids) option where jsonb_typeof(option) <> 'string' or option #>> '{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then raise exception 'Modifier selections are invalid.' using errcode = '23514'; end if;
    if (select count(*) from jsonb_array_elements_text(option_ids)) <> (select count(distinct value) from jsonb_array_elements_text(option_ids)) then raise exception 'Choose each modifier option only once.' using errcode = '23514'; end if;
    if exists (select 1 from jsonb_array_elements_text(option_ids) selected(option_id) left join public.modifier_options option on option.id = selected.option_id::uuid and option.organization_id = target_organization_id and option.is_active left join public.product_modifier_groups assignment on assignment.modifier_group_id = option.modifier_group_id and assignment.organization_id = option.organization_id and assignment.product_id = (line ->> 'product_id')::uuid left join public.modifier_groups active_group on active_group.id=option.modifier_group_id and active_group.organization_id=option.organization_id and active_group.is_active where option.id is null or assignment.product_id is null or active_group.id is null) then raise exception 'One or more modifiers are unavailable for this product.' using errcode = '23514'; end if;
    if exists (select 1 from public.product_modifier_groups assignment join public.modifier_groups grp on grp.id = assignment.modifier_group_id and grp.organization_id = assignment.organization_id and grp.is_active left join public.modifier_options option on option.modifier_group_id = grp.id and option.organization_id = grp.organization_id and option.is_active and option.id in (select value::uuid from jsonb_array_elements_text(option_ids)) where assignment.organization_id = target_organization_id and assignment.product_id = (line ->> 'product_id')::uuid group by grp.id, grp.min_selections, grp.max_selections having count(option.id) < grp.min_selections or count(option.id) > grp.max_selections) then raise exception 'Choose the required number of options for each modifier group.' using errcode = '23514'; end if;
    select coalesce(sum(option.price_adjustment_minor), 0)::bigint, coalesce(jsonb_agg(jsonb_build_object('id', option.id, 'name', option.name, 'price_adjustment_minor', option.price_adjustment_minor) order by option.sort_order, lower(option.name)), '[]'::jsonb) into modifier_price, option_snapshot from public.modifier_options option where option.id in (select value::uuid from jsonb_array_elements_text(option_ids));
    next_line_total_minor := round((resolved_price_minor+modifier_price)::numeric * checkout_line.quantity)::bigint;
    calculated_subtotal_minor := calculated_subtotal_minor + next_line_total_minor;

  end loop;

 if calculated_subtotal_minor<=0 then raise exception 'Invalid subtotal.' using errcode='23514';end if;
  if target_pricing->>'discountId' is not null then
    if actor_employee_id is null or not private.employee_has_permission(target_organization_id,actor_employee_id,'discounts.apply') then
      raise exception 'Discount permission is required.' using errcode='23514';end if;
    select * into selected_discount from public.discounts where organization_id=target_organization_id and id=(target_pricing->>'discountId')::uuid and is_active for share;
    if selected_discount.id is null then raise exception 'Selected discount is unavailable.' using errcode='23514';end if;
    discount_total:=least(calculated_subtotal_minor,case when selected_discount.discount_type='percentage' then round(calculated_subtotal_minor::numeric*selected_discount.percentage_bps/10000)::bigint else selected_discount.amount_minor end);
  end if;
  if target_pricing->>'taxRateId' is not null then
    select * into selected_tax from public.tax_rates where organization_id=target_organization_id and id=(target_pricing->>'taxRateId')::uuid and is_active for share;
    if selected_tax.id is null then raise exception 'Selected tax is unavailable.' using errcode='23514';end if;
  else
    select * into selected_tax from public.tax_rates where organization_id=target_organization_id and is_active and is_default for share;
  end if;
  if selected_tax.id is not null then
    tax_inclusive:=selected_tax.is_inclusive;
    tax_total:=round((calculated_subtotal_minor-discount_total)::numeric*selected_tax.rate_bps/(case when tax_inclusive then 10000+selected_tax.rate_bps else 10000 end))::bigint;
  end if;
  grand_total:=calculated_subtotal_minor-discount_total+case when tax_inclusive then 0 else tax_total end;
  if grand_total not between 1 and 1000000000000 then raise exception 'Checkout total is outside cash limits.' using errcode='23514';end if;

 if jsonb_array_length(target_payments)<>1 or not exists(select 1 from public.payment_methods m join public.store_payment_methods sm on sm.payment_method_id=m.id and sm.organization_id=m.organization_id and sm.store_id=target_store_id and sm.is_enabled where m.organization_id=target_organization_id and m.id=(target_payments#>>'{0,payment_method_id}')::uuid and m.is_enabled and m.payment_type='CASH' and not m.requires_reference)
  or (target_payments#>>'{0,amount_tendered_minor}')::bigint<grand_total then raise exception 'Supported cash tender must cover the sale.' using errcode='23514';end if;
 return jsonb_build_object('subtotalMinor',calculated_subtotal_minor,'discountMinor',discount_total,'taxMinor',tax_total,'totalMinor',grand_total,'taxInclusive',tax_inclusive,'currencyCode',sale_currency_code,'discountVersion',selected_discount.updated_at,'taxVersion',selected_tax.updated_at,
  'discountDefinition',jsonb_build_object('id',selected_discount.id,'type',selected_discount.discount_type,'rate',selected_discount.percentage_bps,'amount',selected_discount.amount_minor),
  'taxDefinition',jsonb_build_object('id',selected_tax.id,'rate',selected_tax.rate_bps,'inclusive',selected_tax.is_inclusive,'default',selected_tax.is_default));
end;$quote$;
create or replace function private.station_discount_payload_v1(target_org uuid,target_session uuid,target_key uuid,target_items jsonb,target_payments jsonb,target_pricing jsonb)
returns jsonb language plpgsql security definer set search_path='' as $payload$
declare s public.pos_operator_sessions%rowtype;q jsonb;shift_id uuid;
begin
 select * into s from public.pos_operator_sessions where id=target_session and organization_id=target_org;
 q:=private.quote_station_discount_v1(target_org,s.store_id,s.register_id,target_session,target_key,target_items,target_payments,target_pricing);
 select id into shift_id from public.shifts where organization_id=target_org and store_id=s.store_id and register_id=s.register_id and status='open';
 if shift_id is null then raise exception 'An open shift is required.' using errcode='23514';end if;
 return jsonb_build_object('version',1,'organizationId',target_org,'deviceId',s.device_id,'storeId',s.store_id,'registerId',s.register_id,'shiftId',shift_id,'employeeId',s.employee_id,'originalSessionId',s.id,'checkoutKey',target_key,'items',target_items,'payments',target_payments,'pricing',target_pricing,'quote',q);
end;$payload$;
create or replace function private.consume_station_discount_approval_v1(target_org uuid,target_request uuid,target_payload jsonb,target_key uuid)
returns void language plpgsql security definer set search_path='' as $consume$
declare r public.approval_requests%rowtype;actor uuid:=(target_payload->>'employeeId')::uuid;
begin
 select * into r from public.approval_requests where id=target_request and organization_id=target_org for update;
 if r.id is null or r.status<>'APPROVED' or r.expires_at<=now() or r.operation_code<>'discounts.apply' or r.requested_by_employee_id is distinct from actor
  or r.store_id is distinct from (target_payload->>'storeId')::uuid or r.register_id is distinct from (target_payload->>'registerId')::uuid
  or r.request_payload is distinct from target_payload or r.requested_amount_minor is distinct from (target_payload#>>'{quote,discountMinor}')::bigint
  or not exists(select 1 from public.employees e join public.employee_stores es on es.organization_id=e.organization_id and es.employee_id=e.id and es.store_id=r.store_id where e.id=r.approved_by_employee_id and e.organization_id=target_org and e.status='active')
  or not private.employee_has_permission(target_org,r.approved_by_employee_id,'approvals.authorize') or not private.employee_has_permission(target_org,r.approved_by_employee_id,'discounts.apply')
 then raise exception 'Approval expired, changed or no longer authorized.' using errcode='23514';end if;
 -- Existing owner-consumption trigger revalidates fresh challenge, policy and role for self-approval.
 update public.approval_requests set status='CONSUMED',consumed_at=now(),execution_idempotency_key=target_key,updated_at=now() where id=r.id;
 perform private.write_audit_log(target_org,'APPROVAL_CONSUMED','discounts.apply',actor,r.approved_by_employee_id,r.store_id,r.register_id,r.id,r.requested_amount_minor,r.reason,jsonb_build_object('operator_session_id',target_payload->'originalSessionId','checkout_key',target_key));
end;$consume$;
CREATE OR REPLACE FUNCTION "private"."checkout_station_cash_v4"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_session_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb", "target_pricing" "jsonb", "target_approval_request_id" "uuid") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  actor_employee_id uuid;
  selected_discount public.discounts%rowtype;selected_tax public.tax_rates%rowtype;
  discount_total bigint:=0;tax_total bigint:=0;grand_total bigint;tax_inclusive boolean:=false;
  cumulative_gross numeric:=0;cumulative_discount bigint:=0;cumulative_tax bigint:=0;
  line_discount bigint;line_tax bigint;allocation record;
  organization_name_snapshot text;
  store_name_snapshot text;
  register_name_snapshot text;
  cashier_name_snapshot text;
  sale_currency_code text;
  checkout_request_id uuid;
  existing_actor_employee_id uuid;
  existing_operator_session_id uuid;
  existing_payload jsonb;
  existing_sale_id uuid;
  existing_payment_summary jsonb;
  canonical_payload jsonb;
  checkout_line record;
  payment_input record;
  product_name_snapshot text;
  variant_name_snapshot text;
  sku_snapshot text;
  unit_snapshot text;
  resolved_price_minor bigint;
  modifier_price bigint; option_ids jsonb;option_snapshot jsonb;line jsonb;
  permits_fractional boolean; permits_manual boolean;
  tracks_inventory boolean;
  current_quantity numeric(14, 3);
  next_quantity numeric(14, 3);
  next_line_total_minor bigint;
  calculated_subtotal_minor bigint := 0;
  calculated_paid_minor bigint := 0;
  calculated_change_minor bigint := 0;
  remaining_minor bigint;
  requested_amount_minor bigint;
  tendered_minor bigint;
  applied_minor bigint;
  payment_change_minor bigint;
  selected_payment_method_id uuid;
  selected_payment_method_name text;
  selected_payment_method_code text;
  selected_payment_method_type text;
  selected_requires_reference boolean;
  selected_reference_number text;
  selected_note text;
  new_sale_id uuid;
  new_receipt_number bigint;
  new_payment_summary jsonb := '[]'::jsonb;
begin
  if target_organization_id is null
    or target_store_id is null
    or target_register_id is null
    or target_idempotency_key is null then
    raise exception 'A store, register, and checkout key are required.'
      using errcode = '23514';
  end if;

  if target_items is null or jsonb_typeof(target_items) <> 'array' then
    raise exception 'Checkout items must be an array.' using errcode = '23514';
  end if;

  if jsonb_array_length(target_items) not between 1 and 100 then
    raise exception 'A checkout must contain between 1 and 100 items.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(target_items) as item(item_value)
    where jsonb_typeof(item.item_value) <> 'object'
      or jsonb_typeof(item.item_value -> 'product_id') <> 'string'
      or coalesce(item.item_value ->> 'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or (
        item.item_value ? 'variant_id'
        and item.item_value -> 'variant_id' <> 'null'::jsonb
        and (
          jsonb_typeof(item.item_value -> 'variant_id') <> 'string'
          or coalesce(item.item_value ->> 'variant_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        )
      )
      or coalesce(item.item_value ->> 'quantity', '') !~ '^(10000|0|[1-9][0-9]{0,3})([.][0-9]{1,3})?$'
      or (item.item_value->>'quantity')::numeric>10000
      or (item.item_value->>'quantity')::numeric<=0
  ) then
    raise exception 'Each checkout item must have valid item references and quantity.'
      using errcode = '23514';
  end if;

  if target_payments is null or jsonb_typeof(target_payments) <> 'array' then
    raise exception 'Checkout payments must be an array.' using errcode = '23514';
  end if;

  if jsonb_array_length(target_payments) not between 1 and 10 then
    raise exception 'A checkout must contain between 1 and 10 payments.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(target_payments) as payment(payment_value)
    where jsonb_typeof(payment.payment_value) <> 'object'
      or jsonb_typeof(payment.payment_value -> 'payment_method_id') <> 'string'
      or coalesce(payment.payment_value ->> 'payment_method_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or (
        payment.payment_value ? 'amount_minor'
        and (
          jsonb_typeof(payment.payment_value -> 'amount_minor') <> 'number'
          or coalesce(payment.payment_value ->> 'amount_minor', '') !~ '^[0-9]{1,13}$'
        )
      )
      or (
        payment.payment_value ? 'amount_tendered_minor'
        and (
          jsonb_typeof(payment.payment_value -> 'amount_tendered_minor') <> 'number'
          or coalesce(payment.payment_value ->> 'amount_tendered_minor', '') !~ '^[0-9]{1,13}$'
        )
      )
      or (
        payment.payment_value ? 'reference_number'
        and jsonb_typeof(payment.payment_value -> 'reference_number') not in ('string', 'null')
      )
      or (
        payment.payment_value ? 'note'
        and jsonb_typeof(payment.payment_value -> 'note') not in ('string', 'null')
      )
      or char_length(coalesce(payment.payment_value ->> 'reference_number', '')) > 120
      or char_length(coalesce(payment.payment_value ->> 'note', '')) > 500
  ) then
    raise exception 'Each payment must include a valid payment method and supported amounts.'
      using errcode = '23514';
  end if;

  select session.employee_id, organization.name, store.name, register_row.name,
    case when session.operator_kind = 'SHARED_LOCATION_OPERATOR'
      then 'Shared location'
      else coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
    end,
    organization.currency_code
  into actor_employee_id, organization_name_snapshot, store_name_snapshot,
    register_name_snapshot, cashier_name_snapshot, sale_currency_code
  from public.pos_operator_sessions session
  join public.organizations organization
    on organization.id = session.organization_id and organization.status = 'active'
  join public.stores store
    on store.id = session.store_id and store.organization_id = session.organization_id
      and store.is_active
  join public.registers register_row
    on register_row.id = session.register_id
      and register_row.organization_id = session.organization_id
      and register_row.store_id = session.store_id and register_row.is_active
  left join public.employees employee
    on employee.id = session.employee_id and employee.organization_id = session.organization_id
  left join public.profiles profile on profile.id = employee.profile_id
  where session.id = target_session_id
    and session.organization_id = target_organization_id
    and session.store_id = target_store_id
    and session.register_id = target_register_id
  for key share of session;
  if sale_currency_code is null or cashier_name_snapshot is null then
    raise exception 'The station operator could not be resolved.' using errcode = '42501';
  end if;

  canonical_payload := jsonb_build_object(
    'pricing',target_pricing,'pricing_version',4,'approval_request_id',target_approval_request_id,
    'items', target_items,
    'payments', target_payments,
    'register_id', target_register_id,
    'store_id', target_store_id,
    'operator_session_id', target_session_id
  );

  insert into public.checkout_requests (
    organization_id,
    actor_employee_id,
    operator_session_id,
    idempotency_key,
    request_payload
  )
  values (
    target_organization_id,
    actor_employee_id,
    target_session_id,
    target_idempotency_key,
    canonical_payload
  )
  on conflict (organization_id, idempotency_key) do nothing
  returning id into checkout_request_id;

  if checkout_request_id is null then
    select
      request.actor_employee_id,
      request.operator_session_id,
      request.request_payload,
      request.sale_id
    into
      existing_actor_employee_id,
      existing_operator_session_id,
      existing_payload,
      existing_sale_id
    from public.checkout_requests request
    where request.organization_id = target_organization_id
      and request.idempotency_key = target_idempotency_key
    for update;

    if existing_actor_employee_id is distinct from actor_employee_id
      or existing_operator_session_id is distinct from target_session_id
      or existing_payload is distinct from canonical_payload then
      raise exception 'This checkout key was already used for a different request.'
        using errcode = '23505';
    end if;

    if existing_sale_id is null then
      raise exception 'The prior checkout request did not complete. Try again with a new checkout key.'
        using errcode = '40001';
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'payment_method_id', payment.payment_method_id,
          'name', payment.payment_method_name_snapshot,
          'code', payment.payment_method_code_snapshot,
          'type', payment.payment_method_type_snapshot,
          'amount_minor', payment.amount_minor,
          'amount_tendered_minor', payment.amount_tendered_minor,
          'change_given_minor', payment.change_given_minor,
          'reference_number', payment.reference_number,
          'note', payment.note
        ) order by payment.created_at, payment.id
      ),
      '[]'::jsonb
    )
    into existing_payment_summary
    from public.payments payment
    where payment.sale_id = existing_sale_id
      and payment.organization_id = target_organization_id;

    return query
    select
      completed_sale.id,
      receipt.receipt_number,
      completed_sale.total_minor,
      coalesce((
        select sum(payment.change_given_minor)
        from public.payments payment
        where payment.sale_id = completed_sale.id
          and payment.organization_id = completed_sale.organization_id
      ), 0)::bigint,
      existing_payment_summary,
      true
    from public.sales completed_sale
    join public.receipts receipt
      on receipt.sale_id = completed_sale.id
     and receipt.organization_id = completed_sale.organization_id
    where completed_sale.id = existing_sale_id
      and completed_sale.organization_id = target_organization_id;
    return;
  end if;

  if exists (
    with parsed_items as (
      select
        (item.item_value ->> 'product_id')::uuid as product_id,
        nullif(item.item_value ->> 'variant_id', '')::uuid as variant_id,
        (item.item_value ->> 'quantity')::numeric(14,3) as quantity
      from jsonb_array_elements(target_items) as item(item_value)
    )
    select 1
    from parsed_items
    group by product_id, variant_id
    having sum(quantity) > 10000
  ) then
    raise exception 'The quantity for one item cannot exceed 10,000.'
      using errcode = '23514';
  end if;

  insert into public.sales (
    organization_id,
    store_id,
    register_id,
    cashier_employee_id,
    currency_code,
    organization_name_snapshot,
    store_name_snapshot,
    register_name_snapshot,
    cashier_name_snapshot,
    operator_session_id
  )
  values (
    target_organization_id,
    target_store_id,
    target_register_id,
    actor_employee_id,
    sale_currency_code,
    organization_name_snapshot,
    store_name_snapshot,
    register_name_snapshot,
    cashier_name_snapshot,
    target_session_id
  )
  returning id into new_sale_id;

  for checkout_line in
    select (value->>'product_id')::uuid as product_id,nullif(value->>'variant_id','')::uuid as variant_id,
      (value->>'quantity')::numeric(14,3) as quantity,value as configuration
    from jsonb_array_elements(target_items) with ordinality item(value,line_number)
    order by product_id,variant_id nulls first,line_number
  loop
    product_name_snapshot := null;
    variant_name_snapshot := null;
    sku_snapshot := null;
    unit_snapshot := null;
    resolved_price_minor := null;
    tracks_inventory := null;

    if checkout_line.variant_id is null then
      select
        product.name,
        null::text,
        product.sku,
        product.unit,
        coalesce(setting.price_override_minor,product.price_minor),
        product.track_inventory
      into
        product_name_snapshot,
        variant_name_snapshot,
        sku_snapshot,
        unit_snapshot,
        resolved_price_minor,
        tracks_inventory
      from public.products product
      join public.product_store_settings setting
        on setting.organization_id = product.organization_id
       and setting.product_id = product.id
       and setting.store_id = target_store_id
       and setting.is_available
      where product.id = checkout_line.product_id
        and product.organization_id = target_organization_id
        and product.status = 'active'
        and product.product_type = 'simple'
      for share of product;
    else
      select
        product.name,
        variant.name,
        variant.sku,
        product.unit,
        variant.price_minor,
        product.track_inventory
      into
        product_name_snapshot,
        variant_name_snapshot,
        sku_snapshot,
        unit_snapshot,
        resolved_price_minor,
        tracks_inventory
      from public.products product
      join public.product_store_settings setting
        on setting.organization_id = product.organization_id
       and setting.product_id = product.id
       and setting.store_id = target_store_id
       and setting.is_available
      join public.product_variants variant
        on variant.id = checkout_line.variant_id
       and variant.product_id = product.id
       and variant.organization_id = product.organization_id
       and variant.is_active
      where product.id = checkout_line.product_id
        and product.organization_id = target_organization_id
        and product.status = 'active'
        and product.product_type = 'variable'
      for share of product, variant;
    end if;

    if resolved_price_minor is null then
      raise exception 'Every checkout item must be active and available at this store.'
        using errcode = '23514';
    end if;

    line:=checkout_line.configuration;
    select allow_fractional_quantity,is_variable_price and checkout_line.variant_id is null into permits_fractional,permits_manual
      from public.products where organization_id=target_organization_id and id=checkout_line.product_id;
    if checkout_line.quantity<>trunc(checkout_line.quantity) and not permits_fractional then
      raise exception 'This product must be sold in whole units.' using errcode='23514';end if;
    if permits_manual then
      if jsonb_typeof(line->'unit_price_minor') is distinct from 'number' or coalesce(line->>'unit_price_minor','')!~'^[1-9][0-9]{0,9}$' then
        raise exception 'Enter a supported manual price for this product.' using errcode='23514';end if;
      resolved_price_minor:=(line->>'unit_price_minor')::bigint;
    elsif line->'unit_price_minor' is not null and line->'unit_price_minor'<>'null'::jsonb then
      raise exception 'Manual pricing is not enabled for this product.' using errcode='23514';end if;
    if jsonb_array_length(coalesce(line->'modifier_option_ids','[]'::jsonb))>0 and not exists(
      select 1 from public.organization_features where organization_id=target_organization_id and feature_key='modifiers' and is_enabled) then
      raise exception 'Modifiers are not enabled for this business.' using errcode='23514';end if;
    perform 1 from public.product_modifier_groups assignment join public.modifier_groups grp
      on grp.id=assignment.modifier_group_id and grp.organization_id=assignment.organization_id
      where assignment.organization_id=target_organization_id and assignment.product_id=checkout_line.product_id for share of assignment,grp;
    perform 1 from public.modifier_options opt where opt.organization_id=target_organization_id
      and opt.id in(select value::uuid from jsonb_array_elements_text(coalesce(line->'modifier_option_ids','[]'::jsonb))) for share;
    option_ids := coalesce(line -> 'modifier_option_ids', '[]'::jsonb);
    if jsonb_typeof(option_ids) <> 'array' or jsonb_array_length(option_ids) > 50 or exists (select 1 from jsonb_array_elements(option_ids) option where jsonb_typeof(option) <> 'string' or option #>> '{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then raise exception 'Modifier selections are invalid.' using errcode = '23514'; end if;
    if (select count(*) from jsonb_array_elements_text(option_ids)) <> (select count(distinct value) from jsonb_array_elements_text(option_ids)) then raise exception 'Choose each modifier option only once.' using errcode = '23514'; end if;
    if exists (select 1 from jsonb_array_elements_text(option_ids) selected(option_id) left join public.modifier_options option on option.id = selected.option_id::uuid and option.organization_id = target_organization_id and option.is_active left join public.product_modifier_groups assignment on assignment.modifier_group_id = option.modifier_group_id and assignment.organization_id = option.organization_id and assignment.product_id = (line ->> 'product_id')::uuid left join public.modifier_groups active_group on active_group.id=option.modifier_group_id and active_group.organization_id=option.organization_id and active_group.is_active where option.id is null or assignment.product_id is null or active_group.id is null) then raise exception 'One or more modifiers are unavailable for this product.' using errcode = '23514'; end if;
    if exists (select 1 from public.product_modifier_groups assignment join public.modifier_groups grp on grp.id = assignment.modifier_group_id and grp.organization_id = assignment.organization_id and grp.is_active left join public.modifier_options option on option.modifier_group_id = grp.id and option.organization_id = grp.organization_id and option.is_active and option.id in (select value::uuid from jsonb_array_elements_text(option_ids)) where assignment.organization_id = target_organization_id and assignment.product_id = (line ->> 'product_id')::uuid group by grp.id, grp.min_selections, grp.max_selections having count(option.id) < grp.min_selections or count(option.id) > grp.max_selections) then raise exception 'Choose the required number of options for each modifier group.' using errcode = '23514'; end if;
    select coalesce(sum(option.price_adjustment_minor), 0)::bigint, coalesce(jsonb_agg(jsonb_build_object('id', option.id, 'name', option.name, 'price_adjustment_minor', option.price_adjustment_minor) order by option.sort_order, lower(option.name)), '[]'::jsonb) into modifier_price, option_snapshot from public.modifier_options option where option.id in (select value::uuid from jsonb_array_elements_text(option_ids));
    next_line_total_minor := round((resolved_price_minor+modifier_price)::numeric * checkout_line.quantity)::bigint;
    calculated_subtotal_minor := calculated_subtotal_minor + next_line_total_minor;

    insert into public.sale_items (
      organization_id,
      sale_id,
      product_id,
      variant_id,
      product_name_snapshot,
      variant_name_snapshot,
      sku_snapshot,
      unit_snapshot,
      quantity,
      unit_price_minor,modifier_total_minor,modifiers_snapshot,
      line_total_minor
    )
    values (
      target_organization_id,
      new_sale_id,
      checkout_line.product_id,
      checkout_line.variant_id,
      product_name_snapshot,
      variant_name_snapshot,
      sku_snapshot,
      unit_snapshot,
      checkout_line.quantity,
      resolved_price_minor+modifier_price,modifier_price,option_snapshot,
      next_line_total_minor
    );

    if tracks_inventory
      and checkout_line.variant_id is null
      and private.is_made_to_order_composite(
        target_organization_id,
        checkout_line.product_id
      ) then
      perform private.consume_station_made_to_order_composite_sale(
        target_organization_id,
        target_store_id,
        checkout_line.product_id,
        checkout_line.quantity,
        actor_employee_id,
        new_sale_id,
        'POS checkout'
      );
    elsif tracks_inventory then
      select inventory_level.quantity
      into current_quantity
      from public.inventory_levels inventory_level
      where inventory_level.organization_id = target_organization_id
        and inventory_level.store_id = target_store_id
        and inventory_level.product_id = checkout_line.product_id
        and inventory_level.variant_id is not distinct from checkout_line.variant_id
      for update;

      if not found then
        raise exception 'The stock projection is not initialized for one checkout item.'
          using errcode = '23514';
      end if;

      next_quantity := current_quantity - checkout_line.quantity;

      update public.inventory_levels inventory_level
      set
        quantity = next_quantity,
        updated_at = now()
      where inventory_level.organization_id = target_organization_id
        and inventory_level.store_id = target_store_id
        and inventory_level.product_id = checkout_line.product_id
        and inventory_level.variant_id is not distinct from checkout_line.variant_id;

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
        operator_session_id,
        reason,
        source_type,
        source_id
      )
      values (
        target_organization_id,
        target_store_id,
        checkout_line.product_id,
        checkout_line.variant_id,
        -checkout_line.quantity,
        current_quantity,
        next_quantity,
        'SALE',
        actor_employee_id,
        target_session_id,
        'POS checkout',
        'sale',
        new_sale_id
      );
    end if;
  end loop;

  if calculated_subtotal_minor <= 0 then
    raise exception 'A checkout total must be greater than zero.' using errcode = '23514';
  end if;

  if target_pricing->>'discountId' is not null then
    if actor_employee_id is null or not private.employee_has_permission(target_organization_id,actor_employee_id,'discounts.apply') then
      raise exception 'Discount permission is required.' using errcode='23514';end if;
    select * into selected_discount from public.discounts where organization_id=target_organization_id and id=(target_pricing->>'discountId')::uuid and is_active for share;
    if selected_discount.id is null then raise exception 'Selected discount is unavailable.' using errcode='23514';end if;
    discount_total:=least(calculated_subtotal_minor,case when selected_discount.discount_type='percentage' then round(calculated_subtotal_minor::numeric*selected_discount.percentage_bps/10000)::bigint else selected_discount.amount_minor end);
    if private.approval_decision(target_organization_id,'discounts.apply',discount_total)='DENIED' then raise exception 'Discount is denied by current policy.' using errcode='23514';end if;
    if target_approval_request_id is not null or private.approval_decision(target_organization_id,'discounts.apply',discount_total)='APPROVAL_REQUIRED' then
      perform private.consume_station_discount_approval_v1(target_organization_id,target_approval_request_id,
        private.station_discount_payload_v1(target_organization_id,target_session_id,target_idempotency_key,target_items,target_payments,target_pricing),target_idempotency_key);
    end if;
  end if;
  if target_pricing->>'taxRateId' is not null then
    select * into selected_tax from public.tax_rates where organization_id=target_organization_id and id=(target_pricing->>'taxRateId')::uuid and is_active for share;
    if selected_tax.id is null then raise exception 'Selected tax is unavailable.' using errcode='23514';end if;
  else
    select * into selected_tax from public.tax_rates where organization_id=target_organization_id and is_active and is_default for share;
  end if;
  if selected_tax.id is not null then
    tax_inclusive:=selected_tax.is_inclusive;
    tax_total:=round((calculated_subtotal_minor-discount_total)::numeric*selected_tax.rate_bps/(case when tax_inclusive then 10000+selected_tax.rate_bps else 10000 end))::bigint;
  end if;
  grand_total:=calculated_subtotal_minor-discount_total+case when tax_inclusive then 0 else tax_total end;
  if grand_total not between 1 and 1000000000000 then raise exception 'Checkout total is outside cash limits.' using errcode='23514';end if;
  for allocation in select i.id,i.line_total_minor from public.sale_items i where i.organization_id=target_organization_id and i.sale_id=new_sale_id order by i.created_at,i.id for update loop
    cumulative_gross:=cumulative_gross+allocation.line_total_minor;
    line_discount:=round(cumulative_gross*discount_total/calculated_subtotal_minor)::bigint-cumulative_discount;
    cumulative_discount:=cumulative_discount+line_discount;
    line_tax:=case when tax_inclusive then 0 else round((cumulative_gross-cumulative_discount)*tax_total/(calculated_subtotal_minor-discount_total))::bigint-cumulative_tax end;
    cumulative_tax:=cumulative_tax+line_tax;
    -- Inclusive tax remains embedded in each line; sales.tax_minor reports its breakdown.
    update public.sale_items set discount_minor=line_discount,tax_minor=line_tax,line_total_minor=allocation.line_total_minor-line_discount+line_tax where id=allocation.id;
  end loop;
  update public.sales sale set subtotal_minor=calculated_subtotal_minor,discount_minor=discount_total,tax_minor=tax_total,tax_is_inclusive=tax_inclusive,
    total_minor=grand_total,discount_id=selected_discount.id,discount_name_snapshot=selected_discount.name,tax_rate_id=selected_tax.id,tax_name_snapshot=selected_tax.name
    where sale.id=new_sale_id and sale.organization_id=target_organization_id;

  for payment_input in
    select payment_value, ordinality
    from jsonb_array_elements(target_payments) with ordinality as payment(payment_value, ordinality)
    order by ordinality
  loop
    remaining_minor := grand_total - calculated_paid_minor;

    if remaining_minor <= 0 then
      raise exception 'No additional payment is needed for this sale.' using errcode = '23514';
    end if;

    selected_payment_method_id := (payment_input.payment_value ->> 'payment_method_id')::uuid;
    selected_payment_method_name := null;
    selected_payment_method_code := null;
    selected_payment_method_type := null;
    selected_requires_reference := null;

    select
      payment_method.name,
      payment_method.code,
      payment_method.payment_type,
      payment_method.requires_reference
    into
      selected_payment_method_name,
      selected_payment_method_code,
      selected_payment_method_type,
      selected_requires_reference
    from public.payment_methods payment_method
    join public.store_payment_methods store_method
      on store_method.organization_id = payment_method.organization_id
     and store_method.payment_method_id = payment_method.id
     and store_method.store_id = target_store_id
     and store_method.is_enabled
    where payment_method.id = selected_payment_method_id
      and payment_method.organization_id = target_organization_id
      and payment_method.is_enabled
    for key share;

    if selected_payment_method_name is null then
      raise exception 'That payment method is not enabled for this store.'
        using errcode = '23514';
    end if;

    selected_reference_number := nullif(btrim(payment_input.payment_value ->> 'reference_number'), '');
    selected_note := nullif(btrim(payment_input.payment_value ->> 'note'), '');

    if selected_requires_reference and selected_reference_number is null then
      raise exception 'A reference number is required for the selected payment method.'
        using errcode = '23514';
    end if;

    select settlement.applied_minor, settlement.tendered_minor, settlement.change_minor
    into applied_minor, tendered_minor, payment_change_minor
    from private.settle_checkout_payment(
      selected_payment_method_type,
      nullif(payment_input.payment_value ->> 'amount_minor', '')::bigint,
      nullif(payment_input.payment_value ->> 'amount_tendered_minor', '')::bigint,
      remaining_minor
    ) settlement;

    insert into public.payments (
      organization_id,
      sale_id,
      payment_method_id,
      payment_method_name_snapshot,
      payment_method_code_snapshot,
      payment_method_type_snapshot,
      amount_minor,
      amount_tendered_minor,
      change_given_minor,
      reference_number,
      note
    )
    values (
      target_organization_id,
      new_sale_id,
      selected_payment_method_id,
      selected_payment_method_name,
      selected_payment_method_code,
      selected_payment_method_type,
      applied_minor,
      tendered_minor,
      payment_change_minor,
      selected_reference_number,
      selected_note
    );

    calculated_paid_minor := calculated_paid_minor + applied_minor;
    calculated_change_minor := calculated_change_minor + coalesce(payment_change_minor, 0);
    new_payment_summary := new_payment_summary || jsonb_build_array(
      jsonb_build_object(
        'payment_method_id', selected_payment_method_id,
        'name', selected_payment_method_name,
        'code', selected_payment_method_code,
        'type', selected_payment_method_type,
        'amount_minor', applied_minor,
        'amount_tendered_minor', tendered_minor,
        'change_given_minor', payment_change_minor,
        'reference_number', selected_reference_number,
        'note', selected_note
      )
    );
  end loop;

  if calculated_paid_minor <> grand_total then
    raise exception 'Payments must exactly cover the sale total before completion.'
      using errcode = '23514';
  end if;

  new_receipt_number := nextval('private.tindio_receipt_number_sequence'::regclass);

  insert into public.receipts (
    organization_id,
    sale_id,
    receipt_number
  )
  values (
    target_organization_id,
    new_sale_id,
    new_receipt_number
  );

  update public.checkout_requests request
  set
    state = 'completed',
    sale_id = new_sale_id,
    completed_at = now()
  where request.id = checkout_request_id;

  return query
  select
    new_sale_id,
    new_receipt_number,
    grand_total,
    calculated_change_minor,
    new_payment_summary,
    false;
end;
$_$;
create or replace function public.checkout_pos_station_cash_v4(
  target_organization_id uuid, target_store_id uuid, target_register_id uuid,
  target_device_id uuid, target_secret text, target_app_version text,
  target_session_id uuid, target_idempotency_key uuid, target_items jsonb,
  target_cash_method_id uuid, target_tendered_minor bigint,target_expected_total_minor bigint,target_pricing jsonb,target_approval_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  state jsonb;
  drawer_allowed boolean;
  checkout_result record;
  recorded_sale public.sales%rowtype;
  recorded_payment public.payments%rowtype;
  recorded_receipt_id uuid;
begin
  if target_organization_id is null or target_store_id is null
    or target_register_id is null or target_device_id is null
    or target_session_id is null or target_idempotency_key is null
    or target_cash_method_id is null or target_tendered_minor is null
    or target_tendered_minor not between 1 and 1000000000000
    or target_expected_total_minor is null or target_expected_total_minor not between 1 and 1000000000000
    or target_items is null or jsonb_typeof(target_items) <> 'array'
    or jsonb_array_length(target_items) not between 1 and 100 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  if exists (
    select 1 from jsonb_array_elements(target_items) item(value)
    where jsonb_typeof(item.value) <> 'object'
      or exists (select 1 from jsonb_object_keys(item.value) key(name)
        where key.name not in ('product_id', 'variant_id', 'quantity','unit_price_minor','modifier_option_ids'))
  ) then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  if target_pricing is null or jsonb_typeof(target_pricing)<>'object' or (select count(*) from jsonb_object_keys(target_pricing))<>2
    or not target_pricing ?& array['discountId','taxRateId'] or jsonb_typeof(target_pricing->'discountId') not in('null','string') or jsonb_typeof(target_pricing->'taxRateId') not in('null','string') then
    return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
  state := public.validate_pos_operator_session_v1(
    target_organization_id, target_device_id, target_secret,
    target_app_version, target_session_id);
  if state ->> 'ok' <> 'true' then return state; end if;
  if state #>> '{station,storeId}' <> target_store_id::text
    or state #>> '{station,registerId}' <> target_register_id::text
    or state #>> '{session,sessionId}' <> target_session_id::text
    or state #>> '{session,deviceId}' <> target_device_id::text then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end if;
  if not ((state #> '{session,permissions}') ?& array[
    'pos.access', 'sales.create', 'payments.accept']) then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  if state #>> '{session,kind}' = 'SHARED_LOCATION_OPERATOR' then
    select policy.allow_shared_drawer_sales into drawer_allowed
    from public.pos_access_policies policy
    where policy.id = (state #>> '{policy,id}')::uuid
      and policy.organization_id = target_organization_id
      and policy.access_mode = 'SHARED_LOCATION_PIN'
    for share;
    if not coalesce(drawer_allowed, false) then
      return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
    end if;
  end if;
  if not exists (
    select 1 from public.payment_methods method
    join public.store_payment_methods store_method
      on store_method.organization_id = method.organization_id
        and store_method.payment_method_id = method.id
        and store_method.store_id = target_store_id
        and store_method.is_enabled
    where method.id = target_cash_method_id
      and method.organization_id = target_organization_id
      and method.is_enabled and method.payment_type = 'CASH'
    for share of method
  ) then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  select * into checkout_result from private.checkout_station_cash_v4(
    target_organization_id, target_store_id, target_register_id,
    target_session_id, target_idempotency_key, target_items,
    jsonb_build_array(jsonb_build_object(
      'payment_method_id', target_cash_method_id,
      'amount_tendered_minor', target_tendered_minor)),target_pricing,target_approval_request_id);
  if checkout_result.total_minor is distinct from target_expected_total_minor then
    raise exception 'Configured cart total changed. Review the original checkout.' using errcode='23514';end if;
  if checkout_result.sale_id is null then
    raise exception 'Station checkout produced no sale.' using errcode = '23514';
  end if;
  select sale.* into recorded_sale from public.sales sale
  where sale.id = checkout_result.sale_id
    and sale.organization_id = target_organization_id;
  select payment.* into recorded_payment from public.payments payment
  where payment.sale_id = checkout_result.sale_id
    and payment.organization_id = target_organization_id;
  if recorded_sale.operator_session_id is distinct from target_session_id
    or recorded_sale.cashier_employee_id is distinct from
      (state #>> '{session,employeeId}')::uuid
    or recorded_sale.operator_kind is distinct from (state #>> '{session,kind}')
    or recorded_payment.operator_session_id is distinct from target_session_id
    or recorded_payment.payment_method_id is distinct from target_cash_method_id
    or recorded_payment.payment_method_type_snapshot <> 'CASH'
    or recorded_payment.amount_tendered_minor <> target_tendered_minor
    or not exists (select 1 from public.receipts receipt
      where receipt.sale_id = recorded_sale.id
        and receipt.organization_id = target_organization_id
        and receipt.operator_session_id = target_session_id) then
    raise exception 'Station checkout attribution or payment mismatch.'
      using errcode = '23514';
  end if;
  select receipt.id into recorded_receipt_id from public.receipts receipt
  where receipt.sale_id = recorded_sale.id
    and receipt.organization_id = target_organization_id
    and receipt.operator_session_id = target_session_id;
  return jsonb_build_object(
    'ok', true, 'saleId', recorded_sale.id,
    'receiptId', recorded_receipt_id,
    'receiptNumber', checkout_result.receipt_number,
    'totalMinor', recorded_sale.total_minor,
    'changeMinor', checkout_result.change_minor,
    'wasReplayed', checkout_result.was_replayed,
    'organizationId', recorded_sale.organization_id,
    'storeId', recorded_sale.store_id,
    'registerId', recorded_sale.register_id,
    'deviceId', target_device_id,
    'operatorSessionId', recorded_sale.operator_session_id,
    'operatorKind', recorded_sale.operator_kind,
    'employeeId', recorded_sale.cashier_employee_id,
    'paymentMethodId', recorded_payment.payment_method_id,
    'paymentType', recorded_payment.payment_method_type_snapshot);
exception when check_violation or invalid_text_representation then
  return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
end;
$$;
CREATE OR REPLACE FUNCTION "private"."approve_station_discount_manager_v1"("target_organization_id" "uuid", "target_approval_request_id" "uuid", "target_approver_employee_number" "text", "target_pin" "text", "target_requester_id" "uuid") RETURNS jsonb
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  requester_employee_id uuid;
  request public.approval_requests%rowtype;
  approver public.employees%rowtype;
  credential private.employee_pin_credentials%rowtype;
  required_permission text;
  next_failed_attempts integer;
begin
  requester_employee_id := target_requester_id;
  if requester_employee_id is null then
    raise exception 'An active employee is required.' using errcode = '42501';
  end if;

  select * into request
  from public.approval_requests approval_request
  where approval_request.id = target_approval_request_id
    and approval_request.organization_id = target_organization_id
  for update;

  if request.id is null then
    raise exception 'The approval request was not found.' using errcode = 'P0002';
  end if;

  if request.requested_by_employee_id is distinct from requester_employee_id then
    raise exception 'Only the requesting employee can present this approval.' using errcode = '42501';
  end if;

  if request.status <> 'PENDING' or request.expires_at <= now() then
    if request.status = 'PENDING' then
      update public.approval_requests
      set status = 'EXPIRED', updated_at = now()
      where id = request.id and organization_id = request.organization_id;
    end if;
    raise exception 'This approval request is no longer pending.' using errcode = '23514';
  end if;

  select * into approver
  from public.employees employee
  where employee.organization_id = target_organization_id
    and employee.employee_number = upper(trim(coalesce(target_approver_employee_number, '')))
    and employee.status = 'active'
  for key share;

  required_permission := private.approval_operation_permission(request.operation_code);
  if approver.id is null
    or approver.id = requester_employee_id
    or not private.employee_has_permission(target_organization_id, approver.id, 'approvals.authorize')
    or not private.employee_has_permission(target_organization_id, approver.id, required_permission)
    or not exists (
      select 1
      from public.employee_stores employee_store
      where employee_store.organization_id = target_organization_id
        and employee_store.employee_id = approver.id
        and employee_store.store_id = request.store_id
    ) then
    raise exception 'A qualified manager assigned to this store must approve the request.' using errcode = '42501';
  end if;

  select * into credential
  from private.employee_pin_credentials pin_credential
  where pin_credential.employee_id = approver.id
  for update;

  if credential.employee_id is null then
    raise exception 'Manager PIN approval is unavailable. Set a secure manager PIN first.' using errcode = '42501';
  end if;

  if credential.locked_until is not null and credential.locked_until > now() then
    raise exception 'This manager PIN is temporarily locked. Try again later.' using errcode = '42501';
  end if;

  if coalesce(target_pin, '') !~ '^[0-9]{6,12}$'
    or credential.pin_hash <> extensions.crypt(target_pin, credential.pin_hash) then
    next_failed_attempts := case
      when credential.failed_window_started_at is null
        or credential.failed_window_started_at < now() - interval '15 minutes' then 1
      else credential.failed_attempts + 1
    end;

    update private.employee_pin_credentials
    set
      failed_attempts = least(next_failed_attempts, 5),
      failed_window_started_at = case
        when credential.failed_window_started_at is null
          or credential.failed_window_started_at < now() - interval '15 minutes' then now()
        else credential.failed_window_started_at
      end,
      locked_until = case when next_failed_attempts >= 5 then now() + interval '15 minutes' else null end,
      updated_at = now()
    where employee_id = approver.id;

    if next_failed_attempts >= 5 then
      perform private.write_audit_log(
        target_organization_id,
        'MANAGER_PIN_LOCKED',
        request.operation_code,
        approver.id,
        approver.id,
        request.store_id,
        request.register_id,
        request.id,
        request.requested_amount_minor,
        null,
        jsonb_build_object('lock_minutes', 15)
      );
    end if;

    return jsonb_build_object('ok',false,'reason','PIN_INVALID');
  end if;

  update private.employee_pin_credentials
  set failed_attempts = 0, failed_window_started_at = null, locked_until = null, updated_at = now()
  where employee_id = approver.id;

  update public.approval_requests
  set
    status = 'APPROVED',
    approved_by_employee_id = approver.id,
    decided_at = now(),
    updated_at = now()
  where id = request.id and organization_id = request.organization_id;

  perform private.write_audit_log(
    target_organization_id,
    'APPROVAL_APPROVED',
    request.operation_code,
    approver.id,
    requester_employee_id,
    request.store_id,
    request.register_id,
    request.id,
    request.requested_amount_minor,
    request.reason,
    jsonb_build_object('expires_at', request.expires_at)
  );

  return jsonb_build_object('ok',true);
end;
$_$;
CREATE OR REPLACE FUNCTION "private"."approve_manager_approval"("target_organization_id" "uuid", "target_approval_request_id" "uuid", "target_approver_employee_number" "text", "target_pin" "text") RETURNS TABLE("approval_request_id" "uuid", "approved_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  requester_employee_id uuid;
  request public.approval_requests%rowtype;
  approver public.employees%rowtype;
  credential private.employee_pin_credentials%rowtype;
  required_permission text;
  next_failed_attempts integer;
begin
  requester_employee_id := private.current_employee_id(target_organization_id);
  if requester_employee_id is null then
    raise exception 'An active employee is required.' using errcode = '42501';
  end if;

  select * into request
  from public.approval_requests approval_request
  where approval_request.id = target_approval_request_id
    and approval_request.organization_id = target_organization_id
  for update;

  if request.id is null then
    raise exception 'The approval request was not found.' using errcode = 'P0002';
  end if;

  if request.requested_by_employee_id is distinct from requester_employee_id then
    raise exception 'Only the requesting employee can present this approval.' using errcode = '42501';
  end if;

  if request.operation_code='discounts.apply' and request.request_payload ? 'checkoutKey' then
    raise exception 'Present this action through the original station approval flow.' using errcode='42501';
  end if;
  if request.status <> 'PENDING' or request.expires_at <= now() then
    if request.status = 'PENDING' then
      update public.approval_requests
      set status = 'EXPIRED', updated_at = now()
      where id = request.id and organization_id = request.organization_id;
    end if;
    raise exception 'This approval request is no longer pending.' using errcode = '23514';
  end if;

  select * into approver
  from public.employees employee
  where employee.organization_id = target_organization_id
    and employee.employee_number = upper(trim(coalesce(target_approver_employee_number, '')))
    and employee.status = 'active'
  for key share;

  required_permission := private.approval_operation_permission(request.operation_code);
  if approver.id is null
    or approver.id = requester_employee_id
    or not private.employee_has_permission(target_organization_id, approver.id, 'approvals.authorize')
    or not private.employee_has_permission(target_organization_id, approver.id, required_permission)
    or not exists (
      select 1
      from public.employee_stores employee_store
      where employee_store.organization_id = target_organization_id
        and employee_store.employee_id = approver.id
        and employee_store.store_id = request.store_id
    ) then
    raise exception 'A qualified manager assigned to this store must approve the request.' using errcode = '42501';
  end if;

  select * into credential
  from private.employee_pin_credentials pin_credential
  where pin_credential.employee_id = approver.id
  for update;

  if credential.employee_id is null then
    raise exception 'Manager PIN approval is unavailable. Set a secure manager PIN first.' using errcode = '42501';
  end if;

  if credential.locked_until is not null and credential.locked_until > now() then
    raise exception 'This manager PIN is temporarily locked. Try again later.' using errcode = '42501';
  end if;

  if coalesce(target_pin, '') !~ '^[0-9]{6,12}$'
    or credential.pin_hash <> extensions.crypt(target_pin, credential.pin_hash) then
    next_failed_attempts := case
      when credential.failed_window_started_at is null
        or credential.failed_window_started_at < now() - interval '15 minutes' then 1
      else credential.failed_attempts + 1
    end;

    update private.employee_pin_credentials
    set
      failed_attempts = least(next_failed_attempts, 5),
      failed_window_started_at = case
        when credential.failed_window_started_at is null
          or credential.failed_window_started_at < now() - interval '15 minutes' then now()
        else credential.failed_window_started_at
      end,
      locked_until = case when next_failed_attempts >= 5 then now() + interval '15 minutes' else null end,
      updated_at = now()
    where employee_id = approver.id;

    if next_failed_attempts >= 5 then
      perform private.write_audit_log(
        target_organization_id,
        'MANAGER_PIN_LOCKED',
        request.operation_code,
        approver.id,
        approver.id,
        request.store_id,
        request.register_id,
        request.id,
        request.requested_amount_minor,
        null,
        jsonb_build_object('lock_minutes', 15)
      );
    end if;

    raise exception 'Manager PIN verification failed.' using errcode = '42501';
  end if;

  update private.employee_pin_credentials
  set failed_attempts = 0, failed_window_started_at = null, locked_until = null, updated_at = now()
  where employee_id = approver.id;

  update public.approval_requests
  set
    status = 'APPROVED',
    approved_by_employee_id = approver.id,
    decided_at = now(),
    updated_at = now()
  where id = request.id and organization_id = request.organization_id;

  perform private.write_audit_log(
    target_organization_id,
    'APPROVAL_APPROVED',
    request.operation_code,
    approver.id,
    requester_employee_id,
    request.store_id,
    request.register_id,
    request.id,
    request.requested_amount_minor,
    request.reason,
    jsonb_build_object('expires_at', request.expires_at)
  );

  return query select request.id, now();
end;
$_$;
create or replace function public.station_discount_approval_v1(target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid,target_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $operations$
declare state jsonb;c jsonb:=target_payload->'checkout';items jsonb;payments jsonb;payload jsonb;quote jsonb;result jsonb;r public.approval_requests%rowtype;
 key_id uuid;actor uuid;decision text;action text:=target_payload->>'action';verification_failed boolean:=false;
begin
 state:=public.validate_pos_operator_session_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
 if state->>'ok' is distinct from 'true' then return state;end if;
 if state#>>'{session,kind}'<>'INDIVIDUAL_OPERATOR' or state#>>'{session,sessionId}'<>target_session_id::text or state#>>'{session,deviceId}'<>target_device_id::text
  or not ((state#>'{session,permissions}')?&array['pos.access','sales.create','payments.accept','discounts.apply']) then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 actor:=(state#>>'{session,employeeId}')::uuid;
 if action not in('approval-prepare','approval-status','approval-manager') or c->>'configurationVersion'<>'4' or c#>>'{pricing,discountId}' is null then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 key_id:=(c->>'idempotencyKey')::uuid;
 select jsonb_agg(jsonb_build_object('product_id',v->'productId','variant_id',v->'variantId','quantity',v->'quantity','unit_price_minor',coalesce(v->'unitPriceMinor','null'::jsonb),'modifier_option_ids',coalesce(v->'modifierOptionIds','[]'::jsonb)) order by n) into items from jsonb_array_elements(c->'items') with ordinality item(v,n);
 payments:=jsonb_build_array(jsonb_build_object('payment_method_id',c#>'{cash,paymentMethodId}','amount_tendered_minor',c#>'{cash,tenderedMinor}'));
 payload:=private.station_discount_payload_v1(target_organization_id,target_session_id,key_id,items,payments,c->'pricing');quote:=payload->'quote';
 if (quote->>'totalMinor')::bigint is distinct from (c->>'expectedTotalMinor')::bigint or payload->>'deviceId'<>target_device_id::text or payload->>'employeeId'<>actor::text then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 result:=jsonb_build_object('ok',true,'kind','DISCOUNT_APPROVAL','organizationId',target_organization_id,'deviceId',target_device_id,'storeId',payload->'storeId','registerId',payload->'registerId','employeeId',actor,'currentOperatorSessionId',target_session_id,'originalSessionId',target_session_id,'checkoutKey',key_id,'quote',quote);
 decision:=private.approval_decision(target_organization_id,'discounts.apply',(quote->>'discountMinor')::bigint);
 if decision in('ALLOWED','DENIED') and action='approval-prepare' then return result||jsonb_build_object('decision',decision,'requestId',null);end if;
 if not ((state#>'{session,permissions}')?'approvals.request') then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text||':discount-approval:'||key_id::text,0));
 if action='approval-prepare' then
  select * into r from public.approval_requests where organization_id=target_organization_id and operation_code='discounts.apply' and request_payload->>'checkoutKey'=key_id::text order by requested_at desc limit 1 for update;
  if r.id is not null and r.request_payload is distinct from payload then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
  if r.id is null then
   insert into public.approval_requests(organization_id,store_id,register_id,requested_by_employee_id,operation_code,requested_amount_minor,reason,request_payload)
   values(target_organization_id,(payload->>'storeId')::uuid,(payload->>'registerId')::uuid,actor,'discounts.apply',(quote->>'discountMinor')::bigint,
    'Discount '||(quote->>'discountMinor')||' minor units on sale '||(quote->>'totalMinor')||' '||(quote->>'currencyCode'),payload) returning * into r;
  end if;
 else
  select * into r from public.approval_requests where organization_id=target_organization_id and id=(target_payload->>'requestId')::uuid for update;
 end if;
 if r.id is null or r.request_payload is distinct from payload or r.requested_by_employee_id is distinct from actor then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 if decision='DENIED' then return result||jsonb_build_object('decision','DENIED','requestId',r.id);end if;
 if r.expires_at<=now() then return result||jsonb_build_object('decision','EXPIRED','requestId',r.id);end if;
 if action='approval-manager' and r.status='PENDING' then
  verification_failed:=coalesce((private.approve_station_discount_manager_v1(target_organization_id,r.id,target_payload->>'employeeNumber',target_payload->>'pin',actor)->>'ok')::boolean,false) is not true;
  select * into r from public.approval_requests where id=r.id;
 end if;
 return result||jsonb_build_object('decision',case when r.status='PENDING' then 'APPROVAL_REQUIRED' else r.status end,'requestId',r.id,'verificationFailed',verification_failed);
exception when check_violation or invalid_text_representation or insufficient_privilege or no_data_found then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
end;$operations$;
create or replace function public.get_pos_station_cash_catalog_v5(target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid,target_search text,target_browse jsonb)
returns jsonb language plpgsql security definer set search_path='' as $catalog$
declare response jsonb;state jsonb;may_discount boolean;discounts jsonb;
begin
 response:=public.get_pos_station_cash_catalog_v4(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id,target_search,target_browse);
 if response->>'ok' is distinct from 'true' then return response;end if;
 state:=public.validate_pos_operator_session_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
 if state->>'ok' is distinct from 'true' then return state;end if;
 may_discount:=state#>>'{session,kind}'='INDIVIDUAL_OPERATOR' and ((state#>'{session,permissions}')?'discounts.apply') and private.approval_decision(target_organization_id,'discounts.apply',null)<>'DENIED';
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'discountType',discount_type,'percentageBps',percentage_bps,'amountMinor',amount_minor) order by name,id),'[]'::jsonb) into discounts from public.discounts where organization_id=target_organization_id and is_active and may_discount;
 return jsonb_set(jsonb_set(response,'{pricing,discounts}',discounts),'{pricing,canApplyDiscounts}',to_jsonb(coalesce(may_discount,false)));
end;$catalog$;
create or replace function public.owner_access_v1(target_organization_id uuid, input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := private.current_employee_id(target_organization_id);
 policy private.owner_access_policy%rowtype;
 request public.approval_requests%rowtype;
 challenge private.owner_action_challenges%rowtype;
 credential private.employee_pin_credentials%rowtype;
 action text := input->>'ownerAction'; fingerprint text; failures integer; nonce uuid;
begin
 if actor is null or not exists (
   select 1 from public.employee_roles er join public.roles r on r.id=er.role_id
    join public.employees e on e.id=er.employee_id and e.organization_id=er.organization_id
    join public.organizations o on o.id=er.organization_id
   where er.organization_id=target_organization_id and er.employee_id=actor
    and r.organization_id=target_organization_id and r.code='owner' and r.is_system
    and e.status='active' and o.status='active'
 ) then return jsonb_build_object('ok',false,'reason','OWNER_REQUIRED'); end if;
 if action not in ('read','save','pending','challenge','approve') or action is null then
   return jsonb_build_object('ok',false,'reason','INVALID_REQUEST'); end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('owner-policy:'||target_organization_id::text,0));
 select * into policy from private.owner_access_policy where organization_id=target_organization_id for update;
 if action='save' then
   if not private.employee_has_permission(target_organization_id,actor,'approvals.manage') then
     return jsonb_build_object('ok',false,'reason','ACCESS_FORBIDDEN'); end if;
   if jsonb_typeof(input->'enabled') is distinct from 'boolean'
     or (input->>'expectedVersion')::integer is distinct from coalesce(policy.version,0) then
     return jsonb_build_object('ok',false,'reason','POLICY_VERSION_CONFLICT'); end if;
   insert into private.owner_access_policy(organization_id,enabled,version)
    values(target_organization_id,(input->>'enabled')::boolean,1)
    on conflict(organization_id) do update set enabled=excluded.enabled,
      version=owner_access_policy.version+1,updated_at=now() returning * into policy;
   perform private.write_audit_log(target_organization_id,'OWNER_ACCESS_POLICY_CHANGED','approvals.manage',
    actor,actor,null,null,null,null,null,jsonb_build_object('enabled',policy.enabled,'version',policy.version));
 end if;
 if action in ('read','save') then return jsonb_build_object('ok',true,'enabled',coalesce(policy.enabled,false),'version',coalesce(policy.version,0)); end if;
 if policy.enabled is distinct from true then return jsonb_build_object('ok',false,'reason','OWNER_POLICY_DISABLED'); end if;
 if action='pending' then
  return jsonb_build_object('ok',true,'enabled',true,'version',policy.version,'requests',coalesce((
   select jsonb_agg(jsonb_build_object('id',p.id,'operation',p.operation_code,'reason',p.reason)) from (
    select ar.* from public.approval_requests ar where ar.organization_id=target_organization_id
     and ar.requested_by_employee_id=actor and ar.status='PENDING' and ar.expires_at>now()
     and ar.operation_code in ('sales.refund','cash.pay_out','inventory.adjust','discounts.apply')
     and private.employee_has_permission(target_organization_id,actor,'approvals.authorize')
     and private.employee_has_permission(target_organization_id,actor,private.approval_operation_permission(ar.operation_code))
     and exists(select 1 from public.employee_stores es where es.organization_id=target_organization_id
      and es.employee_id=actor and es.store_id=ar.store_id)
    order by ar.requested_at desc limit 20
   ) p),'[]'::jsonb));
 end if;
 select * into request from public.approval_requests where organization_id=target_organization_id
  and id=(input->>'approvalRequestId')::uuid for update;
 if request.id is null or request.requested_by_employee_id is distinct from actor
  or request.status<>'PENDING' or request.expires_at<=now()
  or request.operation_code not in ('sales.refund','cash.pay_out','inventory.adjust','discounts.apply')
  or not private.employee_has_permission(target_organization_id,actor,'approvals.authorize')
  or not private.employee_has_permission(target_organization_id,actor,private.approval_operation_permission(request.operation_code))
  or not exists(select 1 from public.employee_stores es where es.organization_id=target_organization_id
    and es.employee_id=actor and es.store_id=request.store_id)
 then return jsonb_build_object('ok',false,'reason','ACTION_FORBIDDEN'); end if;
 fingerprint := private.owner_action_digest(request);
 if action='challenge' then
  insert into private.owner_action_challenges(organization_id,request_id,employee_id,digest,policy_version,expires_at)
   values(target_organization_id,request.id,actor,fingerprint,policy.version,least(request.expires_at,now()+interval '2 minutes'))
   on conflict(organization_id,request_id) do update set id=gen_random_uuid(),employee_id=excluded.employee_id,
    digest=excluded.digest,policy_version=excluded.policy_version,expires_at=excluded.expires_at,consumed_at=null
   returning * into challenge;
  return jsonb_build_object('ok',true,'enabled',true,'version',policy.version,'challenge',jsonb_build_object(
   'id',challenge.id,'requestId',request.id,'digest',challenge.digest,'operation',request.operation_code,
   'reason',request.reason,'amountMinor',request.requested_amount_minor,'expiresAt',challenge.expires_at,
   'currencyCode',(select o.currency_code from public.organizations o where o.id=target_organization_id)));
 end if;
 select * into challenge from private.owner_action_challenges where id=(input->>'challengeId')::uuid
  and organization_id=target_organization_id and request_id=request.id and employee_id=actor for update;
 if challenge.id is null or challenge.consumed_at is not null or challenge.expires_at<=now()
  or challenge.policy_version<>policy.version or challenge.digest<>fingerprint
  or input->>'digest' is distinct from fingerprint then return jsonb_build_object('ok',false,'reason','PROOF_INVALID'); end if;
 select * into credential from private.employee_pin_credentials where employee_id=actor for update;
 if credential.employee_id is null or credential.locked_until>now() then return jsonb_build_object('ok',false,'reason','PIN_UNAVAILABLE'); end if;
 if coalesce(input->>'pin','') !~ '^[0-9]{6,12}$'
  or credential.pin_hash<>extensions.crypt(input->>'pin',credential.pin_hash) then
  failures := case when credential.failed_window_started_at is null or credential.failed_window_started_at<now()-interval '15 minutes'
   then 1 else credential.failed_attempts+1 end;
  update private.employee_pin_credentials set failed_attempts=least(failures,5),
   failed_window_started_at=case when failures=1 then now() else failed_window_started_at end,
   locked_until=case when failures>=5 then now()+interval '15 minutes' else null end,updated_at=now() where employee_id=actor;
  -- Return, do not raise: rejected attempts must commit the lockout counter.
  return jsonb_build_object('ok',false,'reason','PIN_INVALID');
 end if;
 update private.employee_pin_credentials set failed_attempts=0,failed_window_started_at=null,locked_until=null,updated_at=now() where employee_id=actor;
 update private.owner_action_challenges set consumed_at=now() where id=challenge.id;
 update public.approval_requests set status='APPROVED',approved_by_employee_id=actor,decided_at=now(),updated_at=now()
  where id=request.id and organization_id=target_organization_id;
 perform private.write_audit_log(target_organization_id,'OWNER_ACTION_APPROVED',request.operation_code,
  actor,actor,request.store_id,request.register_id,request.id,request.requested_amount_minor,request.reason,
  jsonb_build_object('challenge_id',challenge.id,'policy_version',policy.version,'payload_digest',fingerprint,'proof','OWNER_PIN'));
 return jsonb_build_object('ok',true,'enabled',true,'version',policy.version);
end $$;
CREATE OR REPLACE FUNCTION "private"."checkout_advanced_sale"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb", "target_customer_id" "uuid", "target_loyalty_redemption_points" integer, "target_discount_id" "uuid", "target_tax_rate_id" "uuid", "target_dining_option_id" "uuid", "target_open_ticket_id" "uuid") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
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
  if target_organization_id is null or target_store_id is null or target_register_id is null or target_idempotency_key is null then
    raise exception 'A store, register, and checkout key are required.' using errcode = '23514';
  end if;
  if (select private.current_profile_id()) is null or not (select private.has_permission(target_organization_id, 'sales.create')) then
    raise exception 'Sales permission is required.' using errcode = '42501';
  end if;
  if target_items is null or jsonb_typeof(target_items) <> 'array' or jsonb_array_length(target_items) not between 1 and 100
    or target_payments is null or jsonb_typeof(target_payments) <> 'array' or jsonb_array_length(target_payments) not between 1 and 10 then
    raise exception 'Checkout items and payments must contain between 1 and their supported limit.' using errcode = '23514';
  end if;
  if coalesce(target_loyalty_redemption_points, 0) not between 0 and 100000000 then
    raise exception 'Loyalty redemption points must be between 0 and 100,000,000.' using errcode = '23514';
  end if;

  select employee.id into actor_employee_id from public.employees employee
  join public.employee_stores es on es.employee_id = employee.id and es.organization_id = employee.organization_id and es.store_id = target_store_id
  join public.registers register on register.id = target_register_id and register.organization_id = employee.organization_id and register.store_id = target_store_id and register.is_active
  where employee.organization_id = target_organization_id and employee.profile_id = (select private.current_profile_id()) and employee.status = 'active';
  if actor_employee_id is null then raise exception 'An active assigned employee and register are required.' using errcode = '42501'; end if;

  request_payload := jsonb_build_object('items', target_items, 'payments', target_payments, 'store_id', target_store_id, 'register_id', target_register_id, 'customer_id', target_customer_id, 'loyalty_redemption_points', coalesce(target_loyalty_redemption_points, 0), 'discount_id', target_discount_id, 'tax_rate_id', target_tax_rate_id, 'dining_option_id', target_dining_option_id, 'open_ticket_id', target_open_ticket_id);
  select * into existing_request from public.advanced_checkout_requests request where request.organization_id = target_organization_id and request.idempotency_key = target_idempotency_key for update;
  if found then
    if existing_request.actor_employee_id is distinct from actor_employee_id or existing_request.request_payload is distinct from request_payload then raise exception 'This checkout key was already used for a different request.' using errcode = '23505'; end if;
    if existing_request.sale_id is null then raise exception 'The prior checkout did not finish. Try again with a new checkout key.' using errcode = '40001'; end if;
    select receipt.receipt_number into receipt_value from public.receipts receipt where receipt.sale_id = existing_request.sale_id and receipt.organization_id = target_organization_id;
    select coalesce(jsonb_agg(jsonb_build_object('payment_method_id', payment.payment_method_id, 'name', payment.payment_method_name_snapshot, 'code', payment.payment_method_code_snapshot, 'type', payment.payment_method_type_snapshot, 'amount_minor', payment.amount_minor, 'amount_tendered_minor', payment.amount_tendered_minor, 'change_given_minor', payment.change_given_minor, 'reference_number', payment.reference_number, 'note', payment.note) order by payment.created_at, payment.id), '[]'::jsonb) into new_payment_summary from public.payments payment where payment.sale_id = existing_request.sale_id and payment.organization_id = target_organization_id;
    return query select sale.id, receipt_value, sale.total_minor, coalesce((select sum(payment.change_given_minor) from public.payments payment where payment.sale_id = sale.id), 0)::bigint, new_payment_summary, true from public.sales sale where sale.id = existing_request.sale_id and sale.organization_id = target_organization_id;
    return;
  end if;
  perform private.require_active_pos_shift(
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
  if target_discount_id is not null and (not private.employee_has_permission(target_organization_id,actor_employee_id,'discounts.apply') or private.approval_decision(target_organization_id,'discounts.apply',discount_total)<>'ALLOWED') then
    raise exception 'This account discount requires the prepared station approval flow.' using errcode='42501';
  end if;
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

  select method.id, method.payment_type, method.requires_reference into selected_fake_method from public.payment_methods method join public.store_payment_methods store_method on store_method.organization_id = method.organization_id and store_method.payment_method_id = method.id and store_method.store_id = target_store_id and store_method.is_enabled where method.organization_id = target_organization_id and method.is_enabled and not method.is_loyalty_redemption order by method.sort_order, method.created_at limit 1 for key share; if selected_fake_method.id is null then raise exception 'No standard payment method is enabled for this store.' using errcode = '23514'; end if;
  synthetic_payment := jsonb_build_object('payment_method_id', selected_fake_method.id) || case when selected_fake_method.payment_type = 'CASH' then jsonb_build_object('amount_tendered_minor', private.quote_checkout_subtotal(target_organization_id, target_store_id, normalized_items)) else jsonb_build_object('amount_minor', private.quote_checkout_subtotal(target_organization_id, target_store_id, normalized_items)) end || case when selected_fake_method.requires_reference then jsonb_build_object('reference_number', 'TINDIO-INTERNAL') else '{}'::jsonb end;
  synthetic_key := (substr(md5('tindio-advanced:' || target_idempotency_key::text), 1, 8) || '-' || substr(md5('tindio-advanced:' || target_idempotency_key::text), 9, 4) || '-' || substr(md5('tindio-advanced:' || target_idempotency_key::text), 13, 4) || '-' || substr(md5('tindio-advanced:' || target_idempotency_key::text), 17, 4) || '-' || substr(md5('tindio-advanced:' || target_idempotency_key::text), 21, 12))::uuid;
  select * into checkout_result from private.checkout_sale(target_organization_id, target_store_id, target_register_id, synthetic_key, normalized_items, jsonb_build_array(synthetic_payment));
  if checkout_result.was_replayed then raise exception 'The internal checkout was unexpectedly replayed. Start a new checkout.' using errcode = '40001'; end if;

  delete from public.payments payment where payment.sale_id = checkout_result.sale_id and payment.organization_id = target_organization_id;
  delete from public.sale_items sale_item where sale_item.sale_id = checkout_result.sale_id and sale_item.organization_id = target_organization_id;
  for line in select value from jsonb_array_elements(quoted_lines) loop
    insert into public.sale_items (organization_id, sale_id, product_id, variant_id, product_name_snapshot, variant_name_snapshot, sku_snapshot, unit_snapshot, quantity, unit_price_minor, modifier_total_minor, modifiers_snapshot, item_note, line_total_minor)
    values (target_organization_id, checkout_result.sale_id, (line ->> 'product_id')::uuid, nullif(line ->> 'variant_id', '')::uuid, line ->> 'product_name', nullif(line ->> 'variant_name', ''), nullif(line ->> 'sku', ''), line ->> 'unit', (line ->> 'quantity')::numeric(14, 3), (line ->> 'base_price_minor')::bigint, (line ->> 'modifier_total_minor')::bigint, line -> 'modifiers', nullif(btrim(line ->> 'item_note'), ''), round(((line ->> 'base_price_minor')::bigint + (line ->> 'modifier_total_minor')::bigint)::numeric * (line ->> 'quantity')::numeric(14, 3))::bigint);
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
revoke all on function private.quote_station_discount_v1(uuid,uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
revoke all on function private.station_discount_payload_v1(uuid,uuid,uuid,jsonb,jsonb,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
revoke all on function private.consume_station_discount_approval_v1(uuid,uuid,jsonb,uuid) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
revoke all on function private.approve_station_discount_manager_v1(uuid,uuid,text,text,uuid) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
revoke all on function private.checkout_station_cash_v4(uuid,uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb,uuid) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
revoke all on function public.checkout_pos_station_cash_v4(uuid,uuid,uuid,uuid,text,text,uuid,uuid,jsonb,uuid,bigint,bigint,jsonb,uuid) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.checkout_pos_station_cash_v4(uuid,uuid,uuid,uuid,text,text,uuid,uuid,jsonb,uuid,bigint,bigint,jsonb,uuid) to tindio_station_api;
revoke all on function public.station_discount_approval_v1(uuid,uuid,text,text,uuid,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.station_discount_approval_v1(uuid,uuid,text,text,uuid,jsonb) to tindio_station_api;
revoke all on function public.get_pos_station_cash_catalog_v5(uuid,uuid,text,text,uuid,text,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.get_pos_station_cash_catalog_v5(uuid,uuid,text,text,uuid,text,jsonb) to tindio_station_api;
notify pgrst,'reload schema';
commit;
