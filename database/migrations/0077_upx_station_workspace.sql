-- Canonical POS business operations shared by verified account and named station actors.
-- Private actor cores are unreachable by client roles. Station authorization never installs account claims.
begin;
create function private.account_pos_actor_v1(target_organization_id uuid) returns jsonb
language sql security definer set search_path='' as $$
 select jsonb_build_object('kind','HUMAN_ACCOUNT','organizationId',target_organization_id,'employeeId',private.current_employee_id(target_organization_id),'profileId',private.current_profile_id());
$$;
create function private.actor_pos_has_permission_v1(target_actor jsonb,target_organization_id uuid,target_permission text) returns boolean
language sql security definer set search_path='' as $$
 select (target_actor->>'organizationId')::uuid=target_organization_id and case when target_actor->>'kind'='HUMAN_ACCOUNT'
 then private.has_permission(target_organization_id,target_permission)
 else private.employee_has_permission(target_organization_id,(target_actor->>'employeeId')::uuid,target_permission) end;
$$;
create function private.require_actor_pos_shift_v1(target_actor jsonb,target_organization_id uuid,target_store_id uuid,target_register_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(target_actor->>'employeeId')::uuid;shift_id uuid;
begin
 if target_actor->>'kind'='HUMAN_ACCOUNT' then return private.require_active_pos_shift(target_organization_id,target_store_id,target_register_id);end if;
 if target_actor->>'kind' is distinct from 'INDIVIDUAL_OPERATOR' or actor is null
 or (target_actor->>'organizationId')::uuid is distinct from target_organization_id
 or (target_actor->>'storeId')::uuid is distinct from target_store_id
 or (target_actor->>'registerId')::uuid is distinct from target_register_id
 or not private.actor_pos_has_permission_v1(target_actor,target_organization_id,'sales.create') then
 raise exception 'A verified named operator at this register is required.' using errcode='42501';end if;
 perform 1 from public.employees e join public.employee_stores es on es.employee_id=e.id and es.organization_id=e.organization_id and es.store_id=target_store_id
 join public.stores s on s.id=es.store_id and s.organization_id=e.organization_id and s.is_active
 join public.registers r on r.id=target_register_id and r.organization_id=e.organization_id and r.store_id=s.id and r.is_active
 where e.id=actor and e.organization_id=target_organization_id and e.status='active' for key share of e,s,r;
 if not found then raise exception 'An active assigned operator is required.' using errcode='42501';end if;
 select s.id into shift_id from public.shifts s where s.organization_id=target_organization_id and s.store_id=target_store_id and s.register_id=target_register_id and s.opened_by_employee_id=actor and s.status='open' for update;
 if shift_id is null then raise exception 'Open this register shift before using transactional POS features.' using errcode='42501';end if;
 return actor;
end;$$;
create function private.require_actor_pos_capabilities_v1(target_actor jsonb,target_organization_id uuid,target_permissions text[]) returns void
language plpgsql security definer set search_path='' as $$
declare permission text;begin
 if target_actor->>'kind'='HUMAN_ACCOUNT' then perform private.require_pos_capabilities(target_organization_id,target_permissions);return;end if;
 foreach permission in array target_permissions loop if not coalesce(private.actor_pos_has_permission_v1(target_actor,target_organization_id,permission),false) then raise exception 'POS capability is required.' using errcode='42501';end if;end loop;
end;$$;
create function private.require_actor_pos_workspace_v1(target_actor jsonb,target_organization_id uuid,target_store_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
begin
 if target_actor->>'kind'='HUMAN_ACCOUNT' then return private.require_pos_workspace_access(target_organization_id,target_store_id);end if;
 return private.require_actor_pos_shift_v1(target_actor,target_organization_id,target_store_id,(target_actor->>'registerId')::uuid);
end;$$;

-- Extracted from database/migrations/0002_provider_neutral_business_identity.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.checkout_catalog_special_sale_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  actor_employee_id uuid;
  organization_name_snapshot text;
  store_name_snapshot text;
  register_name_snapshot text;
  cashier_name_snapshot text;
  sale_currency_code text;
  checkout_request_id uuid;
  checkout_line record;
  quantity numeric(14, 3);
  resolved_price_minor bigint;
  requested_price_minor bigint;
  line_total_minor bigint;
  product_name_snapshot text;
  variant_name_snapshot text;
  sku_snapshot text;
  unit_snapshot text;
  tracks_inventory boolean;
  product_allows_fractional boolean;
  product_is_variable_price boolean;
  current_quantity numeric(14, 3);
  next_quantity numeric(14, 3);
  calculated_subtotal_minor bigint := 0;
  new_sale_id uuid;
  new_receipt_number bigint;
  payment_row jsonb;
  selected_payment_method_id uuid;
  payment_name text;
  payment_code text;
  payment_type text;
  payment_requires_reference boolean;
  tendered_minor bigint;
  applied_minor bigint;
  change_given_minor bigint;
  payment_reference text;
  payment_note text;
  canonical_payload jsonb;
begin
  if target_items is null or jsonb_typeof(target_items) <> 'array'
    or jsonb_array_length(target_items) not between 1 and 100
    or target_payments is null or jsonb_typeof(target_payments) <> 'array'
    or jsonb_array_length(target_payments) <> 1 then
    raise exception 'Special catalogue checkout requires valid items and one internal payment.' using errcode = '23514';
  end if;
  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create')) then
    raise exception 'Sales permission is required.' using errcode = '42501';
  end if;

  select
    employee.id,
    organization.name,
    store.name,
    register.name,
    coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number),
    organization.currency_code
  into
    actor_employee_id,
    organization_name_snapshot,
    store_name_snapshot,
    register_name_snapshot,
    cashier_name_snapshot,
    sale_currency_code
  from public.employees employee
  join public.employee_stores employee_store
    on employee_store.employee_id = employee.id
   and employee_store.organization_id = employee.organization_id
   and employee_store.store_id = target_store_id
  join public.organizations organization on organization.id = employee.organization_id
  join public.stores store
    on store.id = target_store_id
   and store.organization_id = employee.organization_id
   and store.is_active
  join public.registers register
    on register.id = target_register_id
   and register.store_id = store.id
   and register.organization_id = store.organization_id
   and register.is_active
  left join public.profiles profile on profile.id = employee.profile_id
  where employee.organization_id = target_organization_id
    and employee.id = (target_actor->>'employeeId')::uuid
    and employee.status = 'active';

  if actor_employee_id is null then
    raise exception 'An active assigned employee and register are required.' using errcode = '42501';
  end if;

  canonical_payload := jsonb_build_object(
    'items', target_items,
    'payments', target_payments,
    'register_id', target_register_id,
    'store_id', target_store_id
  );
  if target_actor->>'kind'<>'HUMAN_ACCOUNT' then canonical_payload:=canonical_payload||jsonb_build_object('operator_session_id',target_actor->'sessionId');end if;
  insert into public.checkout_requests (operator_session_id,
    organization_id, actor_employee_id, idempotency_key, request_payload
  ) values ((target_actor->>'sessionId')::uuid,
    target_organization_id, actor_employee_id, target_idempotency_key, canonical_payload
  ) on conflict (organization_id, idempotency_key) do nothing
  returning id into checkout_request_id;
  if checkout_request_id is null then
    raise exception 'The prior checkout request did not complete. Try again with a new checkout key.' using errcode = '40001';
  end if;

  insert into public.sales (operator_session_id,
    organization_id, store_id, register_id, cashier_employee_id, currency_code,
    organization_name_snapshot, store_name_snapshot, register_name_snapshot, cashier_name_snapshot
  ) values ((target_actor->>'sessionId')::uuid,
    target_organization_id, target_store_id, target_register_id, actor_employee_id, sale_currency_code,
    organization_name_snapshot, store_name_snapshot, register_name_snapshot, cashier_name_snapshot
  ) returning id into new_sale_id;

  for checkout_line in
    select value
    from jsonb_array_elements(target_items)
  loop
    if jsonb_typeof(checkout_line.value) <> 'object'
      or jsonb_typeof(checkout_line.value -> 'product_id') <> 'string'
      or coalesce(checkout_line.value ->> 'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or coalesce(checkout_line.value ->> 'quantity', '') !~ '^(?:0|[1-9][0-9]{0,3})([.][0-9]{1,3})?$' then
      raise exception 'Each checkout item must have valid item references and quantity.' using errcode = '23514';
    end if;
    quantity := (checkout_line.value ->> 'quantity')::numeric(14, 3);
    if quantity <= 0 then raise exception 'Each checkout item must have a quantity greater than zero.' using errcode = '23514'; end if;
    if quantity <= 0 then
      raise exception 'Each checkout item must have a quantity greater than zero.' using errcode = '23514';
    end if;
    product_name_snapshot := null;
    variant_name_snapshot := null;
    sku_snapshot := null;
    unit_snapshot := null;
    resolved_price_minor := null;
    tracks_inventory := null;

    if nullif(checkout_line.value ->> 'variant_id', '') is null then
      select
        product.name,
        null::text,
        product.sku,
        product.unit,
        coalesce(setting.price_override_minor, product.price_minor),
        product.track_inventory,
        product.allow_fractional_quantity,
        product.is_variable_price
      into
        product_name_snapshot,
        variant_name_snapshot,
        sku_snapshot,
        unit_snapshot,
        resolved_price_minor,
        tracks_inventory,
        product_allows_fractional,
        product_is_variable_price
      from public.products product
      join public.product_store_settings setting
        on setting.organization_id = product.organization_id
       and setting.product_id = product.id
       and setting.store_id = target_store_id
       and setting.is_available
      where product.id = (checkout_line.value ->> 'product_id')::uuid
        and product.organization_id = target_organization_id
        and product.status = 'active'
        and product.product_type = 'simple'
      for share of product;
    else
      if jsonb_typeof(checkout_line.value -> 'variant_id') <> 'string'
        or checkout_line.value ->> 'variant_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        raise exception 'Each checkout item must have valid item references and quantity.' using errcode = '23514';
      end if;
      select
        product.name,
        variant.name,
        variant.sku,
        product.unit,
        variant.price_minor,
        product.track_inventory,
        product.allow_fractional_quantity,
        false
      into
        product_name_snapshot,
        variant_name_snapshot,
        sku_snapshot,
        unit_snapshot,
        resolved_price_minor,
        tracks_inventory,
        product_allows_fractional,
        product_is_variable_price
      from public.products product
      join public.product_store_settings setting
        on setting.organization_id = product.organization_id
       and setting.product_id = product.id
       and setting.store_id = target_store_id
       and setting.is_available
      join public.product_variants variant
        on variant.id = (checkout_line.value ->> 'variant_id')::uuid
       and variant.product_id = product.id
       and variant.organization_id = product.organization_id
       and variant.is_active
      where product.id = (checkout_line.value ->> 'product_id')::uuid
        and product.organization_id = target_organization_id
        and product.status = 'active'
        and product.product_type = 'variable'
      for share of product, variant;
    end if;

    if resolved_price_minor is null then
      raise exception 'Every checkout item must be active and available at this store.' using errcode = '23514';
    end if;
    if quantity <> trunc(quantity) and not product_allows_fractional then
      raise exception 'This product must be sold in whole units.' using errcode = '23514';
    end if;
    if product_is_variable_price then
      if jsonb_typeof(checkout_line.value -> 'unit_price_minor') <> 'number'
        or coalesce(checkout_line.value ->> 'unit_price_minor', '') !~ '^[1-9][0-9]{0,9}$' then
        raise exception 'Enter a supported manual price for this product.' using errcode = '23514';
      end if;
      requested_price_minor := (checkout_line.value ->> 'unit_price_minor')::bigint;
      resolved_price_minor := requested_price_minor;
    elsif checkout_line.value ? 'unit_price_minor'
      and checkout_line.value -> 'unit_price_minor' <> 'null'::jsonb then
      raise exception 'Manual pricing is not enabled for this product.' using errcode = '23514';
    end if;

    line_total_minor := round(resolved_price_minor::numeric * quantity)::bigint;
    calculated_subtotal_minor := calculated_subtotal_minor + line_total_minor;

    insert into public.sale_items (
      organization_id, sale_id, product_id, variant_id, product_name_snapshot,
      variant_name_snapshot, sku_snapshot, unit_snapshot, quantity,
      unit_price_minor, modifier_total_minor, modifiers_snapshot, line_total_minor
    ) values (
      target_organization_id, new_sale_id, (checkout_line.value ->> 'product_id')::uuid,
      nullif(checkout_line.value ->> 'variant_id', '')::uuid, product_name_snapshot,
      variant_name_snapshot, sku_snapshot, unit_snapshot, quantity,
      resolved_price_minor, 0, '[]'::jsonb, line_total_minor
    );
  end loop;

  if calculated_subtotal_minor <= 0 then
    raise exception 'A checkout total must be greater than zero.' using errcode = '23514';
  end if;

  update public.sales
  set subtotal_minor = calculated_subtotal_minor,
      total_minor = calculated_subtotal_minor
  where id = new_sale_id and organization_id = target_organization_id;

  -- Lock and ledger tracked stock only after the sale has a stable source ID.
  for checkout_line in
    select item.id, item.product_id, item.variant_id, item.quantity
    from public.sale_items item
    where item.organization_id = target_organization_id and item.sale_id = new_sale_id
    order by item.product_id, item.variant_id nulls first
  loop
    select inventory_level.quantity into current_quantity
    from public.inventory_levels inventory_level
    where inventory_level.organization_id = target_organization_id
      and inventory_level.store_id = target_store_id
      and inventory_level.product_id = checkout_line.product_id
      and inventory_level.variant_id is not distinct from checkout_line.variant_id
    for update;

    if checkout_line.variant_id is null
      and private.is_made_to_order_composite(
        target_organization_id,
        checkout_line.product_id
      ) then
      perform private.consume_made_to_order_composite_sale(
        target_organization_id,
        target_store_id,
        checkout_line.product_id,
        checkout_line.quantity,
        actor_employee_id,
        new_sale_id,
        'Catalog checkout'
      );
    elsif exists (
      select 1
      from public.products product
      where product.id = checkout_line.product_id
        and product.organization_id = target_organization_id
        and product.track_inventory
    ) then
      if current_quantity is null then
        raise exception 'The stock projection is not initialized for one checkout item.' using errcode = '23514';
      end if;
      next_quantity := current_quantity - checkout_line.quantity;
      update public.inventory_levels inventory_level
      set quantity = next_quantity, updated_at = now()
      where inventory_level.organization_id = target_organization_id
        and inventory_level.store_id = target_store_id
        and inventory_level.product_id = checkout_line.product_id
        and inventory_level.variant_id is not distinct from checkout_line.variant_id;
      insert into public.inventory_movements (
        organization_id, store_id, product_id, variant_id, quantity_delta,
        quantity_before, quantity_after, movement_type, actor_employee_id, reason, source_type, source_id
      ) values (
        target_organization_id, target_store_id, checkout_line.product_id, checkout_line.variant_id,
        -checkout_line.quantity, current_quantity, next_quantity, 'SALE', actor_employee_id,
        'Catalog checkout', 'sale', new_sale_id
      );
    end if;
  end loop;

  payment_row := target_payments -> 0;
  if jsonb_typeof(payment_row -> 'payment_method_id') <> 'string'
    or coalesce(payment_row ->> 'payment_method_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'Each payment must include a valid payment method.' using errcode = '23514';
  end if;
  selected_payment_method_id := (payment_row ->> 'payment_method_id')::uuid;
  select method.name, method.code, method.payment_type, method.requires_reference
  into payment_name, payment_code, payment_type, payment_requires_reference
  from public.payment_methods method
  join public.store_payment_methods store_method
    on store_method.organization_id = method.organization_id
   and store_method.payment_method_id = method.id
   and store_method.store_id = target_store_id
   and store_method.is_enabled
  where method.id = selected_payment_method_id
    and method.organization_id = target_organization_id
    and method.is_enabled
    and not method.is_loyalty_redemption;
  if payment_name is null then
    raise exception 'That payment method is not enabled for this store.' using errcode = '23514';
  end if;
  payment_reference := nullif(btrim(payment_row ->> 'reference_number'), '');
  payment_note := nullif(btrim(payment_row ->> 'note'), '');
  if payment_requires_reference and payment_reference is null then
    raise exception 'A reference number is required for the selected payment method.' using errcode = '23514';
  end if;
  select settlement.applied_minor, settlement.tendered_minor, settlement.change_minor
  into applied_minor, tendered_minor, change_given_minor
  from private.settle_checkout_payment(
    payment_type,
    nullif(payment_row ->> 'amount_minor', '')::bigint,
    nullif(payment_row ->> 'amount_tendered_minor', '')::bigint,
    calculated_subtotal_minor
  ) settlement;
  if applied_minor <> calculated_subtotal_minor then
    raise exception 'The internal payment must exactly cover this sale.' using errcode = '23514';
  end if;
  insert into public.payments (
    organization_id, sale_id, payment_method_id, payment_method_name_snapshot,
    payment_method_code_snapshot, payment_method_type_snapshot, amount_minor,
    amount_tendered_minor, change_given_minor, reference_number, note
  ) values (
    target_organization_id, new_sale_id, selected_payment_method_id, payment_name, payment_code,
    payment_type, applied_minor, tendered_minor, change_given_minor, payment_reference, payment_note
  );

  new_receipt_number := nextval('private.tindio_receipt_number_sequence'::regclass);
  insert into public.receipts (organization_id, sale_id, receipt_number)
  values (target_organization_id, new_sale_id, new_receipt_number);
  update public.checkout_requests
  set state = 'completed', sale_id = new_sale_id, completed_at = now()
  where id = checkout_request_id;

  return query select
    new_sale_id,
    new_receipt_number,
    calculated_subtotal_minor,
    coalesce(change_given_minor, 0),
    jsonb_build_array(jsonb_build_object(
      'payment_method_id', selected_payment_method_id,
      'name', payment_name,
      'code', payment_code,
      'type', payment_type,
      'amount_minor', applied_minor,
      'amount_tendered_minor', tendered_minor,
      'change_given_minor', change_given_minor,
      'reference_number', payment_reference,
      'note', payment_note
    )),
    false;
end;
$_$;
CREATE OR REPLACE FUNCTION "private"."checkout_catalog_special_sale"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.checkout_catalog_special_sale_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id,target_register_id,target_idempotency_key,target_items,target_payments); end; $account$;

-- Extracted from database/migrations/0002_provider_neutral_business_identity.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.checkout_sale_v1_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  actor_employee_id uuid;
  organization_name_snapshot text;
  store_name_snapshot text;
  register_name_snapshot text;
  cashier_name_snapshot text;
  sale_currency_code text;
  checkout_request_id uuid;
  existing_actor_employee_id uuid;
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
      or coalesce(item.item_value ->> 'quantity', '') !~ '^[1-9][0-9]{0,3}$'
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

  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create')) then
    raise exception 'Sales permission is required.' using errcode = '42501';
  end if;

  select
    employee.id,
    organization.name,
    store.name,
    register.name,
    coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number),
    organization.currency_code
  into
    actor_employee_id,
    organization_name_snapshot,
    store_name_snapshot,
    register_name_snapshot,
    cashier_name_snapshot,
    sale_currency_code
  from public.employees employee
  join public.employee_stores employee_store
    on employee_store.employee_id = employee.id
   and employee_store.organization_id = employee.organization_id
   and employee_store.store_id = target_store_id
  join public.organizations organization
    on organization.id = employee.organization_id
  join public.stores store
    on store.id = target_store_id
   and store.organization_id = employee.organization_id
   and store.is_active
  join public.registers register
    on register.id = target_register_id
   and register.store_id = store.id
   and register.organization_id = store.organization_id
   and register.is_active
  left join public.profiles profile
    on profile.id = employee.profile_id
  where employee.organization_id = target_organization_id
    and employee.id = (target_actor->>'employeeId')::uuid
    and employee.status = 'active';

  if actor_employee_id is null then
    raise exception 'An active assigned employee and register are required.'
      using errcode = '42501';
  end if;

  canonical_payload := jsonb_build_object(
    'items', target_items,
    'payments', target_payments,
    'register_id', target_register_id,
    'store_id', target_store_id
  );
  if target_actor->>'kind'<>'HUMAN_ACCOUNT' then canonical_payload:=canonical_payload||jsonb_build_object('operator_session_id',target_actor->'sessionId');end if;

  insert into public.checkout_requests (operator_session_id,
    organization_id,
    actor_employee_id,
    idempotency_key,
    request_payload
  ) values ((target_actor->>'sessionId')::uuid,
    target_organization_id,
    actor_employee_id,
    target_idempotency_key,
    canonical_payload
  )
  on conflict (organization_id, idempotency_key) do nothing
  returning id into checkout_request_id;

  if checkout_request_id is null then
    select
      request.actor_employee_id,
      request.request_payload,
      request.sale_id
    into
      existing_actor_employee_id,
      existing_payload,
      existing_sale_id
    from public.checkout_requests request
    where request.organization_id = target_organization_id
      and request.idempotency_key = target_idempotency_key
    for update;

    if existing_actor_employee_id is distinct from actor_employee_id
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
        (item.item_value ->> 'quantity')::integer as quantity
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

  insert into public.sales (operator_session_id,
    organization_id,
    store_id,
    register_id,
    cashier_employee_id,
    currency_code,
    organization_name_snapshot,
    store_name_snapshot,
    register_name_snapshot,
    cashier_name_snapshot
  ) values ((target_actor->>'sessionId')::uuid,
    target_organization_id,
    target_store_id,
    target_register_id,
    actor_employee_id,
    sale_currency_code,
    organization_name_snapshot,
    store_name_snapshot,
    register_name_snapshot,
    cashier_name_snapshot
  )
  returning id into new_sale_id;

  for checkout_line in
    with parsed_items as (
      select
        (item.item_value ->> 'product_id')::uuid as product_id,
        nullif(item.item_value ->> 'variant_id', '')::uuid as variant_id,
        (item.item_value ->> 'quantity')::integer as quantity
      from jsonb_array_elements(target_items) as item(item_value)
    )
    select product_id, variant_id, sum(quantity)::integer as quantity
    from parsed_items
    group by product_id, variant_id
    order by product_id, variant_id nulls first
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
        product.price_minor,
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

    next_line_total_minor := resolved_price_minor * checkout_line.quantity;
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
      unit_price_minor,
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
      resolved_price_minor,
      next_line_total_minor
    );

    if tracks_inventory
      and checkout_line.variant_id is null
      and private.is_made_to_order_composite(
        target_organization_id,
        checkout_line.product_id
      ) then
      perform private.consume_made_to_order_composite_sale(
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
        'POS checkout',
        'sale',
        new_sale_id
      );
    end if;
  end loop;

  if calculated_subtotal_minor <= 0 then
    raise exception 'A checkout total must be greater than zero.' using errcode = '23514';
  end if;

  update public.sales sale
  set
    subtotal_minor = calculated_subtotal_minor,
    total_minor = calculated_subtotal_minor
  where sale.id = new_sale_id
    and sale.organization_id = target_organization_id;

  for payment_input in
    select payment_value, ordinality
    from jsonb_array_elements(target_payments) with ordinality as payment(payment_value, ordinality)
    order by ordinality
  loop
    remaining_minor := calculated_subtotal_minor - calculated_paid_minor;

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

  if calculated_paid_minor <> calculated_subtotal_minor then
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
    calculated_subtotal_minor,
    calculated_change_minor,
    new_payment_summary,
    false;
