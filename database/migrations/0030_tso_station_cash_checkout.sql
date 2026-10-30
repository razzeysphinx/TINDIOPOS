-- TSO-3 station cash checkout. The public wrapper is granted only after the
-- transaction, attribution constraints, and cash-only policy are installed.
begin;

alter table public.pos_access_policies
  add column allow_shared_drawer_sales boolean not null default false;

alter table public.checkout_requests
  alter column actor_employee_id drop not null,
  add column operator_session_id uuid,
  add constraint checkout_requests_actor_present check
    (actor_employee_id is not null or operator_session_id is not null),
  add constraint checkout_requests_operator_session_fk foreign key
    (operator_session_id, organization_id)
    references public.pos_operator_sessions (id, organization_id) on delete restrict;

create function private.guard_station_checkout_request_actor()
returns trigger language plpgsql security definer set search_path = '' as $$
declare issued_session public.pos_operator_sessions%rowtype;
begin
  if tg_op = 'UPDATE' then
    if (new.organization_id, new.actor_employee_id, new.operator_session_id,
        new.idempotency_key, new.request_payload)
      is distinct from
       (old.organization_id, old.actor_employee_id, old.operator_session_id,
        old.idempotency_key, old.request_payload) then
      raise exception 'Checkout request identity is immutable.' using errcode = '23514';
    end if;
    return new;
  end if;
  if new.operator_session_id is null then return new; end if;
  select session.* into issued_session from public.pos_operator_sessions session
  where session.id = new.operator_session_id
    and session.organization_id = new.organization_id for key share;
  if issued_session.id is null
    or new.actor_employee_id is distinct from issued_session.employee_id then
    raise exception 'Checkout request actor does not match the operator session.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_station_checkout_request_actor()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
create trigger guard_station_checkout_request_actor
  before insert or update on public.checkout_requests
  for each row execute function private.guard_station_checkout_request_actor();

alter table public.sales
  alter column cashier_employee_id drop not null,
  add constraint sales_employee_or_shared_session check
    (cashier_employee_id is not null or
      (operator_session_id is not null
       and operator_kind is not null
       and operator_kind = 'SHARED_LOCATION_OPERATOR'));

create or replace function private.assign_open_shift_to_sale()
returns trigger language plpgsql security definer set search_path = '' as $$
declare active_shift_id uuid; session_kind text;
begin
  if new.operator_session_id is not null then
    select session.operator_kind into session_kind
    from public.pos_operator_sessions session
    where session.id = new.operator_session_id
      and session.organization_id = new.organization_id
      and session.store_id = new.store_id
      and session.register_id = new.register_id for key share;
    if session_kind is null then
      raise exception 'Sale operator session scope mismatch.' using errcode = '23514';
    end if;
  end if;
  select shift.id into active_shift_id
  from public.shifts shift
  where shift.organization_id = new.organization_id
    and shift.store_id = new.store_id
    and shift.register_id = new.register_id
    and shift.status = 'open'
    and ((session_kind = 'SHARED_LOCATION_OPERATOR'
      and exists (select 1 from public.employees custodian
        join public.employee_stores assignment
          on assignment.organization_id = custodian.organization_id
            and assignment.employee_id = custodian.id
            and assignment.store_id = shift.store_id
        where custodian.id = shift.opened_by_employee_id
          and custodian.organization_id = shift.organization_id
          and custodian.status = 'active'
          and private.employee_has_permission(
            shift.organization_id, custodian.id, 'shifts.open')
          and private.employee_has_permission(
            shift.organization_id, custodian.id, 'approvals.authorize')))
      or (session_kind is distinct from 'SHARED_LOCATION_OPERATOR'
        and shift.opened_by_employee_id = new.cashier_employee_id))
  for update of shift;
  if active_shift_id is null then
    raise exception 'Open a register shift before completing sales on this register.'
      using errcode = '23514';
  end if;
  new.shift_id := active_shift_id;
  return new;
