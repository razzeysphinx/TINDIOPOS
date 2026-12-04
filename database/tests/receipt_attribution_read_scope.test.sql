begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users(id,email,raw_user_meta_data) values
('88888888-8888-4888-8888-888888888881','receipt-scope-owner@tindio.test','{"full_name":"Receipt scope owner"}'),
('88888888-8888-4888-8888-888888888882','receipt-scope-outsider@tindio.test','{"full_name":"Receipt scope outsider"}'),
('88888888-8888-4888-8888-888888888884','receipt-scope-cashier@tindio.test','{"full_name":"Receipt scope cashier"}');
create temporary table receipt_scope_context(organization_id uuid,store_id uuid,register_id uuid,product_id uuid,sale_id uuid,receipt_id uuid);
grant all on receipt_scope_context to authenticated;
set local role authenticated;
set local request.jwt.claim.sub='88888888-8888-4888-8888-888888888881';
insert into receipt_scope_context(organization_id,store_id,register_id)
select organization_id,store_id,register_id from public.bootstrap_organization('Receipt scope proof','Receipt store','Receipt register');
update receipt_scope_context set product_id=public.create_catalog_product(organization_id,null,'Receipt scope item','','simple','RECEIPT-SCOPE',null,100,0,false,'each',array[store_id],'[]');
select public.open_register_shift(organization_id,store_id,register_id,0,'Receipt scope fixture') from receipt_scope_context;
update receipt_scope_context c set sale_id=checkout.sale_id from public.checkout_sale(
  (select organization_id from receipt_scope_context),(select store_id from receipt_scope_context),(select register_id from receipt_scope_context),
  '88888888-8888-4888-8888-888888888883',
  jsonb_build_array(jsonb_build_object('product_id',(select product_id from receipt_scope_context),'quantity',1)),
  jsonb_build_array(jsonb_build_object('payment_method_id',(select m.id from public.payment_methods m join receipt_scope_context c on c.organization_id=m.organization_id where m.code='CASH'),'amount_tendered_minor',100))
) checkout;
update receipt_scope_context c set receipt_id=r.id from public.receipts r where r.sale_id=c.sale_id;

select lives_ok($$select public.get_receipt_detail_bundle_v1(organization_id,receipt_id,true,true) from receipt_scope_context$$,
  'authorized receipt detail can resolve operator attribution under the real authenticated role');
select is((public.get_receipt_detail_bundle_v1(organization_id,receipt_id,true,true)#>>'{sales,0,operator_attribution,kind}'),
  'LEGACY_EMPLOYEE','authorized receipt retains canonical legacy employee attribution') from receipt_scope_context;
select ok(not has_function_privilege('authenticated','private.resolve_sale_operator_attribution_v1(uuid,uuid)','execute'),
  'unscoped internal attribution resolver remains private');
select is((private.receipt_sale_operator_attribution_v1(organization_id,sale_id)->>'kind'),'LEGACY_EMPLOYEE',
  'scoped attribution bridge accepts the authorized receipt owner') from receipt_scope_context;

reset role;
set local role authenticated;
set local request.jwt.claim.sub='88888888-8888-4888-8888-888888888882';
select public.bootstrap_organization('Other receipt proof','Other store','Other register');
select is(jsonb_array_length(public.get_receipt_detail_bundle_v1(organization_id,receipt_id,true,true)->'sales'),0,
  'another tenant cannot read the receipt bundle') from receipt_scope_context;
select throws_ok($$select private.receipt_sale_operator_attribution_v1(organization_id,sale_id) from receipt_scope_context$$,
  '42501','Receipt access is required for operator attribution.','another tenant cannot call the scoped attribution bridge');
select throws_ok($$select private.receipt_sale_operator_attribution_v1(null,null)$$,
  '42501','Receipt access is required for operator attribution.','missing scope fails closed');
select ok(not has_function_privilege('anon','private.receipt_sale_operator_attribution_v1(uuid,uuid)','execute'),
  'anonymous callers cannot execute the attribution bridge');

reset role;
insert into public.stores(id,organization_id,name,code)
select '88888888-8888-4888-8888-888888888885',organization_id,'Restricted receipt store','RECEIPT_OTHER' from receipt_scope_context;
insert into public.employees(organization_id,profile_id,employee_number,job_title)
select organization_id,'88888888-8888-4888-8888-888888888884','RECEIPT-SCOPE-CASHIER','Cashier' from receipt_scope_context;
insert into public.employee_roles(organization_id,employee_id,role_id)
select c.organization_id,e.id,r.id from receipt_scope_context c
join public.employees e on e.organization_id=c.organization_id and e.profile_id='88888888-8888-4888-8888-888888888884'
join public.roles r on r.organization_id=c.organization_id and r.code='cashier';
insert into public.employee_stores(organization_id,employee_id,store_id)
select e.organization_id,e.id,'88888888-8888-4888-8888-888888888885' from public.employees e
where e.profile_id='88888888-8888-4888-8888-888888888884';
set local role authenticated;
set local request.jwt.claim.sub='88888888-8888-4888-8888-888888888884';
select ok(private.has_permission(organization_id,'receipts.view'),
  'store-restricted fixture retains receipt permission') from receipt_scope_context;
select is(jsonb_array_length(public.get_receipt_detail_bundle_v1(organization_id,receipt_id,true,true)->'sales'),0,
  'same-organization cashier cannot read another store receipt') from receipt_scope_context;
select throws_ok($$select private.receipt_sale_operator_attribution_v1(organization_id,sale_id) from receipt_scope_context$$,
  '42501','Receipt access is required for operator attribution.','same-organization receipt permission does not bypass sale scope');
reset role;
insert into public.employee_stores(organization_id,employee_id,store_id)
select e.organization_id,e.id,c.store_id from public.employees e join receipt_scope_context c on c.organization_id=e.organization_id
where e.profile_id='88888888-8888-4888-8888-888888888884';
delete from public.employee_roles where employee_id in (
  select id from public.employees where profile_id='88888888-8888-4888-8888-888888888884');
set local role authenticated;
select ok(private.has_sale_read_scope(organization_id,sale_id)
  and not private.has_permission(organization_id,'receipts.view'),
  'permission-denied fixture retains sale store access') from receipt_scope_context;
select throws_ok($$select private.receipt_sale_operator_attribution_v1(organization_id,sale_id) from receipt_scope_context$$,
  '42501','Receipt access is required for operator attribution.','store assignment alone does not grant receipt attribution access');
select * from finish();
rollback;