end;
$_$;
CREATE OR REPLACE FUNCTION "private"."checkout_sale_v1"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.checkout_sale_v1_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id,target_register_id,target_idempotency_key,target_items,target_payments); end; $account$;

-- Extracted from database/migrations/0002_provider_neutral_business_identity.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.checkout_sale_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
  existing_actor_employee_id uuid;
  existing_payload jsonb;
  existing_sale_id uuid;
  existing_payment_summary jsonb;
  canonical_payload jsonb;
begin
  if target_organization_id is null
    or target_store_id is null
    or target_register_id is null
    or target_idempotency_key is null then
    raise exception 'A store, register, and checkout key are required.'
      using errcode = '23514';
  end if;

  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create')) then
    raise exception 'Sales permission is required.' using errcode = '42501';
  end if;

  select employee.id
  into actor_employee_id
  from public.employees employee
  join public.employee_stores employee_store
    on employee_store.employee_id = employee.id
   and employee_store.organization_id = employee.organization_id
   and employee_store.store_id = target_store_id
  join public.stores store
    on store.id = target_store_id
   and store.organization_id = employee.organization_id
   and store.is_active
  join public.registers register
    on register.id = target_register_id
   and register.store_id = store.id
   and register.organization_id = store.organization_id
   and register.is_active
  where employee.organization_id = target_organization_id
    and employee.id = (target_actor->>'employeeId')::uuid
    and employee.status = 'active';

  if actor_employee_id is null then
    raise exception 'An active assigned employee and register are required.'
      using errcode = '42501';
  end if;

  canonical_payload := jsonb_build_object(
    'items', target_items,
    'payments', target_payments,
    'register_id', target_register_id,
    'store_id', target_store_id
  );
  if target_actor->>'kind'<>'HUMAN_ACCOUNT' then canonical_payload:=canonical_payload||jsonb_build_object('operator_session_id',target_actor->'sessionId');end if;

  select
    request.actor_employee_id,
    request.request_payload,
    request.sale_id
  into
    existing_actor_employee_id,
    existing_payload,
    existing_sale_id
  from public.checkout_requests request
  where request.organization_id = target_organization_id
    and request.idempotency_key = target_idempotency_key
  for update;

  if found then
    if existing_actor_employee_id is distinct from actor_employee_id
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
    select 1
    from jsonb_array_elements(coalesce(target_items, '[]'::jsonb)) item(value)
    where coalesce(item.value ->> 'quantity', '') like '%.%'
      or (item.value ? 'unit_price_minor' and item.value -> 'unit_price_minor' <> 'null'::jsonb)
  ) then
    return query
    select *
    from private.checkout_catalog_special_sale_for_actor_v1(target_actor,
      target_organization_id,
      target_store_id,
      target_register_id,
      target_idempotency_key,
      target_items,
      target_payments
    );
    return;
  end if;

  return query
  select *
  from private.checkout_sale_v1_for_actor_v1(target_actor,
    target_organization_id,
    target_store_id,
    target_register_id,
    target_idempotency_key,
    target_items,
    target_payments
  );
