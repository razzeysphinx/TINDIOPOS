-- Read-only, complete prepared cash workspace using canonical station readers.
-- Initial offline scope excludes tracked inventory; it does not invent a stock allowance.
begin;
create function public.get_pos_station_offline_workspace_v1(
 target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $workspace$
#variable_conflict use_variable
declare state jsonb; boot jsonb; page jsonb; item jsonb; selected_items jsonb:='[]';all_count integer;page_offset integer:=0;
 store_id uuid;register_id uuid;employee_id uuid;shift_id uuid;unsupported integer:=0;cash_methods jsonb;categories jsonb;currency_code text;
begin
 state:=public.validate_pos_operator_session_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
 if state->>'ok' is distinct from 'true' then return state;end if;
 if state#>>'{session,kind}'<>'INDIVIDUAL_OPERATOR' or not coalesce(state#>'{session,permissions}','[]')@>'["pos.access","sales.create","payments.accept"]'::jsonb then return jsonb_build_object('ok',false,'reason','OFFLINE_UNLOCK_UNAVAILABLE');end if;
 boot:=public.get_pos_station_bootstrap_v1(target_organization_id,target_device_id,target_secret,target_app_version);
 if boot->>'ok' is distinct from 'true' then return boot;end if;
 if boot#>>'{policy,mode}'<>'INDIVIDUAL_OPERATOR_PIN' or (boot#>>'{policy,pinMinLength}')::integer<6 or boot#>>'{policy,offlineUnlockEnabled}' is distinct from 'true' then return jsonb_build_object('ok',false,'reason','OFFLINE_UNLOCK_UNAVAILABLE');end if;
 store_id:=(boot->>'storeId')::uuid;register_id:=(boot->>'registerId')::uuid;employee_id:=(state#>>'{session,employeeId}')::uuid;
 select s.id into shift_id from public.shifts s where s.organization_id=target_organization_id and s.store_id=store_id and s.register_id=register_id and s.opened_by_employee_id=employee_id and s.closed_at is null order by s.opened_at desc limit 1;
 if shift_id is null then return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');end if;
 loop
  page:=public.get_pos_station_cash_catalog_v2(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id,'',jsonb_build_object('categoryId',null,'favoritesOnly',false,'barcode',null,'offset',page_offset,'pageSize',12));
  if page->>'ok' is distinct from 'true' then return page;end if;
  if all_count is null then all_count:=(page#>>'{browse,total}')::integer;currency_code:=page->>'currencyCode';cash_methods:=page->'cashPaymentMethods';categories:=page#>'{browse,categories}';unsupported:=(page#>>'{browse,unsupportedCount}')::integer;end if;
  if all_count>10000 or all_count<>(page#>>'{browse,total}')::integer or currency_code is distinct from page->>'currencyCode' then return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');end if;
  for item in select value from jsonb_array_elements(page->'items') loop
   if exists(select 1 from public.products p where p.id=(item->>'productId')::uuid and p.organization_id=target_organization_id and not p.track_inventory) then
    item:=item||jsonb_build_object('categoryId',(select p.category_id from public.products p where p.id=(item->>'productId')::uuid and p.organization_id=target_organization_id),
      'barcode',coalesce((select v.barcode from public.product_variants v where v.id=(item->>'variantId')::uuid and v.organization_id=target_organization_id),(select p.barcode from public.products p where p.id=(item->>'productId')::uuid and p.organization_id=target_organization_id)),
      'favoritePosition',(select t.position from public.pos_favorite_tiles t where t.organization_id=target_organization_id and t.store_id=store_id and t.product_id=(item->>'productId')::uuid and t.variant_id is not distinct from (item->>'variantId')::uuid));
    selected_items:=selected_items||jsonb_build_array(item);
   else unsupported:=unsupported+1;end if;
  end loop;
  exit when page#>>'{browse,nextOffset}' is null;
  if (page#>>'{browse,nextOffset}')::integer<=page_offset then return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');end if;
  page_offset:=(page#>>'{browse,nextOffset}')::integer;
 end loop;
 select coalesce(jsonb_agg(value),'[]'::jsonb) into cash_methods from jsonb_array_elements(cash_methods) a(value) join public.payment_methods m on m.id=(value->>'id')::uuid and m.organization_id=target_organization_id where m.offline_policy='cash' and not m.requires_reference;
 if jsonb_array_length(selected_items)=0 or jsonb_array_length(cash_methods)=0 then return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');end if;
 return jsonb_build_object('ok',true,'workspace',jsonb_build_object(
  'version',1,'organizationId',target_organization_id,'deviceId',target_device_id,'storeId',store_id,'registerId',register_id,
  'employeeId',employee_id,'operatorSessionId',target_session_id,'policyId',boot#>>'{policy,id}','policyVersion',boot#>'{policy,version}',
  'permissionVersion',state#>'{session,permissionVersion}',
  'organizationName',(select o.name from public.organizations o where o.id=target_organization_id),
  'storeName',(select s.name from public.stores s where s.id=store_id and s.organization_id=target_organization_id),
  'registerName',(select r.name from public.registers r where r.id=register_id and r.organization_id=target_organization_id),
  'currencyCode',currency_code,'shiftId',shift_id,'preparedAt',date_trunc('second',clock_timestamp()),
  'inventoryPolicy','UNTRACKED_ITEMS_ONLY','items',selected_items,'cashPaymentMethods',cash_methods,'categories',categories,'unsupportedCount',unsupported));
end;
$workspace$;
revoke all on function public.get_pos_station_offline_workspace_v1(uuid,uuid,text,text,uuid) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.get_pos_station_offline_workspace_v1(uuid,uuid,text,text,uuid) to tindio_station_api;
notify pgrst,'reload schema';
commit;
