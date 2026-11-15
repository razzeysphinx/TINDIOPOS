-- TSO-5: bounded station-only catalog for the existing cash checkout path.
-- The station role receives no direct catalog or payment table grants.
begin;

create or replace function public.get_pos_station_cash_catalog_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid,
  target_search text default '', target_limit integer default 50
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  state jsonb;
  target_store_id uuid;
  catalog_items jsonb;
  cash_methods jsonb;
begin
  if target_organization_id is null or target_device_id is null
    or target_session_id is null or target_limit is null
    or target_limit not between 1 and 100
    or char_length(coalesce(target_search, '')) > 80 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  state := public.validate_pos_operator_session_v1(
    target_organization_id, target_device_id, target_secret,
    target_app_version, target_session_id);
  if state is null then
    return jsonb_build_object('ok', false, 'reason', 'SERVICE_UNAVAILABLE');
  end if;
  if state ->> 'ok' is distinct from 'true' then return state; end if;
  if not coalesce(state #> '{session,permissions}', '[]'::jsonb)
    @> '["pos.access","sales.create","payments.accept"]'::jsonb then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  target_store_id := (state #>> '{station,storeId}')::uuid;

  select coalesce(jsonb_agg(to_jsonb(item_row)), '[]'::jsonb)
    into catalog_items from (
      select product_id as "productId", variant_id as "variantId",
        display_name as "name", sku, unit,
        price_minor as "priceMinor"
      from (
        select product.id as product_id, null::uuid as variant_id,
          product.name as display_name, product.sku, product.unit,
          product.price_minor
        from public.products product
        join public.product_store_settings setting
          on setting.organization_id = product.organization_id
          and setting.product_id = product.id
          and setting.store_id = target_store_id and setting.is_available
        where product.organization_id = target_organization_id
          and product.status = 'active' and product.product_type = 'simple'
          and product.price_minor > 0
        union all
        select product.id, variant.id,
          product.name || ' · ' || variant.name,
          variant.sku, product.unit, variant.price_minor
        from public.products product
        join public.product_store_settings setting
          on setting.organization_id = product.organization_id
          and setting.product_id = product.id
          and setting.store_id = target_store_id and setting.is_available
        join public.product_variants variant
          on variant.organization_id = product.organization_id
          and variant.product_id = product.id and variant.is_active
        where product.organization_id = target_organization_id
          and product.status = 'active' and product.product_type = 'variable'
          and variant.price_minor > 0
      ) available
      where nullif(btrim(coalesce(target_search, '')), '') is null
        or position(lower(btrim(target_search)) in lower(available.display_name)) > 0
        or position(lower(btrim(target_search)) in lower(coalesce(available.sku, ''))) > 0
      order by display_name, product_id, variant_id
      limit target_limit
    ) item_row;

  select coalesce(jsonb_agg(to_jsonb(method_row)), '[]'::jsonb)
    into cash_methods from (
      select method.id, method.name
      from public.payment_methods method
      join public.store_payment_methods store_method
        on store_method.organization_id = method.organization_id
        and store_method.payment_method_id = method.id
        and store_method.store_id = target_store_id
        and store_method.is_enabled
      where method.organization_id = target_organization_id
        and method.is_enabled and method.payment_type = 'CASH'
        and not method.requires_reference
      order by method.sort_order, method.created_at, method.id
      limit 20
    ) method_row;

  return jsonb_build_object('ok', true,
    'organizationId', target_organization_id,
    'currencyCode', (select organization.currency_code from public.organizations organization
      where organization.id = target_organization_id),
    'storeId', target_store_id,
    'registerId', state #>> '{station,registerId}',
    'operatorSessionId', target_session_id,
    'items', catalog_items,
    'cashPaymentMethods', cash_methods);
end;
$$;

revoke all on function public.get_pos_station_cash_catalog_v1(
  uuid, uuid, text, text, uuid, text, integer)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.get_pos_station_cash_catalog_v1(
  uuid, uuid, text, text, uuid, text, integer) to tindio_station_api;

commit;