end;
$$;
CREATE OR REPLACE FUNCTION "private"."checkout_sale"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.checkout_sale_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id,target_register_id,target_idempotency_key,target_items,target_payments); end; $account$;

-- Extracted from database/migrations/0002_provider_neutral_business_identity.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.save_open_ticket_v2_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_ticket_id" "uuid", "target_customer_id" "uuid", "target_dining_option_id" "uuid", "target_assigned_employee_id" "uuid", "target_label" "text", "target_note" "text", "target_cart" "jsonb") RETURNS TABLE("ticket_id" "uuid", "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
  selected_assignee_id uuid;
  normalized_label text := nullif(btrim(coalesce(target_label, '')), '');
  normalized_note text := nullif(btrim(coalesce(target_note, '')), '');
  normalized_cart jsonb;
begin
  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create')) then
    raise exception 'Sales permission is required.' using errcode = '42501';
  end if;

  if normalized_label is null or char_length(normalized_label) > 100
    or (normalized_note is not null and char_length(normalized_note) > 500) then
    raise exception 'Enter a ticket label up to 100 characters and an optional note up to 500 characters.' using errcode = '23514';
  end if;

  actor_employee_id := private.require_actor_pos_shift_v1(target_actor,
    target_organization_id,
    target_store_id,
    target_register_id
  );
  selected_assignee_id := coalesce(target_assigned_employee_id, actor_employee_id);

  if selected_assignee_id <> actor_employee_id
    and not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'employees.manage')) then
    raise exception 'Employee management permission is required to reassign tickets.' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.employees employee
    join public.employee_stores employee_store
      on employee_store.employee_id = employee.id
     and employee_store.organization_id = employee.organization_id
    where employee.id = selected_assignee_id
      and employee.organization_id = target_organization_id
      and employee_store.store_id = target_store_id
      and employee.status = 'active'
  ) then
    raise exception 'Assign this ticket to an active employee at the selected store.' using errcode = '23514';
  end if;

  perform private.validate_advanced_cart(target_organization_id, target_store_id, target_cart);
  normalized_cart := private.normalize_open_ticket_cart(target_cart);

  if target_customer_id is not null and not exists (
    select 1 from public.customers customer
    where customer.id = target_customer_id
      and customer.organization_id = target_organization_id
      and customer.status = 'active'
  ) then
    raise exception 'The selected customer is not active in this organization.' using errcode = '23514';
  end if;

  if target_dining_option_id is not null and not exists (
    select 1 from public.dining_options option
    where option.id = target_dining_option_id
      and option.organization_id = target_organization_id
      and option.is_active
  ) then
    raise exception 'The selected dining option is not active.' using errcode = '23514';
  end if;

  if target_ticket_id is null then
    return query
    insert into public.open_tickets as open_ticket (
      organization_id, store_id, register_id, opened_by_employee_id,
      assigned_employee_id, customer_id, dining_option_id, label, note, cart
    )
    values (
      target_organization_id, target_store_id, target_register_id, actor_employee_id,
      selected_assignee_id, target_customer_id, target_dining_option_id,
      normalized_label, normalized_note, normalized_cart
    )
    returning open_ticket.id, open_ticket.created_at, open_ticket.updated_at;
    return;
  end if;

  return query
  update public.open_tickets ticket
  set
    customer_id = target_customer_id,
    dining_option_id = target_dining_option_id,
    assigned_employee_id = selected_assignee_id,
    label = normalized_label,
    note = normalized_note,
    cart = normalized_cart
  where ticket.id = target_ticket_id
    and ticket.organization_id = target_organization_id
    and ticket.store_id = target_store_id
    and ticket.register_id = target_register_id
    and ticket.status = 'open'
  returning ticket.id, ticket.created_at, ticket.updated_at;

  if not found then
    raise exception 'This open ticket is no longer available.' using errcode = 'P0002';
  end if;
