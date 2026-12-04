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
 sold record;returned record;replayed record;payload jsonb;quote jsonb;key_id uuid;customer uuid:=customer_id;receipt_detail jsonb;bundle jsonb;payout_method uuid;shift_report jsonb;
 scenario text;points integer;expected bigint;cash_expected bigint;rejected boolean;original_points integer;stock_before numeric;
 begin
 execute $identity$create or replace function private.current_identity_subject() returns text language sql stable security definer set search_path='' as 'select current_setting(''upx.approval.fixture_subject'',true)'$identity$;
 perform set_config('upx.approval.fixture_subject','ef006000-2026-4000-8000-000000000001',true);
 update public.tax_rates set is_default=false where organization_id=org;
 update public.approval_rules set decision='ALLOWED',amount_threshold_minor=null where organization_id=org and operation_code='sales.refund';
 insert into public.customers(id,organization_id,full_name) values(customer,org,'Loyalty refund proof');
 insert into public.loyalty_programs(organization_id,is_enabled,redemption_value_minor,minimum_redemption_points,earn_spend_minor,earn_points)
 values(org,true,10,1,100,1) on conflict(organization_id) do update set is_enabled=true,redemption_value_minor=10,minimum_redemption_points=1,earn_spend_minor=100,earn_points=1;
 insert into public.loyalty_transactions(organization_id,customer_id,entry_type,points_delta,note) values(org,customer,'MANUAL_ADJUSTMENT',1000,'Rollback loyalty refund proof');
 insert into public.payment_methods(id,organization_id,name,code,payment_type,is_enabled,is_loyalty_redemption)
 values(loyalty_method,org,'Loyalty refund proof','LOYALTY','VOUCHER',true,true)
 on conflict(organization_id,code) do update set is_enabled=true,is_loyalty_redemption=true;
 select id into loyalty_method from public.payment_methods where organization_id=org and code='LOYALTY';
 insert into public.store_payment_methods(organization_id,store_id,payment_method_id,is_enabled) values(org,st,loyalty_method,true) on conflict do nothing;
 update public.store_payment_methods set is_enabled=true where organization_id=org and store_id=st and payment_method_id=loyalty_method;
 foreach scenario in array array['mixed_weighted','points_only'] loop
  points:=case when scenario='mixed_weighted' then 30 else 125 end;
  expected:=case when scenario='mixed_weighted' then 538 else 125 end;
  cash_expected:=case when scenario='mixed_weighted' then 238 else 0 end;
  update public.loyalty_programs set is_enabled=true,redemption_value_minor=case when scenario='mixed_weighted' then 10 else 1 end where organization_id=org;
  update public.payment_methods set is_enabled=true where id=loyalty_method;
  select sum(t.points_delta) into original_points from public.loyalty_transactions t where t.customer_id=customer;
  items:=jsonb_build_array(jsonb_build_object('product_id',fixed,'variant_id',null,'quantity',1));
  if scenario='mixed_weighted' then items:=items||jsonb_build_array(jsonb_build_object('product_id',configured,'variant_id',null,'quantity',1.5,'unit_price_minor',250,'modifier_option_ids',jsonb_build_array(opt)));end if;
  select * into sold from private.checkout_advanced_sale_v2_for_actor_v1(actor,org,st,reg,gen_random_uuid(),items,
   case when cash_expected>0 then jsonb_build_array(jsonb_build_object('payment_method_id',cash,'amount_tendered_minor',1000)) else '[]'::jsonb end,
   customer,points,null,null,null,null,null,expected);
  select jsonb_agg(jsonb_build_object('sale_item_id',i.id,'quantity',i.quantity,'return_to_stock',true)) into payload from public.sale_items i where i.sale_id=sold.sale_id;
  if scenario='mixed_weighted' then
   rejected:=false;
   begin perform * from public.refund_sale(org,sold.sale_id,cash,gen_random_uuid(),'Partial loyalty proof',null,jsonb_build_array(payload->0),null);
   exception when check_violation then rejected:=true;end;
   if not rejected then raise exception 'Partial loyalty refund was accepted';end if;
  end if;
  -- Current program value/availability must not change the original redemption.
  update public.loyalty_programs set is_enabled=false,redemption_value_minor=99 where organization_id=org;
  update public.payment_methods set is_enabled=false,name='Renamed current loyalty method' where id=loyalty_method;
  -- Inconsistent legacy headers must fail closed instead of cashing out points.
  update public.sales set loyalty_redemption_minor=0,loyalty_points_redeemed=0 where id=sold.sale_id;
  rejected:=false;
  begin perform public.quote_refund_sale_v1(org,sold.sale_id,payload);
  exception when check_violation then rejected:=true;end;
  if not rejected then raise exception 'Inconsistent loyalty snapshots were accepted as cash';end if;
  update public.sales set loyalty_redemption_minor=expected-cash_expected,loyalty_points_redeemed=points where id=sold.sale_id;
  quote:=public.quote_refund_sale_v1(org,sold.sale_id,payload);
  if (quote->>'totalMinor')::bigint<>expected or (quote->>'cashTotalMinor')::bigint<>cash_expected
   or (quote->>'loyaltyPointsToRestore')::integer<>points then raise exception 'Loyalty refund quote breakdown failed';end if;
  payout_method:=case when cash_expected>0 then cash else null end;
  if cash_expected=0 then update public.payment_methods set is_enabled=false where organization_id=org and not is_loyalty_redemption;end if;
  perform private.validate_refund_approval_payload(org,jsonb_build_object('sale_id',sold.sale_id,
   'receipt_id',(select id from public.receipts where sale_id=sold.sale_id limit 1),'receipt_number',(select receipt_number from public.receipts where sale_id=sold.sale_id limit 1),
   'payment_method_id',payout_method,'reason','Full loyalty proof','items',payload));
  key_id:=gen_random_uuid();
  select * into returned from public.refund_sale(org,sold.sale_id,payout_method,key_id,'Full loyalty proof',null,payload,null);
  select * into replayed from public.refund_sale(org,sold.sale_id,payout_method,key_id,'Full loyalty proof',null,payload,null);
  if returned.total_minor<>expected or replayed.refund_id<>returned.refund_id or not replayed.was_replayed then raise exception 'Loyalty refund value or replay failed';end if;
  if (select coalesce(sum(amount_minor),0) from public.refund_payments where refund_id=returned.refund_id and payment_method_id=cash)<>cash_expected then raise exception 'Loyalty value was converted into cash';end if;
  if (select coalesce(sum(amount_minor),0) from public.refund_payments where refund_id=returned.refund_id)
   +(select loyalty_value_restored_minor from public.refunds where id=returned.refund_id)<>expected then raise exception 'Loyalty refund tenders did not reconcile';end if;
  if (select count(*) from public.loyalty_transactions where refund_id=returned.refund_id and entry_type='REFUND_REDEMPTION_RESTORE')<>1
   or (select sum(points_delta) from public.loyalty_transactions where refund_id=returned.refund_id and entry_type='REFUND_REDEMPTION_RESTORE')<>points then raise exception 'Loyalty point restoration missing or duplicated';end if;
  if (select sum(t.points_delta) from public.loyalty_transactions t where t.customer_id=customer)<>original_points then raise exception 'Loyalty balance did not reconcile including earned points';end if;
  if (select quantity from public.inventory_levels where organization_id=org and store_id=st and product_id=configured)<>10 then raise exception 'Loyalty refund stock did not reconcile';end if;
  receipt_detail:=private.get_pos_receipt_detail_pre_tso8_v1_for_actor_v1(actor,org,(select id from public.receipts where sale_id=sold.sale_id limit 1));
  if (receipt_detail#>>'{refunds,0,loyaltyPointsRestored}')::integer<>points then raise exception 'Receipt omitted restored loyalty points';end if;
  bundle:=public.get_receipt_detail_bundle_v1(org,(select id from public.receipts where sale_id=sold.sale_id limit 1),false,true);
  if (bundle#>>'{refunds,0,loyalty_points_restored}')::integer<>points then raise exception 'Web receipt omitted restored loyalty points';end if;
 end loop;
 -- A synthetic closed fixture verifies report arithmetic, not shift-close acceptance.
 update public.shifts set status='closed',closed_at=now(),closed_by_employee_id=employee,
  expected_cash_minor=0,counted_cash_minor=0,difference_minor=0 where id=shift_id;
 shift_report:=public.get_shift_audit_report_internal(org,shift_id);
 if (shift_report#>>'{sales,netSalesMinor}')::bigint<>0
  or exists(select 1 from jsonb_array_elements(shift_report->'paymentBreakdown') p where (p->>'netMinor')::bigint<>0) then
  raise exception 'Shift report retained refunded loyalty as net payment';end if;
 end;
end;$proof$;
