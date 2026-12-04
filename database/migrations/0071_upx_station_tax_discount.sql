-- Versioned tax/discount checkout. v1/v2 payloads and retry keys keep their old semantics.
begin;
CREATE OR REPLACE FUNCTION "private"."checkout_station_cash_v3"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_session_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb", "target_pricing" "jsonb") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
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
    'pricing',target_pricing,'pricing_version',3,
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
    -- Until station approval presentation is integrated, only ALLOWED rules may execute.
    if private.approval_decision(target_organization_id,'discounts.apply',discount_total)<>'ALLOWED' then
      raise exception 'This discount needs approval before checkout.' using errcode='23514';end if;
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
create or replace function public.checkout_pos_station_cash_v3(
  target_organization_id uuid, target_store_id uuid, target_register_id uuid,
  target_device_id uuid, target_secret text, target_app_version text,
  target_session_id uuid, target_idempotency_key uuid, target_items jsonb,
  target_cash_method_id uuid, target_tendered_minor bigint,target_expected_total_minor bigint,target_pricing jsonb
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

  select * into checkout_result from private.checkout_station_cash_v3(
    target_organization_id, target_store_id, target_register_id,
    target_session_id, target_idempotency_key, target_items,
    jsonb_build_array(jsonb_build_object(
      'payment_method_id', target_cash_method_id,
      'amount_tendered_minor', target_tendered_minor)),target_pricing);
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
revoke all on function private.checkout_station_cash_v3(uuid,uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
revoke all on function public.checkout_pos_station_cash_v3(uuid,uuid,uuid,uuid,text,text,uuid,uuid,jsonb,uuid,bigint,bigint,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service;
grant execute on function public.checkout_pos_station_cash_v3(uuid,uuid,uuid,uuid,text,text,uuid,uuid,jsonb,uuid,bigint,bigint,jsonb) to tindio_station_api;
create or replace function public.get_pos_station_cash_catalog_v4(target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid,target_search text,target_browse jsonb)
returns jsonb language plpgsql security definer set search_path='' as $catalog$
declare response jsonb;state jsonb;discounts jsonb;taxes jsonb;may_discount boolean;
begin
 response:=public.get_pos_station_cash_catalog_v3(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id,target_search,target_browse);
 if response->>'ok' is distinct from 'true' then return response;end if;
 state:=public.validate_pos_operator_session_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
 if state->>'ok' is distinct from 'true' then return state;end if;
 may_discount:=(state#>>'{session,kind}')='INDIVIDUAL_OPERATOR' and ((state#>'{session,permissions}')?'discounts.apply')
   and private.approval_decision(target_organization_id,'discounts.apply',null)='ALLOWED';
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'discountType',discount_type,'percentageBps',percentage_bps,'amountMinor',amount_minor) order by name,id),'[]'::jsonb) into discounts
 from public.discounts where organization_id=target_organization_id and is_active and may_discount;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'rateBps',rate_bps,'isInclusive',is_inclusive,'isDefault',is_default) order by name,id),'[]'::jsonb) into taxes
 from public.tax_rates where organization_id=target_organization_id and is_active;
 return response||jsonb_build_object('pricing',jsonb_build_object('discounts',discounts,'taxRates',taxes,'canApplyDiscounts',coalesce(may_discount,false)));
end;$catalog$;
revoke all on function public.get_pos_station_cash_catalog_v4(uuid,uuid,text,text,uuid,text,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service;
grant execute on function public.get_pos_station_cash_catalog_v4(uuid,uuid,text,text,uuid,text,jsonb) to tindio_station_api;
create or replace function public.get_pos_station_receipt_detail_v1(
  target_organization_id uuid,
  target_device_id uuid,
  target_secret text,
  target_app_version text,
  target_session_id uuid,
  target_receipt_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  response jsonb;
  attribution jsonb;
begin
  response := private.get_pos_station_receipt_detail_pre_tso8_v1(
    target_organization_id, target_device_id, target_secret,
    target_app_version, target_session_id, target_receipt_id);
  if coalesce(response ->> 'ok', 'false') <> 'true' then return response; end if;

  attribution := private.resolve_sale_operator_attribution_v1(
    target_organization_id, (response #>> '{detail,sale,id}')::uuid);
  if attribution is null then
    attribution := jsonb_build_object(
      'kind', 'LEGACY_UNATTRIBUTED', 'integrity', 'BROKEN',
      'operatorSessionId', null, 'employeeId', null,
      'label', coalesce(response #>> '{detail,sale,cashierName}',
        'Unattributed legacy activity'));
  end if;

  response := jsonb_set(response, '{detail,sale,operator}', attribution, true);
  response := jsonb_set(response,'{detail,items}',coalesce((select jsonb_agg(entry.value||jsonb_build_object('modifiers',
    coalesce((select jsonb_agg(option->>'name') from jsonb_array_elements(item.modifiers_snapshot) option),'[]'::jsonb)) order by entry.position)
    from jsonb_array_elements(response#>'{detail,items}') with ordinality entry(value,position)
    join public.sale_items item on item.id=(entry.value->>'id')::uuid and item.organization_id=target_organization_id
      and item.sale_id=(response#>>'{detail,sale,id}')::uuid),'[]'::jsonb),true);
  response:=jsonb_set(response,'{detail,sale,taxIsInclusive}',to_jsonb((select tax_is_inclusive from public.sales where id=(response#>>'{detail,sale,id}')::uuid and organization_id=target_organization_id)),true);
  return jsonb_set(response, '{detail,sale,cashierName}',
    to_jsonb(attribution ->> 'label'), true);
end;
$$;
notify pgrst,'reload schema';
commit;