end;
$$;
CREATE OR REPLACE FUNCTION "private"."save_open_ticket_v2"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_ticket_id" "uuid", "target_customer_id" "uuid", "target_dining_option_id" "uuid", "target_assigned_employee_id" "uuid", "target_label" "text", "target_note" "text", "target_cart" "jsonb") RETURNS TABLE("ticket_id" "uuid", "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.save_open_ticket_v2_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id,target_register_id,target_ticket_id,target_customer_id,target_dining_option_id,target_assigned_employee_id,target_label,target_note,target_cart); end; $account$;

-- Extracted from database/migrations/0002_provider_neutral_business_identity.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.cancel_open_ticket_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_ticket_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  target_ticket public.open_tickets%rowtype;
begin
  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create')) then
    raise exception 'Sales permission is required.' using errcode = '42501';
  end if;

  select ticket.*
  into target_ticket
  from public.open_tickets ticket
  where ticket.id = target_ticket_id
    and ticket.organization_id = target_organization_id
    and ticket.status = 'open'
  for update;

  if target_ticket.id is null then
    raise exception 'This open ticket is no longer available.' using errcode = 'P0002';
  end if;

  perform private.require_actor_pos_shift_v1(target_actor,
    target_organization_id,
    target_ticket.store_id,
    target_ticket.register_id
  );

  update public.open_tickets ticket
  set status = 'cancelled'
  where ticket.id = target_ticket.id
    and ticket.organization_id = target_organization_id;
end;
$$;
CREATE OR REPLACE FUNCTION "private"."cancel_open_ticket"("target_organization_id" "uuid", "target_ticket_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin perform private.cancel_open_ticket_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_ticket_id); return; end; $account$;

-- Extracted from database/baseline/0001_tindio_baseline.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.reallocate_open_ticket_lines_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_source_ticket_id" "uuid", "target_destination_ticket_id" "uuid", "target_lines" "jsonb", "target_preserve_empty_source" boolean, "target_replace_destination" boolean) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  source_ticket public.open_tickets%rowtype;
  destination_ticket public.open_tickets%rowtype;
  source_line jsonb;
  selected_quantity numeric(14, 3);
  source_quantity numeric(14, 3);
  remaining_quantity numeric(14, 3);
  source_next_cart jsonb := '[]'::jsonb;
  destination_next_cart jsonb;
  moved_line_count integer := 0;
begin
  if target_source_ticket_id is null
    or target_destination_ticket_id is null
    or target_source_ticket_id = target_destination_ticket_id
    or target_lines is null
    or jsonb_typeof(target_lines) <> 'array'
    or jsonb_array_length(target_lines) not between 1 and 100 then
    raise exception 'Choose distinct tickets and between 1 and 100 ticket lines.' using errcode = '23514';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(target_lines) requested(value)
    where jsonb_typeof(requested.value) <> 'object'
      or jsonb_typeof(requested.value -> 'ticket_line_id') <> 'string'
      or coalesce(requested.value ->> 'ticket_line_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or jsonb_typeof(requested.value -> 'quantity') <> 'number'
      or coalesce(requested.value ->> 'quantity', '') !~ '^(?:0|[1-9][0-9]{0,3})([.][0-9]{1,3})?$'
      or (requested.value ->> 'quantity')::numeric(14, 3) <= 0
  ) then
    raise exception 'Choose valid ticket items and quantities.' using errcode = '23514';
  end if;

  if (
    select count(*) from jsonb_array_elements(target_lines) requested(value)
  ) <> (
    select count(distinct requested.value ->> 'ticket_line_id')
    from jsonb_array_elements(target_lines) requested(value)
  ) then
    raise exception 'Choose each ticket line only once.' using errcode = '23514';
  end if;

  perform 1
  from public.open_tickets ticket
  where ticket.organization_id = target_organization_id
    and ticket.id in (target_source_ticket_id, target_destination_ticket_id)
  order by ticket.id
  for update;

  select ticket.* into source_ticket
  from public.open_tickets ticket
  where ticket.id = target_source_ticket_id
    and ticket.organization_id = target_organization_id;
  select ticket.* into destination_ticket
  from public.open_tickets ticket
  where ticket.id = target_destination_ticket_id
    and ticket.organization_id = target_organization_id;

  if source_ticket.id is null
    or destination_ticket.id is null
    or source_ticket.status <> 'open'
    or destination_ticket.status <> 'open'
    or source_ticket.store_id <> destination_ticket.store_id
    or source_ticket.register_id <> destination_ticket.register_id then
    raise exception 'Both tickets must be open on the same register.' using errcode = '23514';
  end if;

  perform private.require_actor_pos_shift_v1(target_actor,
    target_organization_id,
    source_ticket.store_id,
    source_ticket.register_id
  );

  if exists (
    select 1
    from jsonb_array_elements(target_lines) requested(value)
    left join jsonb_array_elements(source_ticket.cart) source_line(value)
      on source_line.value ->> 'ticket_line_id' = requested.value ->> 'ticket_line_id'
    where source_line.value is null
  ) then
    raise exception 'One or more selected ticket items are no longer available.' using errcode = 'P0002';
  end if;

  destination_next_cart := case
    when target_replace_destination then '[]'::jsonb
    else destination_ticket.cart
  end;

  for source_line in
    select line.value
    from jsonb_array_elements(source_ticket.cart) line(value)
  loop
    select (requested.value ->> 'quantity')::numeric(14, 3)
    into selected_quantity
    from jsonb_array_elements(target_lines) requested(value)
    where requested.value ->> 'ticket_line_id' = source_line ->> 'ticket_line_id';

    if selected_quantity is null then
      source_next_cart := source_next_cart || jsonb_build_array(source_line);
      continue;
    end if;

    source_quantity := (source_line ->> 'quantity')::numeric(14, 3);
    if selected_quantity > source_quantity then
      raise exception 'A ticket item cannot move more than its saved quantity.' using errcode = '23514';
    end if;

    remaining_quantity := source_quantity - selected_quantity;
    if remaining_quantity > 0 then
      source_next_cart := source_next_cart || jsonb_build_array(
        source_line || jsonb_build_object('quantity', remaining_quantity)
      );
    end if;

    destination_next_cart := destination_next_cart || jsonb_build_array(
      source_line
      || jsonb_build_object('quantity', selected_quantity)
      || case
        when remaining_quantity > 0 then jsonb_build_object('ticket_line_id', gen_random_uuid()::text)
        else '{}'::jsonb
      end
    );
    moved_line_count := moved_line_count + 1;
  end loop;

  if jsonb_array_length(destination_next_cart) > 100 then
    raise exception 'A ticket can contain at most 100 items.' using errcode = '23514';
  end if;

  if jsonb_array_length(source_next_cart) = 0 and not target_preserve_empty_source then
    raise exception 'Keep at least one item on the source ticket, or merge it instead.' using errcode = '23514';
  end if;

  if jsonb_array_length(source_next_cart) > 0 then
    update public.open_tickets ticket
    set cart = source_next_cart
    where ticket.id = source_ticket.id
      and ticket.organization_id = target_organization_id;
  end if;

  update public.open_tickets ticket
  set cart = destination_next_cart
  where ticket.id = destination_ticket.id
    and ticket.organization_id = target_organization_id;

  return moved_line_count;
end;
$_$;
CREATE OR REPLACE FUNCTION "private"."reallocate_open_ticket_lines"("target_organization_id" "uuid", "target_source_ticket_id" "uuid", "target_destination_ticket_id" "uuid", "target_lines" "jsonb", "target_preserve_empty_source" boolean, "target_replace_destination" boolean) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.reallocate_open_ticket_lines_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_source_ticket_id,target_destination_ticket_id,target_lines,target_preserve_empty_source,target_replace_destination); end; $account$;

