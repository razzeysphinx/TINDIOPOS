-- Separate active-process evidence; reuse the canonical cashier and device FIFO.
-- Disable new issuance for rollback; retain these immutable accepted records.
begin;

create function public.replay_pos_station_outage_sale_v1(
 target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_event jsonb
) returns jsonb language plpgsql security definer set search_path='' as $replay$
#variable_conflict use_variable
declare
 boot jsonb; p private.pos_outage_permits%rowtype; existing private.pos_outage_sales%rowtype;
 event_id uuid; permit_id uuid; key_id uuid; employee_id uuid; shift_id uuid; method_id uuid;
 sequence_id bigint; elapsed_ms bigint; total bigint; tendered bigint; accepted_at timestamptz;
 fingerprint text; items jsonb; item jsonb; cached jsonb; cached_total bigint:=0;
 checkpoint bigint; result jsonb; checkout_result record; sale public.sales%rowtype; receipt public.receipts%rowtype;
 s public.pos_operator_sessions%rowtype; reason text;
begin
 -- Repeat the public protocol checks because the station role can call SQL directly.
 begin
  if jsonb_typeof(target_event) is distinct from 'object'
   or target_event-array['version','mode','permitId','processNonce','elapsedMs','eventId','deviceSequence','localReceiptReference','createdAt','employeeId','shiftId','expectedTotalMinor','currencyCode','checkout']<>'{}'::jsonb
   or target_event->'version' is distinct from '1'::jsonb
   or target_event->>'mode' is distinct from 'ACTIVE_PROCESS_CASH_OUTAGE'
   or coalesce(target_event->>'processNonce','') !~ '^[a-f0-9]{64}$'
   or coalesce(target_event->>'localReceiptReference','') !~ '^OFF-[A-Z0-9]{6,32}$'
   or coalesce(target_event->>'currencyCode','') !~ '^[A-Z]{3}$'
   or coalesce(target_event->>'elapsedMs','') !~ '^[0-9]{1,6}$'
   or coalesce(target_event->>'deviceSequence','') !~ '^[1-9][0-9]{0,15}$'
   or coalesce(target_event->>'expectedTotalMinor','') !~ '^[1-9][0-9]{0,12}$'
   or jsonb_typeof(target_event->'checkout') is distinct from 'object'
   or (target_event->'checkout')-array['idempotencyKey','items','cash']<>'{}'::jsonb
   or jsonb_typeof(target_event#>'{checkout,cash}') is distinct from 'object'
   or (target_event#>'{checkout,cash}')-array['paymentMethodId','tenderedMinor']<>'{}'::jsonb
   or coalesce(target_event#>>'{checkout,cash,tenderedMinor}','') !~ '^[1-9][0-9]{0,12}$' then
   return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
  end if;
  event_id:=(target_event->>'eventId')::uuid;permit_id:=(target_event->>'permitId')::uuid;
  key_id:=(target_event#>>'{checkout,idempotencyKey}')::uuid;employee_id:=(target_event->>'employeeId')::uuid;
  shift_id:=(target_event->>'shiftId')::uuid;method_id:=(target_event#>>'{checkout,cash,paymentMethodId}')::uuid;
  sequence_id:=(target_event->>'deviceSequence')::bigint;elapsed_ms:=(target_event->>'elapsedMs')::bigint;
  total:=(target_event->>'expectedTotalMinor')::bigint;tendered:=(target_event#>>'{checkout,cash,tenderedMinor}')::bigint;
  accepted_at:=(target_event->>'createdAt')::timestamptz;items:=target_event#>'{checkout,items}';
  if event_id is null or permit_id is null or key_id is null or employee_id is null or shift_id is null or method_id is null
   or accepted_at is null or sequence_id>9007199254740991 or elapsed_ms>=900000 or total>9999999999999
   or tendered<total or tendered>1000000000000 or jsonb_typeof(items) is distinct from 'array'
   or jsonb_array_length(items) not between 1 and 100 then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
  for item in select value from jsonb_array_elements(items) loop
   if jsonb_typeof(item) is distinct from 'object' or item-array['productId','variantId','quantity']<>'{}'::jsonb
    or coalesce(item->>'quantity','') !~ '^[1-9][0-9]{0,3}$' or (item->>'productId')::uuid is null
    or not(item?'variantId') then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
   perform (item->>'variantId')::uuid;
  end loop;
  if (select count(*) from(select distinct value->>'productId',value->>'variantId' from jsonb_array_elements(items)) q)<>jsonb_array_length(items) then
   return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format then
  return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
 end;
 boot:=public.get_pos_station_bootstrap_v1(target_organization_id,target_device_id,target_secret,target_app_version);
 if boot->>'ok' is distinct from 'true' then return boot;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('outage:'||target_organization_id::text||':'||target_device_id::text,0));
 select * into p from private.pos_outage_permits where id=permit_id and organization_id=target_organization_id and device_id=target_device_id for update;
 if p.id is null then return jsonb_build_object('ok',false,'reason','PERMIT_NOT_FOUND');end if;
 fingerprint:=encode(extensions.digest(convert_to(target_event::text,'UTF8'),'sha256'),'hex');
 select * into existing from private.pos_outage_sales where private.pos_outage_sales.event_id=event_id for update;
 if existing.event_id is not null then
  if existing.permit_id<>p.id or existing.idempotency_key<>key_id or existing.payload_sha256<>fingerprint then return jsonb_build_object('ok',false,'reason','REPLAY_IDENTITY_CONFLICT');end if;
  -- A lost acknowledgement is recoverable after expiry, closure or policy change.
  return existing.result_json;
 end if;
 if p.state<>'OPEN' then return jsonb_build_object('ok',false,'reason','PERMIT_CLOSED');end if;
 if p.process_nonce<>target_event->>'processNonce' or p.claims->>'employeeId'<>employee_id::text
  or p.claims->>'shiftId'<>shift_id::text or p.claims->>'currencyCode'<>target_event->>'currencyCode'
  or p.claims->>'storeId' is distinct from boot->>'storeId' or p.claims->>'registerId' is distinct from boot->>'registerId'
  or accepted_at<p.issued_at or accepted_at>=p.expires_at or accepted_at>clock_timestamp()+interval '30 seconds'
  or abs(extract(epoch from accepted_at)*1000-((p.claims->>'issuedAtSec')::bigint*1000+elapsed_ms))>0.001 then
  return jsonb_build_object('ok',false,'reason','OUTAGE_EVIDENCE_MISMATCH');end if;
 for item in select value from jsonb_array_elements(items) loop
  select value into cached from jsonb_array_elements((p.workspace_json::jsonb)->'items')
   where value->>'productId'=item->>'productId' and value->>'variantId' is not distinct from item->>'variantId';
  if cached is null or coalesce((cached->>'isVariablePrice')::boolean,false)
   or coalesce((cached->>'allowFractionalQuantity')::boolean,false) or jsonb_array_length(coalesce(cached->'modifierGroups','[]'))>0 then
   return jsonb_build_object('ok',false,'reason','OUTAGE_EVIDENCE_MISMATCH');end if;
  cached_total:=cached_total+(cached->>'priceMinor')::bigint*(item->>'quantity')::bigint;
 end loop;
 if cached_total<>total or not exists(select 1 from jsonb_array_elements((p.workspace_json::jsonb)->'cashPaymentMethods') where value->>'id'=method_id::text) then
  return jsonb_build_object('ok',false,'reason','OUTAGE_EVIDENCE_MISMATCH');end if;
 if p.used_sales>=(p.claims->>'maxSales')::integer or total>(p.claims->>'maxSaleMinor')::bigint or total>(p.claims->>'maxTotalMinor')::bigint-p.used_total_minor then
  return jsonb_build_object('ok',false,'reason','OUTAGE_LIMIT_EXCEEDED');end if;
 if exists(select 1 from private.pos_outage_sales where idempotency_key=key_id) then return jsonb_build_object('ok',false,'reason','REPLAY_IDENTITY_CONFLICT');end if;
 insert into public.pos_device_sync_checkpoints(organization_id,device_id,server_checkpoint) values(target_organization_id,target_device_id,0) on conflict do nothing;
 select server_checkpoint into checkpoint from public.pos_device_sync_checkpoints where organization_id=target_organization_id and device_id=target_device_id for update;
 if sequence_id<>checkpoint+1 then return jsonb_build_object('ok',false,'reason',case when sequence_id>checkpoint+1 then 'SEQUENCE_GAP' else 'SEQUENCE_CONFLICT' end);end if;
 if exists(select 1 from public.pos_device_sequence_receipts where organization_id=target_organization_id and device_id=target_device_id and device_sequence=sequence_id) then
  return jsonb_build_object('ok',false,'reason','SEQUENCE_CONFLICT');end if;
 insert into private.pos_outage_sales(event_id,permit_id,idempotency_key,payload_sha256,payload,total_minor,state)
 values(event_id,p.id,key_id,fingerprint,target_event,total,'RECEIVED');
 update private.pos_outage_permits set used_sales=used_sales+1,used_total_minor=used_total_minor+total where id=p.id;
 insert into public.pos_device_sequence_receipts(organization_id,device_id,store_id,register_id,device_sequence,idempotency_key,local_receipt_reference,state)
 values(target_organization_id,target_device_id,(p.claims->>'storeId')::uuid,(p.claims->>'registerId')::uuid,sequence_id,key_id,target_event->>'localReceiptReference','RECEIVED');
 -- A failed canonical write is rolled back alone. Custody and its spent budget remain.
 begin
  -- FOR UPDATE also blocks new modifier-assignment FK references until this replay commits.
  perform 1 from public.products product join jsonb_array_elements(items) i on product.id=(i.value->>'productId')::uuid
   where product.organization_id=target_organization_id order by product.id for update of product;
  perform 1 from public.product_modifier_groups a join public.modifier_groups g on g.id=a.modifier_group_id and g.organization_id=a.organization_id
   where a.organization_id=target_organization_id and a.product_id in(select (value->>'productId')::uuid from jsonb_array_elements(items))
   order by a.product_id,g.id for share of a,g;
  select * into s from public.pos_operator_sessions where id=p.operator_session_id and organization_id=target_organization_id for share;
  if s.id is null or s.employee_id is distinct from employee_id or s.device_id<>target_device_id
   or s.expires_at<=accepted_at or s.locked_at<=accepted_at or s.revoked_at is not null
   or s.access_policy_version<>(p.claims->>'policyVersion')::bigint
   or private.pos_employee_permission_version(target_organization_id,employee_id) is distinct from (p.claims->>'permissionVersion')::bigint
   or boot#>>'{policy,id}' is distinct from p.claims->>'policyId'
   or boot#>>'{policy,version}' is distinct from p.claims->>'policyVersion'
   or not exists(select 1 from public.employees e join public.employee_stores es on es.employee_id=e.id and es.organization_id=e.organization_id and es.store_id=s.store_id where e.id=employee_id and e.organization_id=target_organization_id and e.status='active')
   or not private.employee_has_permission(target_organization_id,employee_id,'pos.access')
   or not private.employee_has_permission(target_organization_id,employee_id,'sales.create')
   or not private.employee_has_permission(target_organization_id,employee_id,'payments.accept')
   or not exists(select 1 from public.shifts sh where sh.id=shift_id and sh.organization_id=target_organization_id and sh.store_id=s.store_id and sh.register_id=s.register_id and sh.opened_by_employee_id=employee_id and sh.status='open')
   or exists(select 1 from public.tax_rates t where t.organization_id=target_organization_id and t.is_active and t.is_default)
   or exists(select 1 from public.products product join jsonb_array_elements(items) i on product.id=(i.value->>'productId')::uuid where product.organization_id=target_organization_id
    and (product.track_inventory or product.allow_fractional_quantity or (product.is_variable_price and i.value->>'variantId' is null)))
   or exists(select 1 from public.product_modifier_groups a join public.modifier_groups g on g.id=a.modifier_group_id and g.organization_id=a.organization_id and g.is_active
    where a.organization_id=target_organization_id and a.product_id in(select (value->>'productId')::uuid from jsonb_array_elements(items)))
   or not exists(select 1 from public.payment_methods m where m.id=method_id and m.organization_id=target_organization_id and m.offline_policy='cash' and not m.requires_reference)
   or exists(select 1 from public.checkout_requests c where c.organization_id=target_organization_id and c.idempotency_key=key_id) then
   raise exception 'Offline authority or configuration changed' using errcode='P8001';end if;
  select jsonb_agg(jsonb_build_object('product_id',value->>'productId','variant_id',value->>'variantId','quantity',(value->>'quantity')::integer)) into items from jsonb_array_elements(items);
  select * into checkout_result from private.checkout_station_cash_v2(target_organization_id,s.store_id,s.register_id,s.id,key_id,items,
   jsonb_build_array(jsonb_build_object('payment_method_id',method_id,'amount_tendered_minor',tendered)));
  select * into sale from public.sales where id=checkout_result.sale_id and organization_id=target_organization_id;
  select * into receipt from public.receipts where sale_id=sale.id and organization_id=target_organization_id;
  if sale.id is null or receipt.id is null or sale.cashier_employee_id is distinct from employee_id or sale.operator_session_id is distinct from s.id
   or sale.shift_id is distinct from shift_id or sale.total_minor<>total or sale.currency_code is distinct from p.claims->>'currencyCode'
   or (select count(*) from public.payments where sale_id=sale.id and organization_id=target_organization_id)<>1
   or not exists(select 1 from public.payments where sale_id=sale.id and organization_id=target_organization_id and payment_method_id=method_id and amount_minor=total and amount_tendered_minor=tendered)
   or exists(select 1 from public.sale_items si left join jsonb_array_elements((p.workspace_json::jsonb)->'items') w on si.product_id=(w.value->>'productId')::uuid and si.variant_id is not distinct from (w.value->>'variantId')::uuid where si.sale_id=sale.id and si.organization_id=target_organization_id and (w.value is null or si.unit_price_minor<>(w.value->>'priceMinor')::bigint)) then
   raise exception 'Offline canonical result changed' using errcode='P8001';end if;
  result:=jsonb_build_object('ok',true,'state','SYNCED','permitId',p.id,'eventId',event_id,'deviceSequence',sequence_id,'serverCheckpoint',sequence_id,
   'saleId',sale.id,'receiptId',receipt.id,'receiptNumber',receipt.receipt_number,'wasReplayed',checkout_result.was_replayed,
   'employeeId',employee_id,'totalMinor',total,'currencyCode',sale.currency_code,'tenderedMinor',tendered,'changeMinor',tendered-total);
 exception when others then
  -- Do not persist/expose internal SQL or credentials through the client result.
  result:=jsonb_build_object('ok',false,'reason','REVIEW_REQUIRED');
 end;
 update private.pos_outage_sales set state=case when result->>'ok'='true' then 'APPLIED' else 'REVIEW_REQUIRED' end,result_json=result where private.pos_outage_sales.event_id=event_id;
 update public.pos_device_sequence_receipts set state=case when result->>'ok'='true' then 'APPLIED' else 'CONFLICT' end,finalized_at=clock_timestamp()
  where organization_id=target_organization_id and device_id=target_device_id and device_sequence=sequence_id;
 update public.pos_device_sync_checkpoints set server_checkpoint=sequence_id,updated_at=clock_timestamp() where organization_id=target_organization_id and device_id=target_device_id;
 return result;
end;
$replay$;

create function public.close_pos_station_outage_permit_v1(
 target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,
 target_session_id uuid,target_permit_id uuid,target_events jsonb,target_total_minor bigint
) returns jsonb language plpgsql security definer set search_path='' as $close$
#variable_conflict use_variable
declare auth jsonb;p private.pos_outage_permits%rowtype;actual jsonb;expected jsonb;
begin
 if target_permit_id is null or target_total_minor is null or target_total_minor not between 0 and 9999999999999
  or jsonb_typeof(target_events) is distinct from 'array' or jsonb_array_length(target_events)>10000 then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 -- Match issuance/replay ordering: device advisory lock precedes session/permit locks.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('outage:'||target_organization_id::text||':'||target_device_id::text,0));
 auth:=public.validate_pos_operator_session_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
 if auth->>'ok' is distinct from 'true' then return auth;end if;
 if auth#>>'{session,kind}' is distinct from 'INDIVIDUAL_OPERATOR' or not coalesce(auth#>'{session,permissions}','[]')@>'["sales.create","payments.accept"]'::jsonb then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 select * into p from private.pos_outage_permits where id=target_permit_id and organization_id=target_organization_id and device_id=target_device_id for update;
 if p.id is null then return jsonb_build_object('ok',false,'reason','PERMIT_NOT_FOUND');end if;
 if p.claims->>'employeeId' is distinct from auth#>>'{session,employeeId}' or p.claims->>'storeId' is distinct from auth#>>'{session,storeId}' or p.claims->>'registerId' is distinct from auth#>>'{session,registerId}' then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 if p.expires_at>clock_timestamp() then return jsonb_build_object('ok',false,'reason','OUTAGE_STILL_ACTIVE');end if;
 select coalesce(jsonb_agg(jsonb_build_object('eventId',event_id,'idempotencyKey',idempotency_key) order by event_id::text),'[]') into actual from private.pos_outage_sales where permit_id=p.id;
 select coalesce(jsonb_agg(value order by value->>'eventId'),'[]') into expected from jsonb_array_elements(target_events);
 if actual is distinct from expected or p.used_sales<>jsonb_array_length(target_events) or p.used_total_minor<>target_total_minor
  or exists(select 1 from private.pos_outage_sales where permit_id=p.id and state<>'APPLIED') then return jsonb_build_object('ok',false,'reason','OUTAGE_UNRESOLVED');end if;
 update private.pos_outage_permits set state='CLOSED' where id=p.id;
 return jsonb_build_object('ok',true,'state','CLOSED','permitId',p.id,'acceptedSales',p.used_sales,'acceptedTotalMinor',p.used_total_minor);
end;
$close$;

revoke all on function public.replay_pos_station_outage_sale_v1(uuid,uuid,text,text,jsonb),public.close_pos_station_outage_permit_v1(uuid,uuid,text,text,uuid,uuid,jsonb,bigint)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.replay_pos_station_outage_sale_v1(uuid,uuid,text,text,jsonb),public.close_pos_station_outage_permit_v1(uuid,uuid,text,text,uuid,uuid,jsonb,bigint) to tindio_station_api;
notify pgrst,'reload schema';
commit;
