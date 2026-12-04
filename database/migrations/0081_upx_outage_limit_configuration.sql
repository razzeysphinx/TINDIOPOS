-- Owner-selected allowances only. Issued permit claims/consumption are immutable here.
begin;
alter table private.pos_outage_limits add column config_version bigint not null default 1
 check(config_version between 1 and 9007199254740991);

create function public.get_pos_outage_settings_v1(target_organization_id uuid,target_store_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.current_employee_id(target_organization_id);
 policy public.pos_access_policies%rowtype; limits private.pos_outage_limits%rowtype; currency text;
begin
 if actor is null or not coalesce(private.pos_employee_is_owner(target_organization_id,actor),false)
  or not coalesce(private.has_permission(target_organization_id,'settings.manage'),false)
  or (target_store_id is null and not coalesce(private.has_permission(target_organization_id,'stores.manage'),false)) then
  return jsonb_build_object('ok',false,'reason','ACCESS_FORBIDDEN');end if;
 if target_store_id is not null and not exists(select 1 from public.stores s where s.id=target_store_id
  and s.organization_id=target_organization_id and s.is_active and private.has_store_read_scope(target_organization_id,s.id)) then
  return jsonb_build_object('ok',false,'reason','STORE_SCOPE_INVALID');end if;
 select p.* into policy from public.pos_access_policies p where p.organization_id=target_organization_id
  and p.store_id is not distinct from target_store_id;
 select l.* into limits from private.pos_outage_limits l where l.policy_id=policy.id and l.organization_id=target_organization_id;
 select o.currency_code into currency from public.organizations o where o.id=target_organization_id;
 return jsonb_build_object('ok',true,'organizationId',target_organization_id,'storeId',target_store_id,'currencyCode',currency,
  'policy',case when policy.id is null then null else jsonb_build_object('id',policy.id,'version',policy.policy_version,
   'eligible',policy.access_mode='INDIVIDUAL_OPERATOR_PIN' and not policy.owner_quick_access_enabled) end,
  'configuration',case when limits.policy_id is null then null else jsonb_build_object(
   'policyId',limits.policy_id,'policyVersion',limits.policy_version,'configVersion',limits.config_version,'enabled',limits.enabled,
   'currencyCode',limits.currency_code,'ttlSeconds',limits.ttl_seconds,'maxSales',limits.max_sales,
   'maxSaleMinor',limits.max_sale_minor,'maxTotalMinor',limits.max_total_minor) end);
end;
$$;

create function public.save_pos_outage_settings_v1(target_organization_id uuid,target_store_id uuid,
 target_policy_id uuid,target_policy_version bigint,target_expected_config_version bigint,target_change jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.current_employee_id(target_organization_id);
 policy public.pos_access_policies%rowtype; limits private.pos_outage_limits%rowtype;
 currency text; next_version bigint; disable_only boolean;
begin
 if actor is null or not coalesce(private.pos_employee_is_owner(target_organization_id,actor),false)
  or not coalesce(private.has_permission(target_organization_id,'settings.manage'),false)
  or (target_store_id is null and not coalesce(private.has_permission(target_organization_id,'stores.manage'),false)) then
  return jsonb_build_object('ok',false,'reason','ACCESS_FORBIDDEN');end if;
 if target_store_id is not null and not exists(select 1 from public.stores s where s.id=target_store_id
  and s.organization_id=target_organization_id and s.is_active and private.has_store_read_scope(target_organization_id,s.id)
  for share of s) then return jsonb_build_object('ok',false,'reason','STORE_SCOPE_INVALID');end if;
 if target_policy_id is null or target_policy_version is null or target_policy_version not between 1 and 9007199254740991
  or (target_expected_config_version is not null and target_expected_config_version not between 1 and 9007199254740990)
  or target_change is null or jsonb_typeof(target_change)<>'object' then
  return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 -- Exact policy row serializes first creation and policy updates as well as edits.
 select p.* into policy from public.pos_access_policies p where p.organization_id=target_organization_id
  and p.id=target_policy_id and p.store_id is not distinct from target_store_id for update;
 if policy.id is null or policy.policy_version is distinct from target_policy_version then
  return jsonb_build_object('ok',false,'reason','POLICY_VERSION_CONFLICT');end if;
 select l.* into limits from private.pos_outage_limits l where l.policy_id=policy.id for update;
 if limits.config_version is distinct from target_expected_config_version then
  return jsonb_build_object('ok',false,'reason','CONFIG_VERSION_CONFLICT');end if;
 disable_only:=target_change->>'operation'='disable';
 if disable_only then
  if limits.policy_id is null or target_change<>'{"operation":"disable"}'::jsonb then
   return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
  update private.pos_outage_limits set enabled=false,config_version=config_version+1 where policy_id=policy.id;
 else
  if target_change->>'operation' is distinct from 'configure'
   or (target_change-array['operation','enabled','currencyCode','ttlSeconds','maxSales','maxSaleMinor','maxTotalMinor'])<>'{}'::jsonb
   or not target_change ?& array['operation','enabled','currencyCode','ttlSeconds','maxSales','maxSaleMinor','maxTotalMinor']
   or jsonb_typeof(target_change->'enabled')<>'boolean' or jsonb_typeof(target_change->'currencyCode')<>'string'
   or jsonb_typeof(target_change->'ttlSeconds')<>'number' or (target_change->>'ttlSeconds') !~ '^[0-9]+$'
   or jsonb_typeof(target_change->'maxSales')<>'number' or (target_change->>'maxSales') !~ '^[0-9]+$'
   or jsonb_typeof(target_change->'maxSaleMinor')<>'number' or (target_change->>'maxSaleMinor') !~ '^[0-9]+$'
   or jsonb_typeof(target_change->'maxTotalMinor')<>'number' or (target_change->>'maxTotalMinor') !~ '^[0-9]+$'
   or (target_change->>'ttlSeconds')::numeric not between 1 and 900
   or (target_change->>'maxSales')::numeric not between 1 and 10000
   or (target_change->>'maxSaleMinor')::numeric not between 1 and 9999999999999
   or (target_change->>'maxTotalMinor')::numeric not between 1 and 9999999999999
   or (target_change->>'maxSaleMinor')::numeric>(target_change->>'maxTotalMinor')::numeric then
   return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
  select o.currency_code into currency from public.organizations o where o.id=target_organization_id for share;
  if target_change->>'currencyCode' is distinct from currency then
   return jsonb_build_object('ok',false,'reason','CURRENCY_CHANGED');end if;
  if (target_change->>'enabled')::boolean and (policy.access_mode<>'INDIVIDUAL_OPERATOR_PIN' or policy.owner_quick_access_enabled) then
   return jsonb_build_object('ok',false,'reason','POLICY_UNSUPPORTED');end if;
  next_version:=coalesce(limits.config_version,0)+1;
  insert into private.pos_outage_limits(policy_id,organization_id,policy_version,config_version,enabled,currency_code,
   ttl_seconds,max_sales,max_sale_minor,max_total_minor)
  values(policy.id,target_organization_id,policy.policy_version,next_version,(target_change->>'enabled')::boolean,currency,
   (target_change->>'ttlSeconds')::integer,(target_change->>'maxSales')::integer,
   (target_change->>'maxSaleMinor')::bigint,(target_change->>'maxTotalMinor')::bigint)
  on conflict(policy_id) do update set policy_version=excluded.policy_version,config_version=excluded.config_version,
   enabled=excluded.enabled,currency_code=excluded.currency_code,ttl_seconds=excluded.ttl_seconds,
   max_sales=excluded.max_sales,max_sale_minor=excluded.max_sale_minor,max_total_minor=excluded.max_total_minor;
 end if;
 perform private.write_audit_log(target_organization_id,'STATION_OUTAGE_LIMITS_CHANGED','settings.manage',actor,actor,
  target_store_id,null,null,null,null,jsonb_build_object('policy_id',policy.id,'policy_version',policy.policy_version,
   'previous',case when limits.policy_id is null then null else to_jsonb(limits) end,
   'configuration',(public.get_pos_outage_settings_v1(target_organization_id,target_store_id))->'configuration'));
 return public.get_pos_outage_settings_v1(target_organization_id,target_store_id);
exception when invalid_text_representation or numeric_value_out_of_range or check_violation or not_null_violation then
 return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
end;
$$;
revoke all on function public.get_pos_outage_settings_v1(uuid,uuid),
 public.save_pos_outage_settings_v1(uuid,uuid,uuid,bigint,bigint,jsonb)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.get_pos_outage_settings_v1(uuid,uuid),
 public.save_pos_outage_settings_v1(uuid,uuid,uuid,bigint,bigint,jsonb) to tindio_authenticated;
notify pgrst,'reload schema';
commit;