-- Extracted from database/baseline/0001_tindio_baseline.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.split_open_ticket_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_source_ticket_id" "uuid", "target_label" "text", "target_lines" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  source_ticket public.open_tickets%rowtype;
  actor_employee_id uuid;
  normalized_label text := nullif(btrim(coalesce(target_label, '')), '');
  destination_ticket_id uuid;
  moved_line_count integer;
begin
  if normalized_label is null or char_length(normalized_label) > 100 then
    raise exception 'Enter a split-ticket name up to 100 characters.' using errcode = '23514';
  end if;

  select ticket.* into source_ticket
  from public.open_tickets ticket
  where ticket.id = target_source_ticket_id
    and ticket.organization_id = target_organization_id
    and ticket.status = 'open'
  for update;

  if source_ticket.id is null then
    raise exception 'The source ticket is no longer open.' using errcode = 'P0002';
  end if;

  actor_employee_id := private.require_actor_pos_shift_v1(target_actor,
    target_organization_id,
    source_ticket.store_id,
    source_ticket.register_id
  );

  insert into public.open_tickets (
    organization_id, store_id, register_id, opened_by_employee_id,
    assigned_employee_id, customer_id, dining_option_id, label, note, cart
  )
  values (
    target_organization_id, source_ticket.store_id, source_ticket.register_id,
    actor_employee_id, source_ticket.assigned_employee_id, source_ticket.customer_id,
    source_ticket.dining_option_id, normalized_label, source_ticket.note, source_ticket.cart
  )
  returning id into destination_ticket_id;

  moved_line_count := private.reallocate_open_ticket_lines_for_actor_v1(target_actor,
    target_organization_id,
    source_ticket.id,
    destination_ticket_id,
    target_lines,
    false,
    true
  );

  perform private.write_audit_log(
    target_organization_id,
    'OPEN_TICKET_SPLIT',
    'ticket.split',
    actor_employee_id,
    null,
    source_ticket.store_id,
    source_ticket.register_id,
    null,
    null,
    normalized_label,
    jsonb_build_object(
      'source_ticket_id', source_ticket.id,
      'split_ticket_id', destination_ticket_id,
      'moved_line_count', moved_line_count
    )
  );

  return destination_ticket_id;
end;
$$;
CREATE OR REPLACE FUNCTION "public"."split_open_ticket"("target_organization_id" "uuid", "target_source_ticket_id" "uuid", "target_label" "text", "target_lines" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.split_open_ticket_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_source_ticket_id,target_label,target_lines); end; $account$;

-- Extracted from database/baseline/0001_tindio_baseline.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.merge_open_tickets_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_source_ticket_id" "uuid", "target_destination_ticket_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  source_ticket public.open_tickets%rowtype;
  actor_employee_id uuid;
  source_lines jsonb;
  moved_line_count integer;
begin
  if target_source_ticket_id is null
    or target_destination_ticket_id is null
    or target_source_ticket_id = target_destination_ticket_id then
    raise exception 'Choose two distinct open tickets to merge.' using errcode = '23514';
  end if;

  select ticket.* into source_ticket
  from public.open_tickets ticket
  where ticket.id = target_source_ticket_id
    and ticket.organization_id = target_organization_id
    and ticket.status = 'open'
  for update;

  if source_ticket.id is null then
    raise exception 'The source ticket is no longer open.' using errcode = 'P0002';
  end if;

  actor_employee_id := private.require_actor_pos_shift_v1(target_actor,
    target_organization_id,
    source_ticket.store_id,
    source_ticket.register_id
  );

  select jsonb_agg(
    jsonb_build_object(
      'ticket_line_id', line.value ->> 'ticket_line_id',
      'quantity', line.value -> 'quantity'
    )
    order by line.ordinality
  )
  into source_lines
  from jsonb_array_elements(source_ticket.cart) with ordinality line(value, ordinality);

  moved_line_count := private.reallocate_open_ticket_lines_for_actor_v1(target_actor,
    target_organization_id,
    target_source_ticket_id,
    target_destination_ticket_id,
    source_lines,
    true,
    false
  );

  update public.open_tickets ticket
  set status = 'merged', merged_into_ticket_id = target_destination_ticket_id
  where ticket.id = target_source_ticket_id
    and ticket.organization_id = target_organization_id;

  perform private.write_audit_log(
    target_organization_id,
    'OPEN_TICKETS_MERGED',
    'ticket.merge',
    actor_employee_id,
    null,
    source_ticket.store_id,
    source_ticket.register_id,
    null,
    null,
    null,
    jsonb_build_object(
      'source_ticket_id', target_source_ticket_id,
      'destination_ticket_id', target_destination_ticket_id,
      'moved_line_count', moved_line_count
    )
  );
end;
$$;
CREATE OR REPLACE FUNCTION "public"."merge_open_tickets"("target_organization_id" "uuid", "target_source_ticket_id" "uuid", "target_destination_ticket_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin perform private.merge_open_tickets_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_source_ticket_id,target_destination_ticket_id); return; end; $account$;

-- Extracted from database/baseline/0001_tindio_baseline.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.move_open_ticket_lines_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_source_ticket_id" "uuid", "target_destination_ticket_id" "uuid", "target_lines" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  source_ticket public.open_tickets%rowtype;
  actor_employee_id uuid;
  moved_line_count integer;
begin
  select ticket.* into source_ticket
  from public.open_tickets ticket
  where ticket.id = target_source_ticket_id
    and ticket.organization_id = target_organization_id;

  if source_ticket.id is null then
    raise exception 'The source ticket was not found.' using errcode = 'P0002';
  end if;

  actor_employee_id := private.require_actor_pos_shift_v1(target_actor,
    target_organization_id,
    source_ticket.store_id,
    source_ticket.register_id
  );
  moved_line_count := private.reallocate_open_ticket_lines_for_actor_v1(target_actor,
    target_organization_id,
    target_source_ticket_id,
    target_destination_ticket_id,
    target_lines,
    false,
    false
  );

  perform private.write_audit_log(
    target_organization_id,
    'OPEN_TICKET_LINES_MOVED',
    'ticket.move',
    actor_employee_id,
    null,
    source_ticket.store_id,
    source_ticket.register_id,
    null,
    null,
    null,
    jsonb_build_object(
      'source_ticket_id', target_source_ticket_id,
      'destination_ticket_id', target_destination_ticket_id,
      'moved_line_count', moved_line_count
    )
  );
end;
$$;
CREATE OR REPLACE FUNCTION "public"."move_open_ticket_lines"("target_organization_id" "uuid", "target_source_ticket_id" "uuid", "target_destination_ticket_id" "uuid", "target_lines" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin perform private.move_open_ticket_lines_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_source_ticket_id,target_destination_ticket_id,target_lines); return; end; $account$;

-- Extracted from database/migrations/0002_provider_neutral_business_identity.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.search_pos_customers_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid", "target_query" "text", "target_limit" integer) RETURNS TABLE("customer_id" "uuid", "customer_number" bigint, "loyalty_card_code" "text", "full_name" "text", "phone" "text", "email" "text", "loyalty_points" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  normalized_query text := nullif(btrim(coalesce(target_query, '')), '');
begin
  if target_organization_id is null
    or target_store_id is null
    or target_limit not between 1 and 20 then
    raise exception 'A store and a result limit between 1 and 20 are required.' using errcode = '23514';
  end if;

  if normalized_query is not null and char_length(normalized_query) > 100 then
    raise exception 'Customer search is limited to 100 characters.' using errcode = '23514';
  end if;

  perform private.require_actor_pos_workspace_v1(target_actor,
    target_organization_id,
    target_store_id
  );

  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create'))
    or not exists (
      select 1
      from public.employees employee
      join public.employee_stores employee_store
        on employee_store.employee_id = employee.id
       and employee_store.organization_id = employee.organization_id
       and employee_store.store_id = target_store_id
      where employee.organization_id = target_organization_id
        and employee.id = (target_actor->>'employeeId')::uuid
        and employee.status = 'active'
    ) then
    raise exception 'POS customer access requires an active store assignment.' using errcode = '42501';
  end if;

  return query
  select
    customer.id,
    customer.customer_number,
    customer.loyalty_card_code,
    customer.full_name,
    customer.phone,
    customer.email,
    coalesce((
      select sum(transaction.points_delta)::integer
      from public.loyalty_transactions transaction
      where transaction.organization_id = customer.organization_id
        and transaction.customer_id = customer.id
    ), 0)::integer
  from public.customers customer
  where customer.organization_id = target_organization_id
    and customer.status = 'active'
    and (
      normalized_query is null
      or customer.full_name ilike '%' || normalized_query || '%'
      or coalesce(customer.phone, '') ilike '%' || normalized_query || '%'
      or coalesce(customer.email, '') ilike '%' || normalized_query || '%'
      or customer.loyalty_card_code ilike '%' || normalized_query || '%'
      or customer.customer_number::text = normalized_query
    )
  order by customer.full_name, customer.created_at desc
  limit target_limit;
end;
$$;
CREATE OR REPLACE FUNCTION "public"."search_pos_customers"("target_organization_id" "uuid", "target_store_id" "uuid", "target_query" "text", "target_limit" integer) RETURNS TABLE("customer_id" "uuid", "customer_number" bigint, "loyalty_card_code" "text", "full_name" "text", "phone" "text", "email" "text", "loyalty_points" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.search_pos_customers_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id,target_query,target_limit); end; $account$;

-- Extracted from database/baseline/0001_tindio_baseline.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.get_pos_open_tickets_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid") RETURNS TABLE("ticket_id" "uuid", "label" "text", "note" "text", "cart" "jsonb", "customer_id" "uuid", "customer_number" bigint, "loyalty_card_code" "text", "customer_full_name" "text", "customer_phone" "text", "customer_email" "text", "customer_loyalty_points" integer, "dining_option_id" "uuid", "assigned_employee_id" "uuid", "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_actor_pos_capabilities_v1(target_actor,
    target_organization_id,
    array['pos.access', 'sales.create', 'tickets.manage']
  );
  perform private.require_actor_pos_shift_v1(target_actor,
    target_organization_id,
    target_store_id,
    target_register_id
  );

  return query
  select
    ticket.id,
    ticket.label,
    ticket.note,
    ticket.cart,
    customer.id,
    customer.customer_number,
    customer.loyalty_card_code,
    customer.full_name,
    customer.phone,
    customer.email,
    coalesce((
      select sum(transaction.points_delta)::integer
      from public.loyalty_transactions transaction
      where transaction.organization_id = ticket.organization_id
        and transaction.customer_id = customer.id
    ), 0)::integer,
    ticket.dining_option_id,
    ticket.assigned_employee_id,
    ticket.updated_at
  from public.open_tickets ticket
  left join public.customers customer
    on customer.id = ticket.customer_id
   and customer.organization_id = ticket.organization_id
  where ticket.organization_id = target_organization_id
    and ticket.store_id = target_store_id
    and ticket.register_id = target_register_id
    and ticket.status = 'open'
  order by ticket.updated_at desc, ticket.id;
end;
$$;
CREATE OR REPLACE FUNCTION "public"."get_pos_open_tickets"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid") RETURNS TABLE("ticket_id" "uuid", "label" "text", "note" "text", "cart" "jsonb", "customer_id" "uuid", "customer_number" bigint, "loyalty_card_code" "text", "customer_full_name" "text", "customer_phone" "text", "customer_email" "text", "customer_loyalty_points" integer, "dining_option_id" "uuid", "assigned_employee_id" "uuid", "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.get_pos_open_tickets_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id,target_register_id); end; $account$;