end;
$$;

alter table public.inventory_movements
  alter column actor_employee_id drop not null,
  add constraint inventory_movements_employee_or_shared_sale check
    (actor_employee_id is not null or
      (movement_type = 'SALE' and operator_session_id is not null
       and source_type in ('sale', 'composite_sale') and source_id is not null));

create function private.bind_sale_inventory_operator()
returns trigger language plpgsql security definer set search_path = '' as $$
declare sale_actor uuid; sale_session uuid;
begin
  if new.movement_type <> 'SALE'
    or new.source_type not in ('sale', 'composite_sale') then
    return new;
  end if;
  select sale.cashier_employee_id, sale.operator_session_id
    into sale_actor, sale_session
  from public.sales sale
  where sale.id = new.source_id and sale.organization_id = new.organization_id
    and sale.store_id = new.store_id;
  if not found or new.actor_employee_id is distinct from sale_actor
    or (new.operator_session_id is not null
      and new.operator_session_id is distinct from sale_session) then
    raise exception 'Inventory sale actor does not match its source sale.'
      using errcode = '23514';
  end if;
  new.operator_session_id := sale_session;
  return new;
end;
$$;
revoke all on function private.bind_sale_inventory_operator()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
create trigger bind_sale_inventory_operator
  before insert on public.inventory_movements
  for each row execute function private.bind_sale_inventory_operator();

create or replace function private.enforce_inventory_movement_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare catalog_unit text;
begin
  select product.unit into catalog_unit from public.products product
  where product.id = new.product_id and product.organization_id = new.organization_id
    and product.track_inventory;
  if catalog_unit is null then
    raise exception 'Inventory movements require an inventory-tracked product.'
      using errcode = '23514';
  end if;
  if new.actor_employee_id is null
    and not (new.movement_type = 'SALE' and new.operator_session_id is not null
      and new.source_type in ('sale', 'composite_sale') and new.source_id is not null) then
    raise exception 'Inventory movements require an employee or shared sale actor.'
      using errcode = '23514';
  end if;
  new.unit_snapshot := coalesce(nullif(btrim(new.unit_snapshot), ''), catalog_unit);
  new.operation_id := coalesce(new.operation_id, new.source_id, new.id);
  if new.operation_id is null then
    raise exception 'Inventory movements require an immutable operation identity.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION "private"."consume_station_made_to_order_composite_sale"("target_organization_id" "uuid", "target_store_id" "uuid", "target_product_id" "uuid", "target_quantity" numeric, "target_actor_employee_id" "uuid", "target_sale_id" "uuid", "target_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  component record;
  component_level public.inventory_levels%rowtype;
  component_quantity numeric(14,3);
