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
  sale_result record; refund_result record; replay_result record; approval_context record; ui_quote jsonb; station_review jsonb; station_candidate jsonb;
  selected_item uuid; operation_key uuid; request_items jsonb; expected bigint; loyalty_customer uuid:=customer_id;zero_discount uuid:=gen_random_uuid();payout uuid;
  scenario text; discount_id uuid; tax_id uuid; paid bigint; refunded bigint;
 begin
  execute $identity$create or replace function private.current_identity_subject() returns text language sql stable security definer set search_path='' as 'select current_setting(''upx.approval.fixture_subject'',true)'$identity$;
  perform set_config('upx.approval.fixture_subject','ef006000-2026-4000-8000-000000000001',true);
  update public.tax_rates set is_default=false where organization_id=org;
  insert into public.discounts(id,organization_id,name,discount_type,percentage_bps,amount_minor)
   values(disc,org,'Refund proof 10%','percentage',1000,null);
  insert into public.discounts(id,organization_id,name,discount_type,percentage_bps,amount_minor)
   values(zero_discount,org,'Refund proof rounding remainder','percentage',9960,null);
  insert into public.tax_rates(id,organization_id,name,rate_bps,is_inclusive,is_default)
   values(vat,org,'Refund proof exclusive',1200,false,false),(inclusive_vat,org,'Refund proof inclusive',1200,true,false);
  update public.approval_rules set decision='ALLOWED',amount_threshold_minor=null
   where organization_id=org and operation_code in('sales.refund','discounts.apply');
  foreach scenario in array array['discount','modifier','exclusive_tax','inclusive_tax','partial_rounding','legacy_partial','station_allocated','zero_value','multiple_lines'] loop
   discount_id:=case when scenario in('discount','inclusive_tax','partial_rounding','legacy_partial','multiple_lines') then disc else null end;
   tax_id:=case when scenario='exclusive_tax' then vat when scenario='inclusive_tax' then inclusive_vat else null end;
   if scenario='zero_value' then discount_id:=zero_discount;end if;
   items:=case when scenario='modifier' then jsonb_build_array(jsonb_build_object('product_id',configured,'variant_id',null,'quantity',1,'unit_price_minor',250,'modifier_option_ids',jsonb_build_array(opt)))
    else jsonb_build_array(jsonb_build_object('product_id',fixed,'variant_id',null,'quantity',case when scenario in('partial_rounding','legacy_partial') then 3 when scenario='zero_value' then 2 else 1 end)) end;
   if scenario='multiple_lines' then
    items:=items||jsonb_build_array(jsonb_build_object('product_id',configured,'variant_id',null,'quantity',1,'unit_price_minor',250,'modifier_option_ids',jsonb_build_array(opt)));
   end if;
   expected:=case scenario when 'modifier' then 275 when 'discount' then 112 when 'exclusive_tax' then 140 when 'inclusive_tax' then 112 when 'partial_rounding' then 337 when 'legacy_partial' then 337 when 'multiple_lines' then 360 when 'zero_value' then 1 else 112 end;
   if scenario='station_allocated' then
    r:=public.checkout_pos_station_cash_v3(org,st,reg,dev,'fixture','fixture',sess,gen_random_uuid(),items,cash,1000,112,jsonb_build_object('discountId',disc,'taxRateId',inclusive_vat));
    if r->>'ok' is distinct from 'true' then raise exception 'Refund proof station checkout failed';end if;
    first_sale:=(r->>'saleId')::uuid;
   else
    select * into sale_result from private.checkout_advanced_sale_v2_for_actor_v1(actor,org,st,reg,gen_random_uuid(),items,jsonb_build_array(jsonb_build_object('payment_method_id',cash,'amount_tendered_minor',1000)),null,0,discount_id,tax_id,null,null,null,expected);
    first_sale:=sale_result.sale_id;
   end if;
   select i.id into selected_item from public.sale_items i where i.sale_id=first_sale limit 1;
   refunded:=0;
   for row_count in 1..case when scenario in('partial_rounding','legacy_partial') then 3 when scenario in('multiple_lines','zero_value') then 2 else 1 end loop
    if scenario='multiple_lines' then
     select i.id into selected_item from public.sale_items i where i.sale_id=first_sale order by i.id desc offset row_count-1 limit 1;
    end if;
    operation_key:=gen_random_uuid();request_items:=jsonb_build_array(jsonb_build_object('sale_item_id',selected_item,'quantity',1,'return_to_stock',scenario in('modifier','multiple_lines')));
    select * into approval_context from private.resolve_approval_context(org,'sales.refund',jsonb_build_object('sale_id',first_sale,'items',request_items));
    ui_quote:=public.quote_refund_sale_v1(org,first_sale,request_items);
    payout:=case when (ui_quote->>'cashTotalMinor')::bigint=0 then null else cash end;
    if scenario='zero_value' and row_count=2 then
     perform private.validate_refund_approval_payload(org,jsonb_build_object('sale_id',first_sale,
      'receipt_id',(select id from public.receipts where sale_id=first_sale limit 1),'receipt_number',(select receipt_number from public.receipts where sale_id=first_sale limit 1),
      'payment_method_id',null,'reason','Valuation proof','items',request_items));
    end if;
    if (ui_quote->>'totalMinor')::bigint<>approval_context.amount_minor then raise exception 'Refund proof UI quote differs from approval';end if;
    if scenario='exclusive_tax' then
     update public.approval_rules set decision='APPROVAL_REQUIRED',amount_threshold_minor=130 where organization_id=org and operation_code='sales.refund';
     if private.approval_decision(org,'sales.refund',approval_context.amount_minor)<>'APPROVAL_REQUIRED' then raise exception 'Refund proof tax bypassed approval threshold';end if;
     station_candidate:=jsonb_build_object('kind','refund','receiptId',(select id from public.receipts where sale_id=first_sale limit 1),
      '_values',jsonb_build_object('target_sale_id',first_sale,'target_items',request_items,'target_payment_method_id',cash,'target_idempotency_key',operation_key,'target_reason','Tax threshold proof'));
     station_review:=private.station_support_approval_v1(actor||jsonb_build_object('deviceId',dev,'sessionId',sess),jsonb_build_object('action','support-approval-prepare','_candidate',station_candidate));
     if station_review->>'decision'<>'APPROVAL_REQUIRED' or (station_review->>'amountMinor')::bigint<>140 then raise exception 'Refund proof station approval threshold bypassed';end if;
     update public.approval_rules set decision='ALLOWED',amount_threshold_minor=null where organization_id=org and operation_code='sales.refund';
    end if;
    select * into refund_result from public.refund_sale(org,first_sale,payout,operation_key,'Valuation proof',null,request_items,null);
    if approval_context.amount_minor<>refund_result.total_minor then raise exception 'Refund proof approval valuation differs from payout';end if;
    select * into replay_result from private.refund_sale_for_actor_v1(actor,org,first_sale,payout,operation_key,'Valuation proof',null,request_items);
    if replay_result.refund_id<>refund_result.refund_id or not replay_result.was_replayed then raise exception 'Refund proof replay duplicated';end if;
    select * into replay_result from public.refund_sale(org,first_sale,payout,operation_key,'Valuation proof',null,request_items,null);
    if replay_result.refund_id<>refund_result.refund_id or not replay_result.was_replayed then raise exception 'Refund proof public replay duplicated';end if;
    blocked:=false;
    begin perform * from private.refund_sale_for_actor_v1(actor,org,first_sale,cash,operation_key,'Changed refund reason',null,request_items);
    exception when unique_violation then blocked:=true;end;
    if not blocked then raise exception 'Refund proof changed payload adopted an existing key';end if;
    blocked:=false;
    begin perform * from public.refund_sale(org,first_sale,cash,operation_key,'Changed refund reason',null,request_items,null);
    exception when unique_violation then blocked:=true;end;
    if not blocked then raise exception 'Refund proof public changed payload adopted an existing key';end if;
    refunded:=refunded+refund_result.total_minor;
    select coalesce(sum(p.amount_minor),0) into paid from public.refund_payments p where p.refund_id=refund_result.refund_id;
    if paid<>refund_result.total_minor then raise exception 'Refund proof payment mismatch';end if;
    if scenario='legacy_partial' and row_count=1 then
     -- Simulate the prior writer's recorded 125 refund; do not rewrite it in the correction.
     update public.refund_items set valuation_basis_minor=null,line_total_minor=125 where refund_id=refund_result.refund_id;
     update public.refund_payments set amount_minor=125 where refund_id=refund_result.refund_id;
     update public.refunds set total_minor=125 where id=refund_result.refund_id;
     refunded:=125;
    end if;
   end loop;
   if refunded<>expected then raise exception 'Refund valuation mismatch for %: expected %, actual %',scenario,expected,refunded;end if;
   blocked:=false;
   begin perform * from private.refund_sale_for_actor_v1(actor,org,first_sale,cash,gen_random_uuid(),'Excess proof',null,request_items);
   exception when check_violation then blocked:=true;end;
   if not blocked then raise exception 'Refund proof quantity cap bypassed';end if;
   if scenario in('modifier','multiple_lines') and
    (select quantity from public.inventory_levels where organization_id=org and store_id=st and product_id=configured)<>10 then
    raise exception 'Refund proof stock restoration or replay duplicated';end if;
  end loop;

  insert into public.customers(id,organization_id,full_name) values(customer_id,org,'Refund loyalty proof');
  insert into public.loyalty_programs(organization_id,is_enabled,redemption_value_minor,minimum_redemption_points)
   values(org,true,1,1) on conflict(organization_id) do update set is_enabled=true,redemption_value_minor=1,minimum_redemption_points=1;
  insert into public.loyalty_transactions(organization_id,customer_id,entry_type,points_delta,note)
   values(org,customer_id,'MANUAL_ADJUSTMENT',1000,'Rollback refund proof');
  insert into public.payment_methods(id,organization_id,name,code,payment_type,is_enabled,is_loyalty_redemption)
   values(loyalty_method,org,'Refund loyalty proof','LOYALTY','VOUCHER',true,true)
   on conflict(organization_id,code) do update set is_enabled=true,is_loyalty_redemption=true;
  select id into loyalty_method from public.payment_methods where organization_id=org and code='LOYALTY';
  insert into public.store_payment_methods(organization_id,store_id,payment_method_id,is_enabled)
   values(org,st,loyalty_method,true) on conflict do nothing;
  update public.store_payment_methods set is_enabled=true where organization_id=org and store_id=st and payment_method_id=loyalty_method;
  -- Model an already-recorded legacy loyalty-funded refund, then replay it.
  -- Fresh eligibility must not invalidate its original actor-bound receipt.
  update public.sales set customer_id=loyalty_customer,loyalty_redemption_minor=total_minor,loyalty_points_redeemed=total_minor where id=first_sale;
  update public.payments set payment_method_id=loyalty_method where sale_id=first_sale;
  select * into replay_result from public.refund_sale(org,first_sale,cash,operation_key,'Valuation proof',null,request_items,null);
  if replay_result.refund_id<>refund_result.refund_id or not replay_result.was_replayed then raise exception 'Refund proof historical loyalty replay changed';end if;
  items:=jsonb_build_array(jsonb_build_object('product_id',fixed,'variant_id',null,'quantity',1));
  select * into sale_result from private.checkout_advanced_sale_v2_for_actor_v1(actor,org,st,reg,gen_random_uuid(),items,'[]'::jsonb,customer_id,125,null,null,null,null,null,125);
  select id into selected_item from public.sale_items where sale_id=sale_result.sale_id limit 1;
  request_items:=jsonb_build_array(jsonb_build_object('sale_item_id',selected_item,'quantity',1,'return_to_stock',false));
  operation_key:=gen_random_uuid();
  select * into refund_result from public.refund_sale(org,sale_result.sale_id,cash,operation_key,'Loyalty cash proof',null,request_items,null);
  if exists(select 1 from public.refund_payments where refund_id=refund_result.refund_id)
    or (select loyalty_points_restored from public.refunds where id=refund_result.refund_id)<>125 then raise exception 'Refund proof converted loyalty into cash';end if;
  select * into sale_result from private.checkout_advanced_sale_v2_for_actor_v1(actor,org,st,reg,gen_random_uuid(),items,jsonb_build_array(jsonb_build_object('payment_method_id',cash,'amount_tendered_minor',125)),null,0,null,null,null,null,null,125);
  select id into selected_item from public.sale_items where sale_id=sale_result.sale_id limit 1;
  request_items:=jsonb_build_array(jsonb_build_object('sale_item_id',selected_item,'quantity',1,'return_to_stock',false));
  blocked:=false;operation_key:=gen_random_uuid();
  begin perform * from private.refund_sale_for_actor_v1(actor,org,sale_result.sale_id,loyalty_method,operation_key,'Loyalty method proof',null,request_items);
  exception when check_violation then blocked:=true;end;
  if not blocked or exists(select 1 from public.refund_requests where idempotency_key=operation_key) then raise exception 'Refund proof used a loyalty payment method';end if;
 end;
end;$proof$;