-- Extracted from database/baseline/0001_tindio_baseline.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.get_pos_ticket_assignees_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid") RETURNS TABLE("employee_id" "uuid", "full_name" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_actor_pos_workspace_v1(target_actor,target_organization_id, target_store_id);

  if not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'employees.manage')) then
    raise exception 'Employee management permission is required to assign tickets.' using errcode = '42501';
  end if;

  return query
  select
    employee.id,
    coalesce(nullif(btrim(profile.full_name), ''), profile.email)
  from public.employees employee
  join public.employee_stores employee_store
    on employee_store.employee_id = employee.id
   and employee_store.organization_id = employee.organization_id
  join public.profiles profile on profile.id = employee.profile_id
  where employee.organization_id = target_organization_id
    and employee_store.store_id = target_store_id
    and employee.status = 'active'
  order by lower(coalesce(nullif(btrim(profile.full_name), ''), profile.email)), employee.id;
end;
$$;
CREATE OR REPLACE FUNCTION "public"."get_pos_ticket_assignees"("target_organization_id" "uuid", "target_store_id" "uuid") RETURNS TABLE("employee_id" "uuid", "full_name" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.get_pos_ticket_assignees_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id); end; $account$;

-- Extracted from database/migrations/0076_upx_loyalty_only_checkout.sql; account adapter retains its original signature.
CREATE OR REPLACE FUNCTION private.quote_account_discount_v1_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb", "target_customer_id" "uuid", "target_loyalty_redemption_points" integer, "target_discount_id" "uuid", "target_tax_rate_id" "uuid", "target_dining_option_id" "uuid", "target_open_ticket_id" "uuid") RETURNS jsonb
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

  request_payload := jsonb_build_object('items', target_items, 'payments', target_payments, 'store_id', target_store_id, 'register_id', target_register_id, 'customer_id', target_customer_id, 'loyalty_redemption_points', coalesce(target_loyalty_redemption_points, 0), 'discount_id', target_discount_id, 'tax_rate_id', target_tax_rate_id, 'dining_option_id', target_dining_option_id, 'open_ticket_id', target_open_ticket_id);
  perform private.require_actor_pos_shift_v1(target_actor,
    target_organization_id,
    target_store_id,
    target_register_id
  );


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

  return jsonb_build_object('kind','ACCOUNT_DISCOUNT_APPROVAL','organizationId',target_organization_id,'profileId',case when target_actor->>'kind'='HUMAN_ACCOUNT' then (target_actor->>'profileId')::uuid else null end,'employeeId',actor_employee_id,'storeId',target_store_id,'registerId',target_register_id,'shiftId',(select id from public.shifts where organization_id=target_organization_id and store_id=target_store_id and register_id=target_register_id and status='open'),'checkoutKey',target_idempotency_key,'checkout',request_payload,'quote',jsonb_build_object('subtotalMinor',subtotal,'discountMinor',discount_total,'taxMinor',tax_total,'totalMinor',grand_total,'taxInclusive',tax_inclusive,'currencyCode',(select currency_code from public.organizations where id=target_organization_id),'discountDefinition',to_jsonb(selected_discount),'taxDefinition',to_jsonb(selected_tax),'loyaltyDefinition',to_jsonb(loyalty_program),'redemptionMinor',redemption_minor,'quotedLines',quoted_lines)) || case when target_actor->>'kind'='HUMAN_ACCOUNT' then '{}'::jsonb else jsonb_build_object('kind','STATION_WORKSPACE_APPROVAL','profileId',null,'operatorSessionId',target_actor->'sessionId','originalSessionId',target_actor->'sessionId','deviceId',target_actor->'deviceId') end;
end;
$_$;
CREATE OR REPLACE FUNCTION "private"."quote_account_discount_v1"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb", "target_customer_id" "uuid", "target_loyalty_redemption_points" integer, "target_discount_id" "uuid", "target_tax_rate_id" "uuid", "target_dining_option_id" "uuid", "target_open_ticket_id" "uuid") RETURNS jsonb
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.quote_account_discount_v1_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id,target_register_id,target_idempotency_key,target_items,target_payments,target_customer_id,target_loyalty_redemption_points,target_discount_id,target_tax_rate_id,target_dining_option_id,target_open_ticket_id); end; $account$;

-- Extracted from database/migrations/0076_upx_loyalty_only_checkout.sql; account adapter retains its original signature.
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
CREATE OR REPLACE FUNCTION "private"."checkout_advanced_sale_v2"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb", "target_customer_id" "uuid", "target_loyalty_redemption_points" integer, "target_discount_id" "uuid", "target_tax_rate_id" "uuid", "target_dining_option_id" "uuid", "target_open_ticket_id" "uuid",target_approval_request_id uuid,target_expected_total_minor bigint) RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.checkout_advanced_sale_v2_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id,target_register_id,target_idempotency_key,target_items,target_payments,target_customer_id,target_loyalty_redemption_points,target_discount_id,target_tax_rate_id,target_dining_option_id,target_open_ticket_id,target_approval_request_id,target_expected_total_minor); end; $account$;
create table private.station_workspace_checkout_intents(
 organization_id uuid not null references public.organizations(id),idempotency_key uuid not null,
 device_id uuid not null references public.pos_devices(id),original_session_id uuid not null references public.pos_operator_sessions(id),
 employee_id uuid not null references public.employees(id),request_payload jsonb not null,
 status text not null check(status in('UNRESOLVED','COMPLETED','CANCELLED')),sale_id uuid references public.sales(id),
 primary key(organization_id,idempotency_key),check((status='COMPLETED')=(sale_id is not null))
);
revoke all on table private.station_workspace_checkout_intents from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;

