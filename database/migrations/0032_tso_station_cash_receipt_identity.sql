-- TSO-3: expose the receipt identity issued by the atomic cash checkout.
-- The station receipt route uses this ID without a separate lookup.
begin;

create or replace function public.checkout_pos_station_cash_v1(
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
  recorded_receipt_id uuid;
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
end;
$$;

notify pgrst, 'reload schema';
commit;