begin
  if target_organization_id is null
    or target_store_id is null
    or target_product_id is null
    or target_sale_id is null
    or target_quantity is null
    or target_quantity <= 0
    or target_quantity <> round(target_quantity, 3) then
    raise exception 'A valid made-to-order sale quantity is required.'
      using errcode = '23514';
  end if;

  if target_actor_employee_id is null and not exists (
    select 1 from public.sales sale
    where sale.id = target_sale_id and sale.organization_id = target_organization_id
      and sale.store_id = target_store_id
      and sale.operator_kind = 'SHARED_LOCATION_OPERATOR'
      and sale.operator_session_id is not null
  ) then
    raise exception 'A shared station sale is required for a null inventory actor.'
      using errcode = '23514';
  end if;

  if not private.is_made_to_order_composite(
    target_organization_id,
    target_product_id
  ) then
    raise exception 'That product is not a made-to-order composite.'
      using errcode = '23514';
  end if;

  for component in
    select
      recipe.component_product_id,
      recipe.component_variant_id,
      recipe.quantity_per_composite,
      component_product.name
    from public.product_components recipe
    join public.products component_product
      on component_product.id = recipe.component_product_id
     and component_product.organization_id = recipe.organization_id
    where recipe.organization_id = target_organization_id
      and recipe.product_id = target_product_id
      and component_product.track_inventory
    order by recipe.component_product_id, recipe.component_variant_id
  loop
    component_quantity :=
      round(component.quantity_per_composite * target_quantity, 3);

    select level.*
    into component_level
    from public.inventory_levels level
    where level.organization_id = target_organization_id
      and level.store_id = target_store_id
      and level.product_id = component.component_product_id
      and level.variant_id is not distinct from component.component_variant_id
    for update;

    if component_level.id is null then
      raise exception
        'The stock projection is not initialized for composite component %.',
        component.name
        using errcode = '23514';
    end if;

    perform private.apply_inventory_change_v2(
      target_organization_id,
      target_store_id,
      component.component_product_id,
      component.component_variant_id,
      -component_quantity,
      'SALE',
      target_actor_employee_id,
      coalesce(nullif(btrim(target_reason), ''), 'Made-to-order composite sale'),
      'composite_sale',
      target_sale_id,
      component_level.average_cost_minor
    );
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "private"."checkout_station_cash_v1"("target_organization_id" "uuid", "target_store_id" "uuid", "target_register_id" "uuid", "target_session_id" "uuid", "target_idempotency_key" "uuid", "target_items" "jsonb", "target_payments" "jsonb") RETURNS TABLE("sale_id" "uuid", "receipt_number" bigint, "total_minor" bigint, "change_minor" bigint, "payment_summary" "jsonb", "was_replayed" boolean)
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

create function public.checkout_pos_station_cash_v1(
  target_organization_id uuid, target_store_id uuid, target_register_id uuid,
  target_device_id uuid, target_secret text, target_app_version text,
  target_session_id uuid, target_idempotency_key uuid, target_items jsonb,
  target_cash_method_id uuid, target_tendered_minor bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  state jsonb;
  drawer_allowed boolean;
  checkout_result record;
  recorded_sale public.sales%rowtype;
  recorded_payment public.payments%rowtype;
begin
  if target_organization_id is null or target_store_id is null
    or target_register_id is null or target_device_id is null
    or target_session_id is null or target_idempotency_key is null
    or target_cash_method_id is null or target_tendered_minor is null
    or target_tendered_minor not between 1 and 1000000000000
    or target_items is null or jsonb_typeof(target_items) <> 'array'
    or jsonb_array_length(target_items) not between 1 and 100 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  if exists (
    select 1 from jsonb_array_elements(target_items) item(value)
    where jsonb_typeof(item.value) <> 'object'
      or exists (select 1 from jsonb_object_keys(item.value) key(name)
        where key.name not in ('product_id', 'variant_id', 'quantity'))
  ) then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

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

  select * into checkout_result from private.checkout_station_cash_v1(
    target_organization_id, target_store_id, target_register_id,
    target_session_id, target_idempotency_key, target_items,
    jsonb_build_array(jsonb_build_object(
      'payment_method_id', target_cash_method_id,
      'amount_tendered_minor', target_tendered_minor)));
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
  return jsonb_build_object(
    'ok', true, 'saleId', recorded_sale.id,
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
end;
$$;

revoke all on function private.consume_station_made_to_order_composite_sale(
  uuid, uuid, uuid, numeric, uuid, uuid, text)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
revoke all on function private.checkout_station_cash_v1(
  uuid, uuid, uuid, uuid, uuid, jsonb, jsonb)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
revoke all on function public.checkout_pos_station_cash_v1(
  uuid, uuid, uuid, uuid, text, text, uuid, uuid, jsonb, uuid, bigint)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
grant execute on function public.checkout_pos_station_cash_v1(
  uuid, uuid, uuid, uuid, text, text, uuid, uuid, jsonb, uuid, bigint)
  to tindio_station_api;

notify pgrst, 'reload schema';
commit;