create function private.station_workspace_actor_v1(target_state jsonb) returns jsonb
language sql security definer set search_path='' as $$
 select jsonb_build_object('kind',target_state#>>'{session,kind}','organizationId',target_state#>>'{station,organizationId}',
 'storeId',target_state#>>'{station,storeId}','registerId',target_state#>>'{station,registerId}',
 'deviceId',target_state#>>'{station,deviceId}','employeeId',target_state#>>'{session,employeeId}',
 'sessionId',target_state#>>'{session,sessionId}');
$$;

create function private.station_workspace_reference_v1(actor jsonb,permissions jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare org uuid:=(actor->>'organizationId')::uuid;store uuid:=(actor->>'storeId')::uuid;features jsonb;assignees jsonb:='[]'::jsonb;
begin
 select coalesce(jsonb_object_agg(feature_key,is_enabled),'{}'::jsonb) into features from public.organization_features where organization_id=org;
 if permissions?'employees.manage' and coalesce((features->>'open_tickets')::boolean,false) and exists(select 1 from public.shifts where organization_id=org and store_id=store and register_id=(actor->>'registerId')::uuid and opened_by_employee_id=(actor->>'employeeId')::uuid and status='open') then
 select coalesce(jsonb_agg(jsonb_build_object('id',employee_id,'fullName',full_name)),'[]'::jsonb) into assignees from private.get_pos_ticket_assignees_for_actor_v1(actor,org,store);end if;
 return jsonb_build_object('kind','REFERENCE','permissions',permissions,'features',features,
 'diningOptions',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'isDefault',is_default) order by sort_order,name,id) from public.dining_options where organization_id=org and is_active),'[]'::jsonb),
 'ticketTemplates',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'note',note,'diningOptionId',dining_option_id) order by sort_order,label,id) from public.ticket_templates where organization_id=org and is_active),'[]'::jsonb),
 'ticketAssignees',assignees,
 'loyaltyProgram',(select jsonb_build_object('isEnabled',is_enabled,'earnSpendMinor',earn_spend_minor,'earnPoints',earn_points,'redemptionValueMinor',redemption_value_minor,'minimumRedemptionPoints',minimum_redemption_points) from public.loyalty_programs where organization_id=org),
 'paymentMethods',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'storeId',sm.store_id,'offlinePolicy',m.offline_policy,'sortOrder',m.sort_order,'name',m.name,'code',m.code,'type',m.payment_type,'requiresReference',m.requires_reference) order by m.sort_order,m.name,m.id)
 from public.payment_methods m join public.store_payment_methods sm on sm.payment_method_id=m.id and sm.organization_id=m.organization_id and sm.store_id=store and sm.is_enabled
 where m.organization_id=org and m.is_enabled and not m.is_loyalty_redemption),'[]'::jsonb));
end;$$;

