-- Isolated fixture proof; execute ONLY inside a transaction ending in ROLLBACK.
-- Uses the same isolated organization/session setup as upx_station_support_probe.sql.
do $proof$
declare
 org uuid:='90b96f77-11c4-40b7-9c6a-0ca8a208ef17';st uuid:='fe7b2c3e-473b-434a-b7ac-b9a6058b2a30';employee uuid:='d284078b-dec6-4e90-8949-3b7d045012d5';
 dev uuid:=gen_random_uuid();reg uuid:=gen_random_uuid();sess uuid:=gen_random_uuid();policy uuid;policy_version bigint;shift_id uuid:=gen_random_uuid();
 fixed uuid:=gen_random_uuid();configured uuid:=gen_random_uuid();category uuid:=gen_random_uuid();grp uuid:=gen_random_uuid();opt uuid:=gen_random_uuid();cash uuid;
 disc uuid:=gen_random_uuid();vat uuid:=gen_random_uuid();inclusive_vat uuid:=gen_random_uuid();
 customer_id uuid:=gen_random_uuid();loyalty_method uuid:=gen_random_uuid();
 blocked boolean;first_sale uuid;items jsonb;state jsonb;r jsonb;row_count integer;
begin
 -- Only session/device discovery is adapted; checkout, price rules, stock,
 -- idempotency, receipt and financial writes below are the real functions.
 execute $adapter$create or replace function public.validate_pos_operator_session_v1(target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid) returns jsonb language sql security definer set search_path='' as 'select current_setting(''upx.product.fixture_state'')::jsonb'$adapter$;
 select id,p.policy_version into policy,policy_version from public.pos_access_policies p where organization_id=org order by store_id nulls first limit 1;
 select m.id into cash from public.payment_methods m join public.store_payment_methods s on s.payment_method_id=m.id and s.organization_id=m.organization_id where m.organization_id=org and s.store_id=st and s.is_enabled and m.is_enabled and m.payment_type='CASH' and not m.requires_reference limit 1;
 if cash is null then raise exception 'Missing isolated cash method';end if;
  insert into public.registers(id,organization_id,store_id,name,code) values(reg,org,st,'UPX configured proof','CFG_'||upper(substr(reg::text,1,8)));
 insert into public.pos_devices(id,organization_id,store_id,register_id,name,app_version,registered_by_employee_id) values(dev,org,st,reg,'UPX configured proof','fixture',employee);
 insert into public.pos_operator_sessions(id,organization_id,device_id,store_id,register_id,operator_kind,employee_id,access_policy_id,access_policy_version,permission_version,verification_method,expires_at) values(sess,org,dev,st,reg,'INDIVIDUAL_OPERATOR',employee,policy,policy_version,1,'ONLINE_PIN',now()+interval '1 hour');
 insert into public.shifts(id,organization_id,store_id,register_id,opened_by_employee_id,opening_operator_session_id) values(shift_id,org,st,reg,employee,sess);
 insert into public.categories(id,organization_id,name) values(category,org,'UPX configured proof');
 insert into public.products(id,organization_id,category_id,name,price_minor,is_variable_price,allow_fractional_quantity,track_inventory) values
 (fixed,org,category,'UPX configured fixed',100,false,false,false),
 (configured,org,category,'UPX configured variable',0,true,true,true);
 insert into public.product_store_settings(organization_id,store_id,product_id,is_available,price_override_minor) values(org,st,fixed,true,125),(org,st,configured,true,null);
 update public.inventory_levels set quantity=10 where organization_id=org and store_id=st and product_id=configured;
 insert into public.modifier_groups(id,organization_id,name,min_selections,max_selections) values(grp,org,'UPX required option',1,1);
 insert into public.modifier_options(id,organization_id,modifier_group_id,name,price_adjustment_minor) values(opt,org,grp,'UPX extra',25);
 insert into public.product_modifier_groups(organization_id,product_id,modifier_group_id) values(org,configured,grp);
 insert into public.organization_features(organization_id,feature_key,is_enabled) values(org,'modifiers',true) on conflict(organization_id,feature_key) do update set is_enabled=true;
 state:=jsonb_build_object('ok',true,'station',jsonb_build_object('organizationId',org,'storeId',st,'registerId',reg,'deviceId',dev),
 'session',jsonb_build_object('sessionId',sess,'deviceId',dev,'kind','INDIVIDUAL_OPERATOR','employeeId',employee,'permissions',jsonb_build_array('pos.access','sales.create','payments.accept','receipts.view','discounts.apply','approvals.request')));
 perform set_config('upx.product.fixture_state',state::text,true);

 declare
 actor jsonb:=jsonb_build_object('kind','INDIVIDUAL_OPERATOR','organizationId',org,'employeeId',employee,'storeId',st,'registerId',reg);
 sold record;returned record;replayed record;item_id uuid;key_id uuid;payload jsonb;receipt_id uuid;receipt_number bigint;
 sold_quantity numeric;expected bigint;history record;rejected boolean;
 begin
 execute $identity$create or replace function private.current_identity_subject() returns text language sql stable security definer set search_path='' as 'select current_setting(''upx.approval.fixture_subject'',true)'$identity$;
 perform set_config('upx.approval.fixture_subject','ef006000-2026-4000-8000-000000000001',true);
 update public.tax_rates set is_default=false where organization_id=org;
 update public.approval_rules set decision='ALLOWED',amount_threshold_minor=null where organization_id=org and operation_code='sales.refund';
 foreach sold_quantity in array array[0.001,0.5,1.001,1.5]::numeric[] loop
  expected:=round(275*sold_quantity)::bigint;
  if expected=0 then expected:=1;end if;
  select * into sold from private.checkout_advanced_sale_v2_for_actor_v1(actor,org,st,reg,gen_random_uuid(),
   jsonb_build_array(jsonb_build_object('product_id',configured,'variant_id',null,'quantity',sold_quantity,'unit_price_minor',case when sold_quantity=0.001 then 975 else 250 end,'modifier_option_ids',jsonb_build_array(opt))),
   jsonb_build_array(jsonb_build_object('payment_method_id',cash,'amount_tendered_minor',1000)),null,0,null,null,null,null,null,expected);
  select id into item_id from public.sale_items where sale_id=sold.sale_id limit 1;
  select id, r.receipt_number into receipt_id,receipt_number from public.receipts r where sale_id=sold.sale_id limit 1;
  payload:=jsonb_build_object('sale_id',sold.sale_id,'receipt_id',receipt_id,'receipt_number',receipt_number,'payment_method_id',cash,'reason','Weighted return proof','items',jsonb_build_array(jsonb_build_object('sale_item_id',item_id,'quantity',sold_quantity,'return_to_stock',true)));
  perform private.validate_refund_approval_payload(org,payload);
  if (public.quote_refund_sale_v1(org,sold.sale_id,payload->'items')->>'totalMinor')::bigint<>expected then raise exception 'Weighted quote lost quantity precision';end if;
  rejected:=false;
  begin perform * from public.refund_sale(org,sold.sale_id,cash,gen_random_uuid(),'Partial weight proof',null,jsonb_build_array(jsonb_build_object('sale_item_id',item_id,'quantity',case when sold_quantity=0.001 then 0.0001 else 0.001 end)),null);
  exception when check_violation then rejected:=true;end;
  if not rejected then raise exception 'Partial weighted return was accepted';end if;
  key_id:=gen_random_uuid();
  select * into returned from public.refund_sale(org,sold.sale_id,cash,key_id,'Weighted return proof',null,payload->'items',null);
  select * into replayed from public.refund_sale(org,sold.sale_id,cash,key_id,'Weighted return proof',null,payload->'items',null);
  if returned.total_minor<>expected or replayed.refund_id<>returned.refund_id or not replayed.was_replayed then raise exception 'Weighted refund value or replay failed';end if;
  if (select quantity from public.refund_items where refund_id=returned.refund_id)<>sold_quantity then raise exception 'Weighted refund stored a rounded quantity';end if;
  if (select quantity from public.inventory_levels where organization_id=org and store_id=st and product_id=configured)<>10 then raise exception 'Weighted return stock did not reconcile';end if;
  select * into history from private.get_pos_receipt_history_for_actor_v1(actor,org,'',null,50) h where h.sale_id=sold.sale_id;
  if history.sale_id is null or history.has_refundable_quantity then raise exception 'Weighted history still reports a refundable balance';end if;
 end loop;
 end;
end;$proof$;
