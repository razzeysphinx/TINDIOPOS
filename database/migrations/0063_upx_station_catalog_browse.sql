-- UPX-7/8: complete, bounded station browsing. No account token or direct table grants.
-- Price, availability, simple/explicit-variant selection mirror 0043 and the
-- existing station cash writer (0030). Store overrides/richer choices need a
-- coordinated checkout extension; this read path does not invent pricing.
begin;
create or replace function public.get_pos_station_cash_catalog_v2(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid, target_search text,
  target_browse jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $catalog$
declare
  state jsonb; base jsonb; target_store_id uuid;
  selected_category uuid; favorites_only boolean; exact_barcode text;
  page_offset integer; page_size integer; item_count bigint;
  items jsonb; categories jsonb; unsupported_count bigint;
begin
  if target_organization_id is null or target_device_id is null or target_session_id is null
    or target_search is null or char_length(target_search) > 80
    or target_browse is null or jsonb_typeof(target_browse) <> 'object' then
    return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
  end if;
  if (select count(*) from jsonb_object_keys(target_browse)) <> 5
    or not target_browse ?& array['categoryId','favoritesOnly','barcode','offset','pageSize']
    or jsonb_typeof(target_browse->'categoryId') not in ('string','null')
    or jsonb_typeof(target_browse->'favoritesOnly') <> 'boolean'
    or jsonb_typeof(target_browse->'barcode') not in ('string','null')
    or jsonb_typeof(target_browse->'offset') <> 'number'
    or jsonb_typeof(target_browse->'pageSize') <> 'number'
    or (target_browse->>'offset') !~ '^(0|[1-9][0-9]*)$'
    or (target_browse->>'pageSize') <> '12' then
    return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
  end if;
  selected_category := (target_browse->>'categoryId')::uuid;
  favorites_only := (target_browse->>'favoritesOnly')::boolean;
  exact_barcode := btrim(target_browse->>'barcode');
  page_offset := (target_browse->>'offset')::integer;
  page_size := 12;
  if page_offset > 2000000000 or (exact_barcode is not null
    and char_length(exact_barcode) not between 1 and 80) then
    return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
  end if;
  state := public.validate_pos_operator_session_v1(target_organization_id,
    target_device_id,target_secret,target_app_version,target_session_id);
  if state is null then return jsonb_build_object('ok',false,'reason','SERVICE_UNAVAILABLE'); end if;
  if state->>'ok' is distinct from 'true' then return state; end if;
  if not coalesce(state#>'{session,permissions}','[]'::jsonb)
    @> '["pos.access","sales.create","payments.accept"]'::jsonb then
    return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');
  end if;
  target_store_id := (state#>>'{station,storeId}')::uuid;
  -- Reuse the existing cash-method projection; it independently validates scope.
  base := public.get_pos_station_cash_catalog_v1(target_organization_id,
    target_device_id,target_secret,target_app_version,target_session_id,'',1);
  if base->>'ok' is distinct from 'true' then return base; end if;
  with available as (
        select product.id as product_id, null::uuid as variant_id,
          product.name as display_name, product.sku, product.unit,
          product.price_minor, product.category_id, product.barcode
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
          variant.sku, product.unit, variant.price_minor, product.category_id, coalesce(variant.barcode, product.barcode)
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

  ), scoped as (
    select available.*, coalesce(category.name,'Uncategorized') as category_name,
      favorite.position as favorite_position,
      -- The station request has no modifier/price/weighted quantity contract.
      (not product.is_variable_price and not product.allow_fractional_quantity
       and not exists(select 1 from public.product_modifier_groups assignment
         join public.modifier_groups modifier on modifier.id=assignment.modifier_group_id
           and modifier.organization_id=assignment.organization_id and modifier.is_active
         where assignment.organization_id=target_organization_id
           and assignment.product_id=available.product_id)) as supported
    from available
    join public.products product on product.id=available.product_id
      and product.organization_id=target_organization_id
    left join public.categories category on category.id=available.category_id
      and category.organization_id=target_organization_id
    left join public.pos_favorite_tiles favorite on favorite.organization_id=target_organization_id
      and favorite.store_id=target_store_id and favorite.product_id=available.product_id
      and favorite.variant_id is not distinct from available.variant_id
  ), matching as (
    select * from scoped where supported
      and (selected_category is null or category_id=selected_category)
      and (not favorites_only or favorite_position is not null)
      and (exact_barcode is null or barcode=exact_barcode)
      and (nullif(btrim(target_search),'') is null
        or position(lower(btrim(target_search)) in lower(display_name))>0
        or position(lower(btrim(target_search)) in lower(coalesce(sku,'')))>0
        or position(lower(btrim(target_search)) in lower(coalesce(barcode,'')))>0)
  ), page as (
    select product_id as "productId",variant_id as "variantId",display_name as name,
      sku,unit,price_minor as "priceMinor"
    from matching
    order by case when favorites_only then favorite_position end,
      lower(display_name),product_id,variant_id nulls first
    limit page_size offset page_offset
  ), category_page as (
    select distinct category_id as id,category_name as name from scoped
    where category_id is not null order by category_name,category_id limit 5001
  )
  select (select count(*) from matching),
    coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
    coalesce((select jsonb_agg(to_jsonb(category_page)) from category_page),'[]'::jsonb),
    (select count(*) from scoped where not supported)
  into item_count,items,categories,unsupported_count;
  -- Fail explicitly instead of quietly hiding overflowed categories.
  if jsonb_array_length(categories)>5000 then
    return jsonb_build_object('ok',false,'reason','SERVICE_UNAVAILABLE');
  end if;
  return (base-'items') || jsonb_build_object('items',items,'browse',
    jsonb_build_object('categoryId',selected_category,'favoritesOnly',favorites_only,
      'barcode',exact_barcode,'offset',page_offset,'pageSize',page_size,
      'search',btrim(target_search),'total',item_count,
      'nextOffset',case when page_offset::bigint+page_size<item_count then page_offset+page_size else null end,
      'categories',categories,'unsupportedCount',unsupported_count));
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
end;
$catalog$;
revoke all on function public.get_pos_station_cash_catalog_v2(uuid,uuid,text,text,uuid,text,jsonb)
  from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.get_pos_station_cash_catalog_v2(uuid,uuid,text,text,uuid,text,jsonb) to tindio_station_api;
commit;