create function private.station_workspace_approval_v1(actor jsonb,operation jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare org uuid:=(actor->>'organizationId')::uuid;c jsonb:=operation->'_checkout';candidate jsonb:=operation->'checkout';payload jsonb;quote jsonb;r public.approval_requests%rowtype;
 key_id uuid:=(c->>'target_idempotency_key')::uuid;employee uuid:=(actor->>'employeeId')::uuid;action text:=operation->>'action';decision text;failed boolean:=false;
begin
 payload:=private.quote_account_discount_v1_for_actor_v1(actor,org,(actor->>'storeId')::uuid,(actor->>'registerId')::uuid,key_id,c->'target_items',c->'target_payments',
 (c->>'target_customer_id')::uuid,(c->>'target_loyalty_redemption_points')::integer,(c->>'target_discount_id')::uuid,(c->>'target_tax_rate_id')::uuid,(c->>'target_dining_option_id')::uuid,(c->>'target_open_ticket_id')::uuid);
 quote:=payload->'quote';
 if (quote->>'totalMinor')::bigint is distinct from (candidate#>>'{discountApproval,expectedTotalMinor}')::bigint then raise exception 'The checkout quote changed.' using errcode='23514';end if;
 decision:=case when (c->>'target_discount_id') is null then 'ALLOWED' else private.approval_decision(org,'discounts.apply',(quote->>'discountMinor')::bigint) end;
 if action='approval-prepare' and decision in('ALLOWED','DENIED') then return jsonb_build_object('kind','APPROVAL','originalSessionId',actor->'sessionId','checkoutKey',key_id,'quote',quote,'decision',decision,'requestId',null);end if;
 if not private.actor_pos_has_permission_v1(actor,org,'approvals.request') then raise exception 'Approval request permission is required.' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(org::text||':workspace-approval:'||key_id::text,0));
 if action='approval-prepare' then
  select * into r from public.approval_requests where organization_id=org and operation_code='discounts.apply' and request_payload->>'kind'='STATION_WORKSPACE_APPROVAL' and request_payload->>'operatorSessionId'=actor->>'sessionId' and request_payload->>'checkoutKey'=key_id::text order by requested_at desc limit 1 for update;
  if r.id is not null and r.request_payload is distinct from payload then raise exception 'The approval belongs to another candidate.' using errcode='23514';end if;
  if r.id is null then insert into public.approval_requests(organization_id,store_id,register_id,requested_by_employee_id,operation_code,requested_amount_minor,reason,request_payload)
   values(org,(actor->>'storeId')::uuid,(actor->>'registerId')::uuid,employee,'discounts.apply',(quote->>'discountMinor')::bigint,'Discount approval for prepared station checkout',payload) returning * into r;end if;
 else select * into r from public.approval_requests where organization_id=org and id=(operation->>'requestId')::uuid for update;end if;
 if r.id is null or r.request_payload is distinct from payload or r.requested_by_employee_id<>employee then raise exception 'This approval is unavailable.' using errcode='23514';end if;
 if decision<>'DENIED' then
  if r.expires_at<=now() then decision:='EXPIRED';
  else
   if action='approval-manager' and r.status='PENDING' then
    failed:=coalesce((private.approve_station_discount_manager_v1(org,r.id,operation->>'employeeNumber',operation->>'pin',employee)->>'ok')::boolean,false) is not true;
    select * into r from public.approval_requests where id=r.id;
   end if;
   decision:=case when r.status='PENDING' then 'APPROVAL_REQUIRED' else r.status end;
  end if;
 end if;
 return jsonb_build_object('kind','APPROVAL','originalSessionId',actor->'sessionId','checkoutKey',key_id,'requestId',r.id,'decision',decision,'verificationFailed',failed,'quote',quote);
end;$$;

create function private.station_workspace_checkout_v1(actor jsonb,operation jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare org uuid:=(actor->>'organizationId')::uuid;employee uuid:=(actor->>'employeeId')::uuid;c jsonb:=operation->'_checkout';
 key_id uuid:=(c->>'target_idempotency_key')::uuid;original_session uuid:=(operation->>'originalSessionId')::uuid;
 intent private.station_workspace_checkout_intents%rowtype;original_actor jsonb;done record;data jsonb;payload jsonb;replayed boolean:=true;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(org::text||':station-workspace:'||key_id::text,0));
 perform 1 from public.pos_operator_sessions s where s.id=original_session and s.organization_id=org and s.device_id=(actor->>'deviceId')::uuid and s.store_id=(actor->>'storeId')::uuid and s.register_id=(actor->>'registerId')::uuid and s.employee_id=employee and s.operator_kind='INDIVIDUAL_OPERATOR' for key share;
 if not found then raise exception 'This checkout belongs to another operator or station.' using errcode='42501';end if;
 payload:=operation->'checkout';
 select * into intent from private.station_workspace_checkout_intents where organization_id=org and idempotency_key=key_id for update;
 if intent.idempotency_key is not null and (intent.employee_id<>employee or intent.device_id<>(actor->>'deviceId')::uuid or intent.original_session_id<>original_session or intent.request_payload is distinct from payload) then raise exception 'This checkout key belongs to another request.' using errcode='23505';end if;
 if intent.idempotency_key is null then
  if operation->>'action'='checkout-outcome' then return jsonb_build_object('kind','CHECKOUT','originalSessionId',original_session,'checkoutKey',key_id,'status','UNRESOLVED','result',null);end if;
  if exists(select 1 from public.advanced_checkout_requests where organization_id=org and idempotency_key=key_id) then raise exception 'This checkout key is already in use.' using errcode='23505';end if;
  insert into private.station_workspace_checkout_intents values(org,key_id,(actor->>'deviceId')::uuid,original_session,employee,payload,case when operation->>'action'='checkout-cancel' then 'CANCELLED' else 'UNRESOLVED' end,null) returning * into intent;
 end if;
 if intent.status='UNRESOLVED' and operation->>'action'='checkout-cancel' then
  update private.station_workspace_checkout_intents set status='CANCELLED' where organization_id=org and idempotency_key=key_id returning * into intent;
  update public.approval_requests set status='CANCELLED',updated_at=now() where organization_id=org and operation_code='discounts.apply' and requested_by_employee_id=employee and status in('PENDING','APPROVED') and request_payload->>'kind'='STATION_WORKSPACE_APPROVAL' and request_payload->>'operatorSessionId'=original_session::text and request_payload->>'checkoutKey'=key_id::text;
 end if;
 if intent.status='UNRESOLVED' and operation->>'action'='checkout' then
  -- A fresh session may recover or cancel the old intent, but cannot execute a new mutation as that old session.
  if original_session is distinct from (actor->>'sessionId')::uuid then raise exception 'Recover the original checkout outcome before starting another checkout.' using errcode='42501';end if;
  select * into done from private.checkout_advanced_sale_v2_for_actor_v1(actor,org,(actor->>'storeId')::uuid,(actor->>'registerId')::uuid,key_id,
   c->'target_items',c->'target_payments',(c->>'target_customer_id')::uuid,(c->>'target_loyalty_redemption_points')::integer,(c->>'target_discount_id')::uuid,(c->>'target_tax_rate_id')::uuid,(c->>'target_dining_option_id')::uuid,(c->>'target_open_ticket_id')::uuid,
   (payload#>>'{discountApproval,requestId}')::uuid,(payload#>>'{discountApproval,expectedTotalMinor}')::bigint);
  replayed:=done.was_replayed;
  update private.station_workspace_checkout_intents set status='COMPLETED',sale_id=done.sale_id where organization_id=org and idempotency_key=key_id returning * into intent;
 end if;
 if intent.status='COMPLETED' then
  select jsonb_build_object('sale_id',s.id,'receipt_number',r.receipt_number,'total_minor',s.total_minor,'change_minor',coalesce((select sum(change_given_minor) from public.payments where sale_id=s.id and organization_id=org),0),'was_replayed',replayed,
   'payment_summary',coalesce((select jsonb_agg(jsonb_build_object('payment_method_id',p.payment_method_id,'name',p.payment_method_name_snapshot,'code',p.payment_method_code_snapshot,'type',p.payment_method_type_snapshot,'amount_minor',p.amount_minor,'amount_tendered_minor',p.amount_tendered_minor,'change_given_minor',p.change_given_minor,'reference_number',p.reference_number,'note',p.note) order by p.created_at,p.id) from public.payments p where p.sale_id=s.id and p.organization_id=org),'[]'::jsonb))
  into data from public.sales s join public.receipts r on r.sale_id=s.id and r.organization_id=s.organization_id where s.id=intent.sale_id and s.organization_id=org and s.operator_session_id=original_session and s.cashier_employee_id=employee;
  if data is null then raise exception 'The recorded checkout outcome could not be verified.' using errcode='23514';end if;
 end if;
 return jsonb_build_object('kind','CHECKOUT','originalSessionId',original_session,'checkoutKey',key_id,'status',intent.status,'result',null,'_checkoutRow',data);
end;$$;

create function public.station_workspace_v1(target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid,target_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state jsonb;actor jsonb;permissions jsonb;operation text:=target_payload->>'action';reply jsonb;result jsonb;org uuid:=target_organization_id;store uuid;register_id uuid;employee uuid;required text[]:=array['pos.access','sales.create'];
 c jsonb:=target_payload->'_checkout';t jsonb:=target_payload->'_ticket';ticket_id uuid;customer public.customers%rowtype;features jsonb;row_value record;
begin
 state:=public.validate_pos_operator_session_v1(org,target_device_id,target_secret,target_app_version,target_session_id);
 if state->>'ok' is distinct from 'true' then return state;end if;
 if state#>>'{session,kind}' is distinct from 'INDIVIDUAL_OPERATOR' or state#>>'{session,sessionId}' is distinct from target_session_id::text or state#>>'{session,deviceId}' is distinct from target_device_id::text then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 actor:=private.station_workspace_actor_v1(state);permissions:=state#>'{session,permissions}';store:=(actor->>'storeId')::uuid;register_id:=(actor->>'registerId')::uuid;employee:=(actor->>'employeeId')::uuid;
 if operation not in('reference','customers','customer-create','tickets','ticket-save','ticket-cancel','ticket-split','ticket-merge','ticket-move-lines','checkout','checkout-outcome','checkout-cancel','approval-prepare','approval-status','approval-manager') then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 if operation='customer-create' then required:=required||array['customers.manage'];end if;
 if operation like 'ticket-%' or operation='tickets' or nullif(c->>'target_open_ticket_id','') is not null then required:=required||array['tickets.manage'];end if;
 if operation like 'checkout%' or operation like 'approval-%' then required:=required||array['payments.accept'];end if;
 if nullif(c->>'target_discount_id','') is not null then required:=required||array['discounts.apply'];end if;
 if not coalesce(permissions,'[]'::jsonb)?&required then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 select coalesce(jsonb_object_agg(feature_key,is_enabled),'{}'::jsonb) into features from public.organization_features where organization_id=org;
 if ('tickets.manage'=any(required)) and coalesce((features->>'open_tickets')::boolean,false) is not true then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 if nullif(c->>'target_dining_option_id','') is not null and coalesce((features->>'dining')::boolean,false) is not true then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 -- References are available before opening the drawer; all transaction actions require its current owner.
 if operation not in('reference','checkout-outcome','checkout-cancel') then perform private.require_actor_pos_shift_v1(actor,org,store,register_id);end if;
 reply:=jsonb_build_object('ok',true,'organizationId',org,'deviceId',target_device_id,'storeId',store,'registerId',register_id,'employeeId',employee,'currentOperatorSessionId',target_session_id);
 if c is not null and ((c->>'target_store_id')::uuid is distinct from store or (c->>'target_register_id')::uuid is distinct from register_id or (c->>'target_organization_id')::uuid is distinct from org) then raise exception 'Checkout station scope changed.' using errcode='42501';end if;
 if t is not null and operation='ticket-save' and ((t->>'target_store_id')::uuid is distinct from store or (t->>'target_register_id')::uuid is distinct from register_id) then raise exception 'Ticket station scope changed.' using errcode='42501';end if;
 if operation='reference' then result:=private.station_workspace_reference_v1(actor,permissions);
 elsif operation='customers' then
  select jsonb_build_object('kind','CUSTOMERS','customers',coalesce(jsonb_agg(jsonb_build_object('id',customer_id,'customerNumber',customer_number,'loyaltyCardCode',loyalty_card_code,'fullName',full_name,'phone',phone,'email',email,'loyaltyPoints',loyalty_points)),'[]'::jsonb)) into result
  from private.search_pos_customers_for_actor_v1(actor,org,store,target_payload->>'query',20);
 elsif operation='customer-create' then
  insert into public.customers(organization_id,full_name,email,phone,address,birthday,notes,loyalty_card_code)
  values(org,target_payload#>>'{customer,fullName}',nullif(target_payload#>>'{customer,email}',''),nullif(target_payload#>>'{customer,phone}',''),nullif(target_payload#>>'{customer,address}',''),nullif(target_payload#>>'{customer,birthday}','')::date,nullif(target_payload#>>'{customer,notes}',''),nullif(target_payload#>>'{customer,loyaltyCardCode}','')) returning * into customer;
  result:=jsonb_build_object('kind','CUSTOMER_CREATED','customer',jsonb_build_object('id',customer.id,'customerNumber',customer.customer_number,'loyaltyCardCode',customer.loyalty_card_code,'fullName',customer.full_name,'phone',customer.phone,'email',customer.email,'loyaltyPoints',0));
 elsif operation='tickets' then
  select jsonb_build_object('kind','TICKETS','_tickets',coalesce(jsonb_agg(to_jsonb(ticket_row)),'[]'::jsonb)) into result from private.get_pos_open_tickets_for_actor_v1(actor,org,store,register_id) ticket_row;
 elsif operation='ticket-save' then
  select saved.ticket_id into ticket_id from private.save_open_ticket_v2_for_actor_v1(actor,org,store,register_id,(t->>'target_ticket_id')::uuid,(t->>'target_customer_id')::uuid,(t->>'target_dining_option_id')::uuid,(t->>'target_assigned_employee_id')::uuid,t->>'target_label',t->>'target_note',t->'target_cart') saved;
  result:=jsonb_build_object('kind','TICKET_CHANGED','ticketId',ticket_id);
 elsif operation='ticket-cancel' then perform private.cancel_open_ticket_for_actor_v1(actor,org,(target_payload->>'ticketId')::uuid);result:=jsonb_build_object('kind','TICKET_CHANGED','ticketId',target_payload->'ticketId');
 elsif operation='ticket-split' then
  ticket_id:=private.split_open_ticket_for_actor_v1(actor,org,(target_payload#>>'{ticket,sourceTicketId}')::uuid,target_payload#>>'{ticket,label}',t->'target_lines');result:=jsonb_build_object('kind','TICKET_CHANGED','ticketId',ticket_id);
 elsif operation='ticket-merge' then
  perform private.merge_open_tickets_for_actor_v1(actor,org,(target_payload#>>'{ticket,sourceTicketId}')::uuid,(target_payload#>>'{ticket,destinationTicketId}')::uuid);result:=jsonb_build_object('kind','TICKET_CHANGED','ticketId',target_payload#>'{ticket,destinationTicketId}');
 elsif operation='ticket-move-lines' then
  perform private.move_open_ticket_lines_for_actor_v1(actor,org,(target_payload#>>'{ticket,sourceTicketId}')::uuid,(target_payload#>>'{ticket,destinationTicketId}')::uuid,t->'target_lines');result:=jsonb_build_object('kind','TICKET_CHANGED','ticketId',target_payload#>'{ticket,destinationTicketId}');
 elsif operation like 'approval-%' then result:=private.station_workspace_approval_v1(actor,target_payload);
 else result:=private.station_workspace_checkout_v1(actor,target_payload);end if;
 return reply||result;
exception when insufficient_privilege then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');
 when check_violation or invalid_text_representation or unique_violation or no_data_found or invalid_datetime_format then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
end;$$;

-- Client roles may execute only their authenticated wrappers.
do $acl$ declare fn record;begin
 for fn in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and (p.proname=any(array['checkout_catalog_special_sale_for_actor_v1','checkout_sale_v1_for_actor_v1','checkout_sale_for_actor_v1','save_open_ticket_v2_for_actor_v1','cancel_open_ticket_for_actor_v1','reallocate_open_ticket_lines_for_actor_v1','split_open_ticket_for_actor_v1','merge_open_tickets_for_actor_v1','move_open_ticket_lines_for_actor_v1','search_pos_customers_for_actor_v1','get_pos_open_tickets_for_actor_v1','get_pos_ticket_assignees_for_actor_v1','quote_account_discount_v1_for_actor_v1','checkout_advanced_sale_v2_for_actor_v1','account_pos_actor_v1','actor_pos_has_permission_v1','require_actor_pos_shift_v1','require_actor_pos_workspace_v1','require_actor_pos_capabilities_v1','station_workspace_actor_v1','station_workspace_checkout_v1','station_workspace_reference_v1','station_workspace_approval_v1'])) loop
 execute format('revoke all on function %s from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api',fn.signature);end loop;
end;$acl$;
revoke all on function public.station_workspace_v1(uuid,uuid,text,text,uuid,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service;
grant execute on function public.station_workspace_v1(uuid,uuid,text,text,uuid,jsonb) to tindio_station_api;
commit;
