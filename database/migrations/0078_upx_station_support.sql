-- Supplemental POS actions share canonical implementations across explicit principals.
begin;
create function private.actor_store_scope_v1(actor jsonb,org uuid,store uuid) returns boolean language sql stable security definer set search_path='' as $$
 select case when actor->>'kind'='HUMAN_ACCOUNT' then private.has_store_read_scope(org,store) else
 (actor->>'organizationId')::uuid=org and (actor->>'storeId')::uuid=store and exists(select 1 from public.employees e join public.employee_stores es on es.employee_id=e.id and es.organization_id=e.organization_id and es.store_id=store where e.id=(actor->>'employeeId')::uuid and e.organization_id=org and e.status='active') end;
$$;
create function private.actor_sale_scope_v1(actor jsonb,org uuid,sale_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select case when actor->>'kind'='HUMAN_ACCOUNT' then private.has_sale_read_scope(org,sale_id) else exists(select 1 from public.sales s where s.id=sale_id and s.organization_id=org and s.register_id=(actor->>'registerId')::uuid and private.actor_store_scope_v1(actor,org,s.store_id)) end;
$$;
create function private.actor_inventory_capability_v1(actor jsonb,org uuid,capability text) returns boolean language sql stable security definer set search_path='' as $$
 select case when actor->>'kind'='HUMAN_ACCOUNT' then private.has_inventory_capability(org,capability) else private.actor_pos_has_permission_v1(actor,org,capability) and exists(select 1 from public.organization_features where organization_id=org and feature_key='inventory' and is_enabled) end;
$$;
create or replace function private.actor_pos_has_permission_v1(target_actor jsonb,target_organization_id uuid,target_permission text) returns boolean
language sql security definer set search_path='' as $$
 select (target_actor->>'organizationId')::uuid=target_organization_id and case when target_actor->>'kind'='HUMAN_ACCOUNT' then private.has_permission(target_organization_id,target_permission)
 else private.employee_has_permission(target_organization_id,(target_actor->>'employeeId')::uuid,target_permission)
 or exists(select 1 from public.approval_requests r where r.id=(target_actor->>'actionApprovalId')::uuid and r.organization_id=target_organization_id
 and r.requested_by_employee_id=(target_actor->>'employeeId')::uuid and r.status='CONSUMED' and r.execution_idempotency_key=(target_actor->>'actionKey')::uuid
 and r.operation_code=target_permission and r.request_payload#>>'{station_scope,sessionId}'=target_actor->>'sessionId' and r.request_payload#>>'{station_scope,deviceId}'=target_actor->>'deviceId') end;
$$;
create table private.station_support_operations(
 organization_id uuid not null references public.organizations(id),operation_kind text not null,operation_key uuid not null,
 employee_id uuid not null references public.employees(id),device_id uuid not null references public.pos_devices(id),original_session_id uuid not null references public.pos_operator_sessions(id),
 request_payload jsonb not null,result jsonb not null,primary key(organization_id,operation_kind,operation_key));
revoke all on table private.station_support_operations from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
create table private.station_support_cancellations(
 organization_id uuid not null references public.organizations(id),operation_kind text not null,operation_key uuid not null,
 employee_id uuid not null references public.employees(id),device_id uuid not null references public.pos_devices(id),original_session_id uuid not null references public.pos_operator_sessions(id),
 request_payload jsonb not null,primary key(organization_id,operation_kind,operation_key));
revoke all on table private.station_support_cancellations from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
create function private.fence_station_support_cancel_v1() returns trigger language plpgsql security definer set search_path='' as $$
declare kind text;key_id uuid;
begin
 if tg_table_name='refund_requests' then kind:='refund';key_id:=new.idempotency_key;
 elsif tg_table_name='cash_movements' then kind:='cash-movement';key_id:=new.idempotency_key;
 elsif tg_table_name='receipt_delivery_requests' then kind:='receipt-delivery';key_id:=new.idempotency_key;
 else key_id:=new.operation_id;select case when t.stock_request_id is null then 'transfer-receive' else 'stock-request-receive' end into kind from public.stock_transfers t where t.id=new.stock_transfer_id and t.organization_id=new.organization_id;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.organization_id::text||':station-support:'||kind||':'||key_id::text,0));
 if exists(select 1 from private.station_support_cancellations c where c.organization_id=new.organization_id and c.operation_kind=kind and c.operation_key=key_id) then raise exception 'This original station operation was cancelled.' using errcode='23514';end if;
 return new;
end;$$;
create trigger station_support_cancel_fence before insert on public.refund_requests for each row execute function private.fence_station_support_cancel_v1();
create trigger station_support_cancel_fence before insert on public.cash_movements for each row execute function private.fence_station_support_cancel_v1();
create trigger station_support_cancel_fence before insert on public.receipt_delivery_requests for each row execute function private.fence_station_support_cancel_v1();
create trigger station_support_cancel_fence before insert on public.stock_transfer_receipts for each row execute function private.fence_station_support_cancel_v1();

create function private.station_support_outcome_v1(actor jsonb,input jsonb,reply jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare org uuid:=(actor->>'organizationId')::uuid;kind text:=input#>>'{_candidate,kind}';candidate jsonb:=input->'_candidate';v jsonb:=candidate->'_values';original jsonb;key_id uuid;original_session uuid:=(input->>'originalSessionId')::uuid;
 cached private.station_support_operations%rowtype;cancelled private.station_support_cancellations%rowtype;status text:='UNRESOLVED';recorded boolean:=false;result jsonb;
begin
 if kind not in('refund','cash-movement','receipt-delivery','transfer-receive','stock-request-receive') then raise exception 'Unsupported recovery operation.' using errcode='23514';end if;
 perform 1 from public.pos_operator_sessions s where s.id=original_session and s.organization_id=org and s.employee_id=(actor->>'employeeId')::uuid and s.device_id=(actor->>'deviceId')::uuid and s.store_id=(actor->>'storeId')::uuid and s.register_id=(actor->>'registerId')::uuid and s.operator_kind='INDIVIDUAL_OPERATOR' for key share;
 if not found then raise exception 'This original request belongs to another operator or station.' using errcode='42501';end if;
 original:=(candidate-'kind'-'_values')||jsonb_build_object('action',kind);
 if kind in('refund','cash-movement') then original:=original||jsonb_build_object('_candidate',candidate,'_values',v);key_id:=(v->>'target_idempotency_key')::uuid;
 elsif kind='receipt-delivery' then key_id:=(candidate#>>'{delivery,idempotencyKey}')::uuid;
 else original:=original||jsonb_build_object('_values',v);key_id:=(v->>'target_operation_id')::uuid;end if;
 if key_id is null then raise exception 'A stable original operation key is required.' using errcode='23514';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(org::text||':station-support:'||kind||':'||key_id::text,0));
 select * into cached from private.station_support_operations where organization_id=org and operation_kind=kind and operation_key=key_id for update;
 if cached.operation_key is not null then
 if cached.employee_id<>(actor->>'employeeId')::uuid or cached.device_id<>(actor->>'deviceId')::uuid or cached.original_session_id<>original_session or cached.request_payload is distinct from original then raise exception 'The original operation identity changed.' using errcode='23505';end if;
 status:='COMPLETED';result:=reply||cached.result||jsonb_build_object('wasReplayed',true);
 else
 select * into cancelled from private.station_support_cancellations where organization_id=org and operation_kind=kind and operation_key=key_id for update;
 if cancelled.operation_key is not null then
 if cancelled.employee_id<>(actor->>'employeeId')::uuid or cancelled.device_id<>(actor->>'deviceId')::uuid or cancelled.original_session_id<>original_session or cancelled.request_payload is distinct from original then raise exception 'The original cancellation identity changed.' using errcode='23505';end if;status:='CANCELLED';
 else
 if kind='refund' then
 if not exists(select 1 from public.receipts r where r.id=(candidate->>'receiptId')::uuid and r.organization_id=org and r.sale_id=(v->>'target_sale_id')::uuid and private.actor_sale_scope_v1(actor,org,r.sale_id)) then raise exception 'This receipt is outside this station.' using errcode='42501';end if;
 select exists(select 1 from public.refund_requests where organization_id=org and idempotency_key=key_id) into recorded;
 elsif kind='cash-movement' then
 if not exists(select 1 from public.shifts s where s.id=(v->>'target_shift_id')::uuid and s.organization_id=org and s.store_id=(actor->>'storeId')::uuid and s.register_id=(actor->>'registerId')::uuid and s.opened_by_employee_id=(actor->>'employeeId')::uuid) then raise exception 'This shift is outside this station.' using errcode='42501';end if;
 select exists(select 1 from public.cash_movements where organization_id=org and idempotency_key=key_id) into recorded;
 elsif kind='receipt-delivery' then
 if not exists(select 1 from public.receipts r where r.id=(candidate#>>'{delivery,receiptId}')::uuid and r.organization_id=org and private.actor_sale_scope_v1(actor,org,r.sale_id)) then raise exception 'This receipt is outside this station.' using errcode='42501';end if;
 select exists(select 1 from public.receipt_delivery_requests where organization_id=org and idempotency_key=key_id) into recorded;
 else
 if kind='transfer-receive' and not exists(select 1 from public.stock_transfers t where t.id=(v->>'target_stock_transfer_id')::uuid and t.organization_id=org and t.destination_store_id=(actor->>'storeId')::uuid)
 or kind='stock-request-receive' and not exists(select 1 from public.stock_requests r where r.id=(v->>'target_stock_request_id')::uuid and r.organization_id=org and r.requesting_store_id=(actor->>'storeId')::uuid) then raise exception 'This transfer is outside this station.' using errcode='42501';end if;
 select exists(select 1 from public.stock_transfer_receipts where organization_id=org and operation_id=key_id) into recorded;
 end if;
 if recorded then raise exception 'This key belongs to another principal or operation.' using errcode='23505';end if;
 if input->>'action'='support-cancel' then
 insert into private.station_support_cancellations values(org,kind,key_id,(actor->>'employeeId')::uuid,(actor->>'deviceId')::uuid,original_session,original);status:='CANCELLED';end if;
 end if;end if;
 return reply||jsonb_build_object('kind','SUPPORT_OUTCOME','status',status,'operationKind',kind,'operationKey',key_id,'originalSessionId',original_session,'candidate',input->'candidate','result',result);
end;$$;

create function private.station_support_candidate_v1(actor jsonb,candidate jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare org uuid:=(actor->>'organizationId')::uuid;kind text:=candidate->>'kind';c jsonb:=candidate->'_values';payload jsonb;receipt public.receipts%rowtype;context record;op text;key_id uuid;
begin
 if kind='refund' then
 select * into receipt from public.receipts where id=(candidate->>'receiptId')::uuid and organization_id=org and sale_id=(c->>'target_sale_id')::uuid;
 if receipt.id is null or not private.actor_sale_scope_v1(actor,org,receipt.sale_id) then raise exception 'This receipt is outside this station.' using errcode='42501';end if;
 payload:=jsonb_build_object('sale_id',receipt.sale_id,'receipt_id',receipt.id,'receipt_number',receipt.receipt_number,'items',c->'target_items','payment_method_id',c->'target_payment_method_id','reason',btrim(c->>'target_reason'),'reference_number',nullif(btrim(c->>'target_reference_number'),''));op:='sales.refund';key_id:=(c->>'target_idempotency_key')::uuid;
 elsif kind='cash-movement' then
 if c->>'target_movement_type'<>'PAY_OUT' then raise exception 'Only pay-out requires review.' using errcode='23514';end if;
 payload:=jsonb_build_object('shift_id',c->'target_shift_id','movement_type','PAY_OUT','amount_minor',c->'target_amount_minor','reason',btrim(c->>'target_reason'));op:='cash.pay_out';key_id:=(c->>'target_idempotency_key')::uuid;
 else raise exception 'Unsupported station review.' using errcode='23514';end if;
 select * into context from private.resolve_approval_context(org,op,payload);
 if context.store_id is distinct from (actor->>'storeId')::uuid or context.register_id is distinct from (actor->>'registerId')::uuid then raise exception 'Review scope does not match this station.' using errcode='42501';end if;
 return jsonb_build_object('operationCode',op,'key',key_id,'amountMinor',context.amount_minor,'payload',payload||jsonb_build_object('station_scope',actor-'actionApprovalId'-'actionKey','station_key',key_id));
end;$$;
create function private.station_support_approval_v1(actor jsonb,input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare org uuid:=(actor->>'organizationId')::uuid;actor_id uuid:=(actor->>'employeeId')::uuid;c jsonb;payload jsonb;decision text;r public.approval_requests%rowtype;failed boolean:=false;
begin
 c:=private.station_support_candidate_v1(actor,input->'_candidate');payload:=c->'payload';decision:=private.approval_decision(org,c->>'operationCode',(c->>'amountMinor')::bigint);
 if input->>'action'='support-approval-prepare' and decision in('ALLOWED','DENIED') and private.actor_pos_has_permission_v1(actor,org,c->>'operationCode') then return jsonb_build_object('kind','SUPPORT_APPROVAL','operationKey',c->'key','operationCode',c->'operationCode','amountMinor',c->'amountMinor','decision',decision,'requestId',null,'expiresAt',null);end if;
 if not private.actor_pos_has_permission_v1(actor,org,'approvals.request') then raise exception 'Approval request access is required.' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(org::text||':station-support-approval:'||(c->>'key'),0));
 if input->>'action'='support-approval-prepare' then
 select * into r from public.approval_requests where organization_id=org and operation_code=c->>'operationCode' and request_payload#>>'{station_scope,sessionId}'=actor->>'sessionId' and request_payload->>'station_key'=c->>'key' order by requested_at desc limit 1 for update;
 if r.id is not null and r.request_payload is distinct from payload then raise exception 'The review candidate changed.' using errcode='23514';end if;
 if r.id is null then insert into public.approval_requests(organization_id,store_id,register_id,requested_by_employee_id,operation_code,requested_amount_minor,reason,request_payload)
 values(org,(actor->>'storeId')::uuid,(actor->>'registerId')::uuid,actor_id,c->>'operationCode',(c->>'amountMinor')::bigint,payload->>'reason',payload) returning * into r;end if;
 else select * into r from public.approval_requests where id=(input->>'requestId')::uuid and organization_id=org for update;end if;
 if r.id is null or r.request_payload is distinct from payload or r.requested_by_employee_id<>actor_id then raise exception 'This review is unavailable.' using errcode='42501';end if;
 if decision<>'DENIED' then
 if r.expires_at<=now() then decision:='EXPIRED';else
 if input->>'action'='support-approval-manager' and r.status='PENDING' then
 failed:=coalesce((private.approve_station_discount_manager_v1(org,r.id,input->>'employeeNumber',input->>'pin',actor_id)->>'ok')::boolean,false) is not true;
 select * into r from public.approval_requests where id=r.id;end if;
 decision:=case when r.status='PENDING' then 'APPROVAL_REQUIRED' else r.status end;end if;end if;
 return jsonb_build_object('kind','SUPPORT_APPROVAL','operationKey',c->'key','operationCode',c->'operationCode','amountMinor',c->'amountMinor','requestId',r.id,'expiresAt',r.expires_at,'decision',decision,'verificationFailed',failed);
end;$$;
create function private.station_support_authorize_v1(actor jsonb,candidate jsonb,approval_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c jsonb;org uuid:=(actor->>'organizationId')::uuid;decision text;r public.approval_requests%rowtype;permission text;
begin
 c:=private.station_support_candidate_v1(actor,candidate);permission:=c->>'operationCode';decision:=private.approval_decision(org,permission,(c->>'amountMinor')::bigint);
 if decision<>'APPROVAL_REQUIRED' and decision<>'DENIED' and approval_id is null and private.actor_pos_has_permission_v1(actor,org,permission) then return actor;end if;
 if private.actor_pos_has_permission_v1(actor,org,'approvals.bypass') and private.actor_pos_has_permission_v1(actor,org,permission) and approval_id is null then return actor;end if;
 if decision='DENIED' then raise exception 'This operation is disabled.' using errcode='42501';end if;
 select * into r from public.approval_requests where id=approval_id and organization_id=org for update;
 if r.id is null or r.status<>'APPROVED' or r.expires_at<=now() or r.operation_code<>permission or r.requested_by_employee_id<>(actor->>'employeeId')::uuid or r.request_payload is distinct from c->'payload'
 or not private.employee_has_permission(org,r.approved_by_employee_id,'approvals.authorize') or not private.employee_has_permission(org,r.approved_by_employee_id,permission)
 or not exists(select 1 from public.employees e join public.employee_stores es on es.employee_id=e.id and es.organization_id=e.organization_id and es.store_id=r.store_id where e.id=r.approved_by_employee_id and e.organization_id=org and e.status='active') then raise exception 'A current manager approval matching this action is required.' using errcode='42501';end if;
 update public.approval_requests set status='CONSUMED',consumed_at=now(),execution_idempotency_key=(c->>'key')::uuid,updated_at=now() where id=r.id;
 return actor||jsonb_build_object('actionApprovalId',r.id,'actionKey',c->'key');
end;$$;

-- Shared canonical implementation from database/migrations/0002_provider_neutral_business_identity.sql.
CREATE OR REPLACE FUNCTION private.refund_sale_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_sale_id" "uuid", "target_payment_method_id" "uuid", "target_idempotency_key" "uuid", "target_reason" "text", "target_reference_number" "text", "target_items" "jsonb") RETURNS TABLE("refund_id" "uuid", "refund_number" bigint, "total_minor" bigint, "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
  existing_actor_employee_id uuid;
  existing_payload jsonb;
  existing_refund_id uuid;
  original_sale public.sales%rowtype;
  original_item public.sale_items%rowtype;
  refund_item_value jsonb;
  selected_sale_item_id uuid;
  selected_quantity integer;
  selected_return_to_stock boolean;
  already_refunded_quantity integer;
  calculated_total_minor bigint := 0;
  new_refund_id uuid;
  new_refund_number bigint;
  current_quantity numeric(14, 3);
  next_quantity numeric(14, 3);
  payment_method_record public.payment_methods%rowtype;
  canonical_payload jsonb;
  normalized_reason text;
  normalized_reference_number text;
  seen_sale_item_ids uuid[] := array[]::uuid[];
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text||':station-support:'||('refund')||':'||target_idempotency_key::text,0));
  if target_organization_id is null
    or target_sale_id is null
    or target_idempotency_key is null then
    raise exception 'A sale and refund key are required.' using errcode = '23514';
  end if;

  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.refund')) then
    raise exception 'Sales refund permission is required.' using errcode = '42501';
  end if;

  normalized_reason := trim(coalesce(target_reason, ''));
  normalized_reference_number := nullif(trim(coalesce(target_reference_number, '')), '');

  if char_length(normalized_reason) not between 2 and 500 then
    raise exception 'A refund reason must contain between 2 and 500 characters.'
      using errcode = '23514';
  end if;

  if normalized_reference_number is not null
    and char_length(normalized_reference_number) not between 1 and 120 then
    raise exception 'A refund reference must contain at most 120 characters.'
      using errcode = '23514';
  end if;

  if coalesce(jsonb_typeof(target_items), '') <> 'array'
    or coalesce(jsonb_array_length(target_items), 0) not between 1 and 100 then
    raise exception 'Select between 1 and 100 sale items to refund.' using errcode = '23514';
  end if;

  -- A missing return_to_stock flag retains the established behavior (restore
  -- tracked stock). When supplied, it must be a JSON boolean: strings such as
  -- "true", numeric values, and JSON null are rejected instead of coerced.
  if exists (
    select 1
    from jsonb_array_elements(target_items) as item(value)
    where jsonb_typeof(item.value) <> 'object'
      or (
        item.value ? 'return_to_stock'
        and jsonb_typeof(item.value -> 'return_to_stock') <> 'boolean'
      )
  ) then
    raise exception 'Each refund line must provide return_to_stock as a boolean when supplied.'
      using errcode = '23514';
  end if;

  select sale.*
  into original_sale
  from public.sales sale
  where sale.id = target_sale_id
    and sale.organization_id = target_organization_id
    and sale.status = 'completed'
  for update;

  if original_sale.id is null then
    raise exception 'The completed sale was not found.' using errcode = 'P0002';
  end if;

  select employee.id
  into actor_employee_id
  from public.employees employee
  join public.employee_stores employee_store
    on employee_store.employee_id = employee.id
   and employee_store.organization_id = employee.organization_id
   and employee_store.store_id = original_sale.store_id
  join public.stores store
    on store.id = original_sale.store_id
   and store.organization_id = original_sale.organization_id
   and store.is_active
  where employee.organization_id = target_organization_id
    and employee.id = (target_actor->>'employeeId')::uuid
    and employee.status = 'active';

  if actor_employee_id is null then
    raise exception 'An active employee assignment for the original sale store is required.'
      using errcode = '42501';
  end if;

  canonical_payload := jsonb_build_object(
    'items', target_items,
    'payment_method_id', target_payment_method_id,
    'reason', normalized_reason,
    'reference_number', normalized_reference_number,
    'sale_id', target_sale_id
  );

  select
    request.actor_employee_id,
    request.request_payload,
    request.refund_id
  into
    existing_actor_employee_id,
    existing_payload,
    existing_refund_id
  from public.refund_requests request
  where request.organization_id = target_organization_id
    and request.idempotency_key = target_idempotency_key
  for update;

  if found then
    if existing_actor_employee_id is distinct from actor_employee_id
      or existing_payload is distinct from canonical_payload then
      raise exception 'This refund key was already used for a different request.'
        using errcode = '23505';
    end if;

    if existing_refund_id is null then
      raise exception 'The prior refund request did not complete. Try again with a new key.'
        using errcode = '40001';
    end if;

    return query
    select refund.id, refund.refund_number, refund.total_minor, true
    from public.refunds refund
    where refund.id = existing_refund_id
      and refund.organization_id = target_organization_id;
    return;
  end if;

  -- Lock stock projections in a stable order before the line loop. This keeps
  -- independent refunds from acquiring inventory locks in conflicting orders.
  perform 1
  from public.inventory_levels level
  join public.sale_items sale_item
    on sale_item.organization_id = level.organization_id
   and sale_item.product_id = level.product_id
   and sale_item.variant_id is not distinct from level.variant_id
  where level.organization_id = target_organization_id
    and level.store_id = original_sale.store_id
    and sale_item.sale_id = target_sale_id
    and sale_item.id in (
      select (item.value ->> 'sale_item_id')::uuid
      from jsonb_array_elements(target_items) as item(value)
    )
    and exists (
      select 1
      from public.inventory_movements movement
      where movement.organization_id = target_organization_id
        and movement.store_id = original_sale.store_id
        and movement.product_id = sale_item.product_id
        and movement.variant_id is not distinct from sale_item.variant_id
        and movement.movement_type = 'SALE'
        and movement.source_type = 'sale'
        and movement.source_id = target_sale_id
    )
  order by level.product_id, level.variant_id nulls first
  for update;

  insert into public.refund_requests (
    organization_id,
    actor_employee_id,
    idempotency_key,
    request_payload
  )
  values (
    target_organization_id,
    actor_employee_id,
    target_idempotency_key,
    canonical_payload
  );

  new_refund_number := nextval('private.tindio_refund_number_sequence'::regclass);

  insert into public.refunds (
    organization_id,
    sale_id,
    store_id,
    register_id,
    refunded_by_employee_id,
    refund_number,
    currency_code,
    reason
  )
  values (
    target_organization_id,
    target_sale_id,
    original_sale.store_id,
    original_sale.register_id,
    actor_employee_id,
    new_refund_number,
    original_sale.currency_code,
    normalized_reason
  )
  returning id into new_refund_id;

  for refund_item_value in
    select item.value
    from jsonb_array_elements(target_items) as item(value)
    order by item.value ->> 'sale_item_id'
  loop
    begin
      selected_sale_item_id := (refund_item_value ->> 'sale_item_id')::uuid;
      selected_quantity := (refund_item_value ->> 'quantity')::integer;
      selected_return_to_stock := coalesce(
        (refund_item_value ->> 'return_to_stock')::boolean,
        true
      );
    exception
      when others then
        raise exception 'Each refund line needs a valid sale item and whole quantity.'
          using errcode = '23514';
    end;

    if selected_quantity not between 1 and 10000 then
      raise exception 'Refund quantities must be whole numbers between 1 and 10000.'
        using errcode = '23514';
    end if;

    if selected_sale_item_id = any(seen_sale_item_ids) then
      raise exception 'Each sale item can only appear once in a refund.'
        using errcode = '23514';
    end if;
    seen_sale_item_ids := array_append(seen_sale_item_ids, selected_sale_item_id);

    select sale_item.*
    into original_item
    from public.sale_items sale_item
    where sale_item.id = selected_sale_item_id
      and sale_item.organization_id = target_organization_id
      and sale_item.sale_id = target_sale_id
    for update;

    if original_item.id is null then
      raise exception 'One or more selected items do not belong to this sale.'
        using errcode = '23514';
    end if;

    select coalesce(sum(refund_item.quantity), 0)::integer
    into already_refunded_quantity
    from public.refund_items refund_item
    join public.refunds prior_refund
      on prior_refund.id = refund_item.refund_id
     and prior_refund.organization_id = refund_item.organization_id
    where refund_item.organization_id = target_organization_id
      and refund_item.sale_item_id = original_item.id
      and prior_refund.sale_id = target_sale_id
      and prior_refund.status = 'completed';

    if already_refunded_quantity + selected_quantity > original_item.quantity then
      raise exception 'This refund exceeds the quantity remaining on the original sale.'
        using errcode = '23514';
    end if;

    insert into public.refund_items (
      organization_id,
      refund_id,
      sale_item_id,
      product_id,
      variant_id,
      product_name_snapshot,
      variant_name_snapshot,
      sku_snapshot,
      unit_snapshot,
      quantity,
      unit_price_minor,
      line_total_minor,
      returned_to_stock
    )
    values (
      target_organization_id,
      new_refund_id,
      original_item.id,
      original_item.product_id,
      original_item.variant_id,
      original_item.product_name_snapshot,
      original_item.variant_name_snapshot,
      original_item.sku_snapshot,
      original_item.unit_snapshot,
      selected_quantity,
      original_item.unit_price_minor,
      original_item.unit_price_minor * selected_quantity,
      selected_return_to_stock
    );

    calculated_total_minor := calculated_total_minor
      + original_item.unit_price_minor * selected_quantity;

    if selected_return_to_stock and exists (
      select 1
      from public.inventory_movements movement
      where movement.organization_id = target_organization_id
        and movement.store_id = original_sale.store_id
        and movement.product_id = original_item.product_id
        and movement.variant_id is not distinct from original_item.variant_id
        and movement.movement_type = 'SALE'
        and movement.source_type = 'sale'
        and movement.source_id = target_sale_id
    ) then
      select level.quantity
      into current_quantity
      from public.inventory_levels level
      where level.organization_id = target_organization_id
        and level.store_id = original_sale.store_id
        and level.product_id = original_item.product_id
        and level.variant_id is not distinct from original_item.variant_id;

      if current_quantity is null then
        raise exception 'The stock projection is unavailable for a tracked sale item.'
          using errcode = '23514';
      end if;

      next_quantity := current_quantity + selected_quantity;

      update public.inventory_levels
      set
        quantity = next_quantity,
        updated_at = now()
      where organization_id = target_organization_id
        and store_id = original_sale.store_id
        and product_id = original_item.product_id
        and variant_id is not distinct from original_item.variant_id;

      insert into public.inventory_movements (
        organization_id,
        store_id,
        product_id,
        variant_id,
        quantity_delta,
        quantity_before,
        quantity_after,
        movement_type,
        actor_employee_id,
        reason,
        source_type,
        source_id
      )
      values (
        target_organization_id,
        original_sale.store_id,
        original_item.product_id,
        original_item.variant_id,
        selected_quantity,
        current_quantity,
        next_quantity,
        'REFUND',
        actor_employee_id,
        normalized_reason,
        'refund',
        new_refund_id
      );
    end if;
  end loop;

  if calculated_total_minor > 0 then
    if target_payment_method_id is null then
      raise exception 'Select the method used to return the payment.' using errcode = '23514';
    end if;

    select payment_method.*
    into payment_method_record
    from public.payment_methods payment_method
    join public.store_payment_methods store_payment_method
      on store_payment_method.organization_id = payment_method.organization_id
     and store_payment_method.payment_method_id = payment_method.id
     and store_payment_method.store_id = original_sale.store_id
     and store_payment_method.is_enabled
    where payment_method.organization_id = target_organization_id
      and payment_method.id = target_payment_method_id
      and payment_method.is_enabled;

    if payment_method_record.id is null then
      raise exception 'Select an enabled payment method for the original sale store.'
        using errcode = '23514';
    end if;

    if payment_method_record.requires_reference and normalized_reference_number is null then
      raise exception 'A reference is required for this refund payment method.'
        using errcode = '23514';
    end if;

    insert into public.refund_payments (
      organization_id,
      refund_id,
      payment_method_id,
      payment_method_name_snapshot,
      payment_method_code_snapshot,
      payment_method_type_snapshot,
      amount_minor,
      reference_number
    )
    values (
      target_organization_id,
      new_refund_id,
      payment_method_record.id,
      payment_method_record.name,
      payment_method_record.code,
      payment_method_record.payment_type,
      calculated_total_minor,
      normalized_reference_number
    );
  end if;

  update public.refunds refund
  set total_minor = calculated_total_minor
  where refund.id = new_refund_id
    and refund.organization_id = target_organization_id;

  update public.refund_requests request
  set
    state = 'completed',
    refund_id = new_refund_id,
    completed_at = now()
  where request.organization_id = target_organization_id
    and request.idempotency_key = target_idempotency_key;

  return query
  select new_refund_id, new_refund_number, calculated_total_minor, false;
end;
$$;
CREATE OR REPLACE FUNCTION "private"."refund_sale"("target_organization_id" "uuid", "target_sale_id" "uuid", "target_payment_method_id" "uuid", "target_idempotency_key" "uuid", "target_reason" "text", "target_reference_number" "text", "target_items" "jsonb") RETURNS TABLE("refund_id" "uuid", "refund_number" bigint, "total_minor" bigint, "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.refund_sale_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_sale_id,target_payment_method_id,target_idempotency_key,target_reason,target_reference_number,target_items); end; $account$;

-- Shared canonical implementation from database/migrations/0002_provider_neutral_business_identity.sql.
CREATE OR REPLACE FUNCTION private.record_cash_movement_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_shift_id" "uuid", "target_movement_type" "text", "target_amount_minor" bigint, "target_reason" "text", "target_idempotency_key" "uuid") RETURNS TABLE("cash_movement_id" "uuid", "created_at" timestamp with time zone, "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
  target_shift public.shifts%rowtype;
  existing_movement public.cash_movements%rowtype;
  normalized_reason text;
  required_permission text;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text||':station-support:'||('cash-movement')||':'||target_idempotency_key::text,0));
  if target_organization_id is null
    or target_shift_id is null
    or target_idempotency_key is null
    or target_amount_minor is null
    or target_amount_minor <= 0 then
    raise exception 'An open shift, positive amount, and cash movement key are required.'
      using errcode = '23514';
  end if;

  if target_movement_type is null
    or target_movement_type not in ('PAY_IN', 'PAY_OUT') then
    raise exception 'Select either a cash pay-in or pay-out.' using errcode = '23514';
  end if;

  required_permission := case target_movement_type
    when 'PAY_IN' then 'cash.pay_in'
    else 'cash.pay_out'
  end;

  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, required_permission)) then
    raise exception 'Cash movement permission is required.' using errcode = '42501';
  end if;

  normalized_reason := trim(coalesce(target_reason, ''));
  if char_length(normalized_reason) not between 2 and 500 then
    raise exception 'A cash movement reason must contain between 2 and 500 characters.'
      using errcode = '23514';
  end if;

  select shift.*
  into target_shift
  from public.shifts shift
  where shift.id = target_shift_id
    and shift.organization_id = target_organization_id
    and shift.status = 'open'
  for update;

  if target_shift.id is null then
    raise exception 'The open shift was not found.' using errcode = 'P0002';
  end if;

  select employee.id
  into actor_employee_id
  from public.employees employee
  join public.employee_stores employee_store
    on employee_store.employee_id = employee.id
   and employee_store.organization_id = employee.organization_id
   and employee_store.store_id = target_shift.store_id
  where employee.organization_id = target_organization_id
    and employee.id = (target_actor->>'employeeId')::uuid
    and employee.status = 'active';

  if actor_employee_id is null then
    raise exception 'An active employee assignment for this shift store is required.'
      using errcode = '42501';
  end if;

  if target_shift.opened_by_employee_id is distinct from actor_employee_id then
    raise exception 'Only the employee who opened this shift can record cash movements.'
      using errcode = '42501';
  end if;

  select movement.*
  into existing_movement
  from public.cash_movements movement
  where movement.organization_id = target_organization_id
    and movement.idempotency_key = target_idempotency_key
  for update;

  if existing_movement.id is not null then
    if existing_movement.shift_id is distinct from target_shift_id
      or existing_movement.employee_id is distinct from actor_employee_id
      or existing_movement.movement_type is distinct from target_movement_type
      or existing_movement.amount_minor is distinct from target_amount_minor
      or existing_movement.reason is distinct from normalized_reason then
      raise exception 'This cash movement key was already used for a different request.'
        using errcode = '23505';
    end if;

    return query select existing_movement.id, existing_movement.created_at, true;
    return;
  end if;

  return query
  insert into public.cash_movements as inserted_movement (operator_session_id,
    organization_id,
    shift_id,
    store_id,
    register_id,
    employee_id,
    movement_type,
    amount_minor,
    reason,
    idempotency_key
  ) values ((target_actor->>'sessionId')::uuid,
    target_organization_id,
    target_shift.id,
    target_shift.store_id,
    target_shift.register_id,
    actor_employee_id,
    target_movement_type,
    target_amount_minor,
    normalized_reason,
    target_idempotency_key
  )
  returning inserted_movement.id, inserted_movement.created_at, false;
end;
$$;
CREATE OR REPLACE FUNCTION "private"."record_cash_movement"("target_organization_id" "uuid", "target_shift_id" "uuid", "target_movement_type" "text", "target_amount_minor" bigint, "target_reason" "text", "target_idempotency_key" "uuid") RETURNS TABLE("cash_movement_id" "uuid", "created_at" timestamp with time zone, "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.record_cash_movement_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_shift_id,target_movement_type,target_amount_minor,target_reason,target_idempotency_key); end; $account$;

-- Shared canonical implementation from database/migrations/0002_provider_neutral_business_identity.sql.
CREATE OR REPLACE FUNCTION private.queue_receipt_delivery_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_receipt_id" "uuid", "target_delivery_channel" "text", "target_recipient" "text", "target_idempotency_key" "uuid") RETURNS TABLE("delivery_request_id" "uuid", "delivery_status" "text", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
  normalized_channel text;
  normalized_recipient text;
  canonical_payload jsonb;
  existing_actor_employee_id uuid;
  existing_payload jsonb;
  existing_delivery_id uuid;
  existing_status text;
  new_delivery_id uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text||':station-support:'||('receipt-delivery')||':'||target_idempotency_key::text,0));
  if target_organization_id is null or target_receipt_id is null or target_idempotency_key is null
    or (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'receipts.reprint')) then
    raise exception 'Receipt reprint permission is required.' using errcode = '42501';
  end if;
  normalized_channel := upper(trim(coalesce(target_delivery_channel, '')));
  normalized_recipient := lower(trim(coalesce(target_recipient, '')));
  if normalized_channel <> 'EMAIL' or not private.valid_receipt_email(normalized_recipient) then
    raise exception 'Enter a valid email address for this digital receipt.' using errcode = '23514';
  end if;

  actor_employee_id := (target_actor->>'employeeId')::uuid;
  if actor_employee_id is null then
    raise exception 'An active employee record is required.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.receipts receipt
    where receipt.id = target_receipt_id
      and receipt.organization_id = target_organization_id
      and (select private.actor_sale_scope_v1(target_actor,receipt.organization_id, receipt.sale_id))
  ) then
    raise exception 'The receipt was not found in your store scope.' using errcode = '42501';
  end if;

  canonical_payload := jsonb_build_object('delivery_channel', normalized_channel, 'recipient', normalized_recipient, 'receipt_id', target_receipt_id);
  select request.requested_by_employee_id,
    jsonb_build_object('delivery_channel', request.delivery_channel, 'recipient', request.recipient, 'receipt_id', request.receipt_id),
    request.id, request.status
  into existing_actor_employee_id, existing_payload, existing_delivery_id, existing_status
  from public.receipt_delivery_requests request
  where request.organization_id = target_organization_id and request.idempotency_key = target_idempotency_key
  for update;

  if found then
    if existing_actor_employee_id is distinct from actor_employee_id or existing_payload is distinct from canonical_payload then
      raise exception 'This delivery key was already used for a different request.' using errcode = '23505';
    end if;
    return query select existing_delivery_id, existing_status, true;
    return;
  end if;

  insert into public.receipt_delivery_requests (
    organization_id, receipt_id, requested_by_employee_id, idempotency_key, delivery_channel, recipient
  ) values (
    target_organization_id, target_receipt_id, actor_employee_id, target_idempotency_key, normalized_channel, normalized_recipient
  ) returning id into new_delivery_id;
  return query select new_delivery_id, 'QUEUED'::text, false;
end;
$$;
CREATE OR REPLACE FUNCTION "public"."queue_receipt_delivery"("target_organization_id" "uuid", "target_receipt_id" "uuid", "target_delivery_channel" "text", "target_recipient" "text", "target_idempotency_key" "uuid") RETURNS TABLE("delivery_request_id" "uuid", "delivery_status" "text", "was_replayed" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.queue_receipt_delivery_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_receipt_id,target_delivery_channel,target_recipient,target_idempotency_key); end; $account$;

-- Shared canonical implementation from database/migrations/0002_provider_neutral_business_identity.sql.
CREATE OR REPLACE FUNCTION private.get_pos_receipt_detail_pre_tso8_v1_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_receipt_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
  can_access_store_receipts boolean := false;
  receipt_record record;
begin
  if target_organization_id is null or target_receipt_id is null then
    raise exception 'The POS receipt request is invalid.' using errcode = '23514';
  end if;

  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create'))
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'receipts.view')) then
    raise exception 'Receipt permission is required to view POS receipts.' using errcode = '42501';
  end if;

  actor_employee_id := (target_actor->>'employeeId')::uuid;
  if actor_employee_id is null then
    raise exception 'An active employee is required to view POS receipts.' using errcode = '42501';
  end if;

  can_access_store_receipts :=
    (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.refund'))
    or (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'approvals.authorize'));

  select
    receipt.id as receipt_id,
    receipt.receipt_number,
    receipt.issued_at,
    receipt.receipt_layout_snapshot,
    sale.id as sale_id,
    sale.store_id,
    sale.register_id,
    sale.cashier_employee_id,
    sale.customer_id,
    sale.currency_code,
    sale.organization_name_snapshot,
    sale.store_name_snapshot,
    sale.register_name_snapshot,
    sale.cashier_name_snapshot,
    sale.subtotal_minor,
    sale.discount_minor,
    sale.tax_minor,
    sale.total_minor
  into receipt_record
  from public.receipts receipt
  join public.sales sale
    on sale.id = receipt.sale_id
   and sale.organization_id = receipt.organization_id
  where receipt.id = target_receipt_id
    and receipt.organization_id = target_organization_id;

  if receipt_record.receipt_id is null then return null; end if;

  if not exists (
    select 1 from public.employee_stores employee_store
    where employee_store.organization_id = target_organization_id
      and employee_store.employee_id = actor_employee_id
      and employee_store.store_id = receipt_record.store_id
  ) or (receipt_record.cashier_employee_id <> actor_employee_id and not can_access_store_receipts) then
    raise exception 'Receipt access is not permitted for this POS employee.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'receipt', jsonb_build_object(
      'id', receipt_record.receipt_id,
      'number', receipt_record.receipt_number,
      'issuedAt', receipt_record.issued_at,
      'layout', receipt_record.receipt_layout_snapshot
    ),
    'customerEmail', (
      select customer.email from public.customers customer
      where customer.organization_id = target_organization_id
        and customer.id = receipt_record.customer_id
    ),
    'sale', jsonb_build_object(
      'id', receipt_record.sale_id,
      'storeId', receipt_record.store_id,
      'registerId', receipt_record.register_id,
      'currencyCode', receipt_record.currency_code,
      'organizationName', receipt_record.organization_name_snapshot,
      'storeName', receipt_record.store_name_snapshot,
      'registerName', receipt_record.register_name_snapshot,
      'cashierName', receipt_record.cashier_name_snapshot,
      'subtotalMinor', receipt_record.subtotal_minor,
      'discountMinor', receipt_record.discount_minor,
      'taxMinor', receipt_record.tax_minor,
      'totalMinor', receipt_record.total_minor
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', item.id,
        'name', case when item.variant_name_snapshot is null then item.product_name_snapshot else item.product_name_snapshot || ' · ' || item.variant_name_snapshot end,
        'sku', item.sku_snapshot,
        'quantity', item.quantity,
        'unit', item.unit_snapshot,
        'unitPriceMinor', item.unit_price_minor,
        'lineTotalMinor', item.line_total_minor
      ) order by item.created_at)
      from public.sale_items item
      where item.organization_id = target_organization_id and item.sale_id = receipt_record.sale_id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', payment.id,
        'name', payment.payment_method_name_snapshot,
        'type', payment.payment_method_type_snapshot,
        'amountMinor', payment.amount_minor,
        'tenderedMinor', payment.amount_tendered_minor,
        'changeMinor', payment.change_given_minor,
        'referenceNumber', payment.reference_number
      ) order by payment.created_at)
      from public.payments payment
      where payment.organization_id = target_organization_id and payment.sale_id = receipt_record.sale_id
    ), '[]'::jsonb),
    'refunds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', refund.id,
        'number', refund.refund_number,
        'totalMinor', refund.total_minor,
        'completedAt', refund.completed_at,
        'reason', refund.reason,
        'paymentName', refund_payment.payment_method_name_snapshot,
        'paymentReference', refund_payment.reference_number,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', refund_item.id,
            'saleItemId', refund_item.sale_item_id,
            'name', case when refund_item.variant_name_snapshot is null then refund_item.product_name_snapshot else refund_item.product_name_snapshot || ' · ' || refund_item.variant_name_snapshot end,
            'quantity', refund_item.quantity,
            'unit', refund_item.unit_snapshot,
            'lineTotalMinor', refund_item.line_total_minor
          ) order by refund_item.created_at)
          from public.refund_items refund_item
          where refund_item.organization_id = target_organization_id and refund_item.refund_id = refund.id
        ), '[]'::jsonb)
      ) order by refund.completed_at desc)
      from public.refunds refund
      left join public.refund_payments refund_payment
        on refund_payment.organization_id = refund.organization_id
       and refund_payment.refund_id = refund.id
      where refund.organization_id = target_organization_id
        and refund.sale_id = receipt_record.sale_id
        and refund.status = 'completed'
    ), '[]'::jsonb)
  );
end;
$$;
CREATE OR REPLACE FUNCTION private.get_pos_receipt_detail_pre_tso8_v1("target_organization_id" "uuid", "target_receipt_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.get_pos_receipt_detail_pre_tso8_v1_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_receipt_id); end; $account$;

-- Shared canonical implementation from database/migrations/0054_tso_receipt_operator_attribution.sql.
create function private.get_pos_receipt_detail_for_actor_v1(target_actor jsonb,
  target_organization_id uuid,
  target_receipt_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
AS $$
declare
  detail jsonb;
  attribution jsonb;
begin
  detail := private.get_pos_receipt_detail_pre_tso8_v1_for_actor_v1(target_actor,
    target_organization_id, target_receipt_id);
  if detail is null then return null; end if;

  attribution := private.resolve_sale_operator_attribution_v1(
    target_organization_id, (detail #>> '{sale,id}')::uuid);
  if attribution is null then
    attribution := jsonb_build_object(
      'kind', 'LEGACY_UNATTRIBUTED', 'integrity', 'BROKEN',
      'operatorSessionId', null, 'employeeId', null,
      'label', coalesce(detail #>> '{sale,cashierName}',
        'Unattributed legacy activity'));
  end if;

  detail := jsonb_set(detail, '{sale,operator}', attribution, true);
  return jsonb_set(detail, '{sale,cashierName}',
    to_jsonb(attribution ->> 'label'), true);
end;
$$;
CREATE OR REPLACE FUNCTION public.get_pos_receipt_detail(
  target_organization_id uuid,
  target_receipt_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
AS $account$ begin return private.get_pos_receipt_detail_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_receipt_id); end; $account$;

-- Shared canonical implementation from database/migrations/0002_provider_neutral_business_identity.sql.
CREATE OR REPLACE FUNCTION private.get_pos_receipt_history_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_query" "text" DEFAULT NULL::"text", "target_before_receipt_number" bigint DEFAULT NULL::bigint, "target_limit" integer DEFAULT 25) RETURNS TABLE("receipt_id" "uuid", "sale_id" "uuid", "receipt_number" bigint, "issued_at" timestamp with time zone, "store_id" "uuid", "register_id" "uuid", "store_name" "text", "register_name" "text", "cashier_name" "text", "total_minor" bigint, "currency_code" "text", "refund_total_minor" bigint, "refund_count" bigint, "has_refundable_quantity" boolean, "payment_methods" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  actor_employee_id uuid;
  normalized_query text := nullif(btrim(target_query), '');
  normalized_receipt_query text;
  receipt_query_is_numeric boolean := false;
  can_access_store_receipts boolean := false;
begin
  if target_organization_id is null
    or target_limit is null
    or target_limit not between 1 and 50
    or (target_before_receipt_number is not null and target_before_receipt_number < 1)
    or (normalized_query is not null and char_length(normalized_query) > 100) then
    raise exception 'The POS receipt request is invalid.' using errcode = '23514';
  end if;

  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.create'))
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'receipts.view')) then
    raise exception 'Receipt permission is required to view POS receipts.' using errcode = '42501';
  end if;

  actor_employee_id := (target_actor->>'employeeId')::uuid;
  if actor_employee_id is null then
    raise exception 'An active employee is required to view POS receipts.' using errcode = '42501';
  end if;

  can_access_store_receipts :=
    (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'sales.refund'))
    or (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'approvals.authorize'));

  if normalized_query ~ '^#?[0-9]+$' then
    receipt_query_is_numeric := true;
    normalized_receipt_query := ltrim(regexp_replace(normalized_query, '^#', ''), '0');
    if normalized_receipt_query = '' then normalized_receipt_query := '0'; end if;
  end if;

  return query
  select
    receipt.id,
    sale.id,
    receipt.receipt_number,
    receipt.issued_at,
    sale.store_id,
    sale.register_id,
    sale.store_name_snapshot,
    sale.register_name_snapshot,
    sale.cashier_name_snapshot,
    sale.total_minor,
    sale.currency_code,
    refund_summary.total_minor,
    refund_summary.refund_count,
    quantity_summary.has_refundable_quantity,
    payment_summary.methods
  from public.receipts receipt
  join public.sales sale
    on sale.id = receipt.sale_id
   and sale.organization_id = receipt.organization_id
  left join lateral (
    select
      coalesce(sum(refund.total_minor), 0)::bigint as total_minor,
      count(refund.id)::bigint as refund_count
    from public.refunds refund
    where refund.organization_id = target_organization_id
      and refund.sale_id = sale.id
      and refund.status = 'completed'
  ) refund_summary on true
  left join lateral (
    select coalesce(bool_or(
      sale_item.quantity > coalesce(refund_quantity.total_quantity, 0)
    ), false) as has_refundable_quantity
    from public.sale_items sale_item
    left join lateral (
      select coalesce(sum(refund_item.quantity), 0)::integer as total_quantity
      from public.refund_items refund_item
      join public.refunds refund
        on refund.id = refund_item.refund_id
       and refund.organization_id = refund_item.organization_id
       and refund.status = 'completed'
      where refund_item.organization_id = target_organization_id
        and refund.sale_id = sale.id
        and refund_item.sale_item_id = sale_item.id
    ) refund_quantity on true
    where sale_item.organization_id = target_organization_id
      and sale_item.sale_id = sale.id
  ) quantity_summary on true
  left join lateral (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', payment.payment_method_name_snapshot,
      'type', payment.payment_method_type_snapshot
    ) order by payment.created_at), '[]'::jsonb) as methods
    from public.payments payment
    where payment.organization_id = target_organization_id
      and payment.sale_id = sale.id
  ) payment_summary on true
  where receipt.organization_id = target_organization_id
 and (target_actor->>'kind'='HUMAN_ACCOUNT' or (sale.store_id=(target_actor->>'storeId')::uuid and sale.register_id=(target_actor->>'registerId')::uuid))
    and exists (
      select 1
      from public.employee_stores employee_store
      where employee_store.organization_id = target_organization_id
        and employee_store.employee_id = actor_employee_id
        and employee_store.store_id = sale.store_id
    )
    and (sale.cashier_employee_id = actor_employee_id or can_access_store_receipts)
    and (target_before_receipt_number is null or receipt.receipt_number < target_before_receipt_number)
    and (
      normalized_query is null
      or (
        receipt_query_is_numeric
        and ltrim(receipt.receipt_number::text, '0') = normalized_receipt_query
      )
      or (
        not receipt_query_is_numeric
        and (
          sale.store_name_snapshot ilike '%' || normalized_query || '%'
          or sale.register_name_snapshot ilike '%' || normalized_query || '%'
          or sale.cashier_name_snapshot ilike '%' || normalized_query || '%'
        )
      )
    )
  -- Receipt number is the cursor, so it must remain the leading sort key.
  order by receipt.receipt_number desc, receipt.issued_at desc
  limit target_limit;
end;
$_$;
CREATE OR REPLACE FUNCTION "public"."get_pos_receipt_history"("target_organization_id" "uuid", "target_query" "text" DEFAULT NULL::"text", "target_before_receipt_number" bigint DEFAULT NULL::bigint, "target_limit" integer DEFAULT 25) RETURNS TABLE("receipt_id" "uuid", "sale_id" "uuid", "receipt_number" bigint, "issued_at" timestamp with time zone, "store_id" "uuid", "register_id" "uuid", "store_name" "text", "register_name" "text", "cashier_name" "text", "total_minor" bigint, "currency_code" "text", "refund_total_minor" bigint, "refund_count" bigint, "has_refundable_quantity" boolean, "payment_methods" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.get_pos_receipt_history_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_query,target_before_receipt_number,target_limit); end; $account$;

-- Shared canonical implementation from database/baseline/0001_tindio_baseline.sql.
CREATE OR REPLACE FUNCTION private.receive_inventory_transfer_core_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_stock_transfer_id" "uuid", "target_lines" "jsonb", "target_note" "text", "target_operation_id" "uuid", "allow_request_transfer" boolean) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_id uuid; command_payload jsonb; existing_operation private.stock_transfer_operations%rowtype;
  existing_receipt public.stock_transfer_receipts%rowtype; from_status text; has_shortage boolean;
  line jsonb; normalized_lines jsonb; normalized_note text := nullif(btrim(target_note), '');
  receipt_id uuid; receipt_number bigint; received_now numeric(14,3); remaining numeric(14,3);
  short_now numeric(14,3); to_status text; total_remaining numeric(14,3);
  transfer public.stock_transfers%rowtype; transfer_line public.stock_transfer_lines%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text||':station-support:'||(case when allow_request_transfer then 'stock-request-receive' else 'transfer-receive' end)||':'||target_operation_id::text,0));
  if target_operation_id is null then raise exception 'A stable transfer-receipt operation ID is required.' using errcode = '23514'; end if;
  if target_note is not null and char_length(btrim(target_note)) > 500 then raise exception 'The transfer receipt note is too long.' using errcode = '23514'; end if;
  normalized_lines := private.normalize_inventory_transfer_receipt_lines(target_lines);
  command_payload := jsonb_build_object('stock_transfer_id', target_stock_transfer_id, 'note', normalized_note, 'lines', normalized_lines);
  select * into transfer from public.stock_transfers item where item.organization_id = target_organization_id and item.id = target_stock_transfer_id;
  if transfer.id is null or (transfer.stock_request_id is not null) <> allow_request_transfer then
    raise exception 'Choose a transfer in the expected workflow.' using errcode = '23514';
  end if;
  actor_id := private.inventory_actor_for_actor_v1(target_actor,target_organization_id, transfer.destination_store_id);
  if actor_id is null then raise exception 'An active employee assigned to the destination store is required.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_organization_id::text || ':' || target_operation_id::text, 0));
  select * into existing_operation from private.stock_transfer_operations operation
   where operation.organization_id = target_organization_id and operation.operation_id = target_operation_id for update;
  if found then
    if existing_operation.command = 'receive' and existing_operation.normalized_payload = command_payload then return existing_operation.result_id; end if;
    raise exception 'This operation ID is already assigned to a different transfer command.' using errcode = '23505';
  end if;
  select * into existing_receipt from public.stock_transfer_receipts receipt
   where receipt.organization_id = target_organization_id and receipt.operation_id = target_operation_id for update;
  if found then
    if existing_receipt.stock_transfer_id = transfer.id and existing_receipt.destination_store_id = transfer.destination_store_id
      and existing_receipt.received_by_employee_id = actor_id and existing_receipt.note is not distinct from normalized_note
      and existing_receipt.operation_payload = normalized_lines then return existing_receipt.id; end if;
    raise exception 'This operation ID is already assigned to a different transfer receipt.' using errcode = '23505';
  end if;
  select * into transfer from public.stock_transfers item
   where item.organization_id = target_organization_id and item.id = target_stock_transfer_id for update;
  if transfer.status not in ('dispatched', 'partially_received') then raise exception 'This transfer is not available for receiving.' using errcode = '23514'; end if;
  from_status := transfer.status;
  receipt_number := nextval('private.tindio_stock_transfer_receipt_number_sequence'::regclass);
  insert into public.stock_transfer_receipts (organization_id, receipt_number, operation_id, operation_payload,
    stock_transfer_id, destination_store_id, received_by_employee_id, note)
  values (target_organization_id, receipt_number, target_operation_id, normalized_lines,
    transfer.id, transfer.destination_store_id, actor_id, normalized_note) returning id into receipt_id;
  for line in select value from jsonb_array_elements(normalized_lines) order by value ->> 'stock_transfer_line_id'
  loop
    select * into transfer_line from public.stock_transfer_lines item
     where item.id = (line ->> 'stock_transfer_line_id')::uuid and item.stock_transfer_id = transfer.id
       and item.organization_id = target_organization_id
       and ((allow_request_transfer and item.stock_request_line_id is not null) or (not allow_request_transfer and item.stock_request_line_id is null)) for update;
    if transfer_line.id is null then raise exception 'A receipt line does not belong to this transfer workflow.' using errcode = '23514'; end if;
    received_now := coalesce(line ->> 'received_quantity', line ->> 'quantity')::numeric(14,3);
    short_now := coalesce(line ->> 'short_quantity', '0')::numeric(14,3);
    remaining := transfer_line.quantity - transfer_line.received_quantity - transfer_line.short_quantity;
    if received_now + short_now > remaining then raise exception 'Received and short quantities cannot exceed the remaining dispatched quantity.' using errcode = '23514'; end if;
    if received_now > 0 then
      insert into public.stock_transfer_receipt_lines (organization_id, stock_transfer_receipt_id, stock_transfer_line_id, quantity_received)
      values (target_organization_id, receipt_id, transfer_line.id, received_now);
      perform private.apply_inventory_change_v2(target_organization_id, transfer.destination_store_id,
        transfer_line.product_id, transfer_line.variant_id, received_now, 'TRANSFER_IN', actor_id,
        format('Transfer TR-%s receipt %s', lpad(transfer.transfer_number::text, 6, '0'), lpad(receipt_number::text, 6, '0')),
        'stock_transfer_receipt', receipt_id, transfer_line.unit_cost_minor);
    end if;
    update public.stock_transfer_lines set received_quantity = received_quantity + received_now,
      short_quantity = short_quantity + short_now where id = transfer_line.id;
  end loop;
  select coalesce(sum(quantity - received_quantity - short_quantity), 0) into total_remaining
    from public.stock_transfer_lines where stock_transfer_id = transfer.id;
  select exists(select 1 from public.stock_transfer_lines where stock_transfer_id = transfer.id and short_quantity > 0) into has_shortage;
  to_status := case when total_remaining = 0 then 'received' else 'partially_received' end;
  update public.stock_transfers set status = to_status, received_by_employee_id = actor_id, received_at = now(),
    completed_at = case when total_remaining = 0 then now() else completed_at end where id = transfer.id;
  insert into private.stock_transfer_operations (organization_id, stock_transfer_id, operation_id, command,
    normalized_payload, from_status, to_status, actor_employee_id, result_id, note)
  values (target_organization_id, transfer.id, target_operation_id, 'receive', command_payload,
    from_status, to_status, actor_id, receipt_id, normalized_note);
  perform private.write_audit_log(target_organization_id,
    case when total_remaining = 0 then 'STOCK_TRANSFER_RECEIVED' else 'STOCK_TRANSFER_PARTIALLY_RECEIVED' end,
    'inventory.transfer.receive', actor_id, null, transfer.destination_store_id, null, null, null, normalized_note,
    jsonb_build_object('stock_transfer_id', transfer.id, 'transfer_number', transfer.transfer_number,
      'receipt_id', receipt_id, 'receipt_number', receipt_number, 'operation_id', target_operation_id,
      'remaining_quantity', total_remaining, 'has_discrepancy', has_shortage, 'receipt_lines', normalized_lines));
  return receipt_id;
end;
$$;
CREATE OR REPLACE FUNCTION "private"."receive_inventory_transfer_core"("target_organization_id" "uuid", "target_stock_transfer_id" "uuid", "target_lines" "jsonb", "target_note" "text", "target_operation_id" "uuid", "allow_request_transfer" boolean) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.receive_inventory_transfer_core_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_stock_transfer_id,target_lines,target_note,target_operation_id,allow_request_transfer); end; $account$;

-- Shared canonical implementation from database/migrations/0002_provider_neutral_business_identity.sql.
CREATE OR REPLACE FUNCTION private.receive_inventory_transfer_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_stock_transfer_id" "uuid", "target_lines" "jsonb", "target_note" "text", "target_operation_id" "uuid", "allow_legacy_in_transit" boolean) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare transfer public.stock_transfers%rowtype;
begin
  select * into transfer from public.stock_transfers where organization_id = target_organization_id and id = target_stock_transfer_id;
  if transfer.id is null then raise exception 'Choose a canonical direct transfer in this organization.' using errcode = '23514'; end if;
  if transfer.stock_request_id is not null then raise exception 'Receive replenishment transfers from the stock request workflow so shortages stay traceable.' using errcode = '23514'; end if;
  if (select (target_actor->>'employeeId')::uuid) is null or not (select private.actor_inventory_capability_v1(target_actor,target_organization_id, 'inventory.transfer.receive')) then
    raise exception 'Transfer receive permission is required.' using errcode = '42501';
  end if;
  return private.receive_inventory_transfer_core_for_actor_v1(target_actor,target_organization_id, target_stock_transfer_id, target_lines, target_note, target_operation_id, false);
end;
$$;
CREATE OR REPLACE FUNCTION "private"."receive_inventory_transfer"("target_organization_id" "uuid", "target_stock_transfer_id" "uuid", "target_lines" "jsonb", "target_note" "text", "target_operation_id" "uuid", "allow_legacy_in_transit" boolean) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.receive_inventory_transfer_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_stock_transfer_id,target_lines,target_note,target_operation_id,allow_legacy_in_transit); end; $account$;

-- Shared canonical implementation from database/baseline/0001_tindio_baseline.sql.
CREATE OR REPLACE FUNCTION private.receive_stock_transfer_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_stock_transfer_id" "uuid", "target_lines" "jsonb", "target_note" "text", "target_operation_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.receive_inventory_transfer_for_actor_v1(target_actor,
    target_organization_id,
    target_stock_transfer_id,
    target_lines,
    target_note,
    target_operation_id,
    true
  );
$$;
CREATE OR REPLACE FUNCTION "private"."receive_stock_transfer"("target_organization_id" "uuid", "target_stock_transfer_id" "uuid", "target_lines" "jsonb", "target_note" "text", "target_operation_id" "uuid") RETURNS "uuid"
    LANGUAGE plpgsql SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.receive_stock_transfer_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_stock_transfer_id,target_lines,target_note,target_operation_id); end; $account$;

-- Shared canonical implementation from database/migrations/0002_provider_neutral_business_identity.sql.
CREATE OR REPLACE FUNCTION private.receive_stock_request_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_stock_request_id" "uuid", "target_lines" "jsonb", "target_note" "text", "target_operation_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  request_row public.stock_requests%rowtype; transfer_row public.stock_transfers%rowtype;
  existing_receipt public.stock_transfer_receipts%rowtype; transfer_line public.stock_transfer_lines%rowtype;
  request_line public.stock_request_lines%rowtype; actor_id uuid; receipt_id uuid; line jsonb;
  received_now numeric(14,3); short_now numeric(14,3); total_remaining numeric(14,3); has_shortage boolean;
  normalized_note text := nullif(btrim(target_note), ''); normalized_lines jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text||':station-support:'||('stock-request-receive')||':'||target_operation_id::text,0));
  if (select (target_actor->>'employeeId')::uuid) is null or not (select private.actor_inventory_capability_v1(target_actor,target_organization_id, 'inventory.transfer.receive')) then
    raise exception 'Transfer receive permission is required.' using errcode = '42501';
  end if;
  if target_operation_id is null then raise exception 'A stable transfer-receipt operation ID is required.' using errcode = '23514'; end if;
  normalized_lines := private.normalize_inventory_transfer_receipt_lines(target_lines);
  select * into request_row from public.stock_requests item
   where item.id = target_stock_request_id and item.organization_id = target_organization_id for update;
  if request_row.id is null then raise exception 'Choose a stock request in this organization.' using errcode = '23514'; end if;
  actor_id := private.inventory_actor_for_actor_v1(target_actor,target_organization_id, request_row.requesting_store_id);
  if actor_id is null then raise exception 'An assigned employee is required for the requesting store.' using errcode = '42501'; end if;
  select * into transfer_row from public.stock_transfers transfer
   where transfer.organization_id = target_organization_id and transfer.stock_request_id = request_row.id for update;
  if transfer_row.id is null then raise exception 'The dispatched stock transfer is unavailable.' using errcode = '23514'; end if;
  select * into existing_receipt from public.stock_transfer_receipts receipt
   where receipt.organization_id = target_organization_id and receipt.operation_id = target_operation_id for update;
  if found then
    if existing_receipt.stock_transfer_id = transfer_row.id and existing_receipt.destination_store_id = request_row.requesting_store_id
      and existing_receipt.received_by_employee_id = actor_id and existing_receipt.note is not distinct from normalized_note
      and existing_receipt.operation_payload = normalized_lines then return request_row.id; end if;
    raise exception 'This operation ID is already assigned to a different transfer receipt.' using errcode = '23505';
  end if;
  if request_row.status not in ('dispatched', 'partially_received') or transfer_row.status not in ('dispatched', 'partially_received') then
    raise exception 'This request is not available for receiving.' using errcode = '23514';
  end if;
  receipt_id := private.receive_inventory_transfer_core_for_actor_v1(target_actor,target_organization_id, transfer_row.id, target_lines, target_note, target_operation_id, true);
  for line in select value from jsonb_array_elements(target_lines)
  loop
    select * into transfer_line from public.stock_transfer_lines item where item.id = (line ->> 'stock_transfer_line_id')::uuid
      and item.stock_transfer_id = transfer_row.id and item.organization_id = target_organization_id and item.stock_request_line_id is not null;
    select * into request_line from public.stock_request_lines item where item.id = transfer_line.stock_request_line_id
      and item.stock_request_id = request_row.id and item.organization_id = target_organization_id for update;
    received_now := (line ->> 'received_quantity')::numeric(14,3); short_now := (line ->> 'short_quantity')::numeric(14,3);
    update public.stock_request_lines set received_quantity = received_quantity + received_now,
      short_quantity = short_quantity + short_now where id = request_line.id;
    if short_now > 0 then
      if char_length(btrim(coalesce(line ->> 'discrepancy_note', ''))) not between 2 and 500 then raise exception 'A shortage requires a discrepancy note.' using errcode = '23514'; end if;
      insert into public.stock_request_discrepancies (organization_id, stock_request_id, stock_request_line_id,
        stock_transfer_line_id, short_quantity, note, reported_by_employee_id)
      values (target_organization_id, request_row.id, request_line.id, transfer_line.id, short_now,
        btrim(line ->> 'discrepancy_note'), actor_id);
    end if;
  end loop;
  select coalesce(sum(quantity - received_quantity - short_quantity), 0) into total_remaining
    from public.stock_transfer_lines where stock_transfer_id = transfer_row.id;
  select exists(select 1 from public.stock_transfer_lines where stock_transfer_id = transfer_row.id and short_quantity > 0) into has_shortage;
  update public.stock_requests set status = case when total_remaining > 0 then 'partially_received'
      when has_shortage then 'received_with_discrepancy' else 'received' end,
    received_by_employee_id = actor_id, received_at = case when total_remaining = 0 then now() else received_at end
   where id = request_row.id;
  perform private.write_audit_log(target_organization_id,
    case when total_remaining = 0 then 'STOCK_REQUEST_RECEIVED' else 'STOCK_REQUEST_PARTIALLY_RECEIVED' end,
    'inventory.transfer.receive', actor_id, null, request_row.requesting_store_id, null, null, null, normalized_note,
    jsonb_build_object('stock_request_id', request_row.id, 'request_number', request_row.request_number,
      'stock_transfer_id', transfer_row.id, 'receipt_id', receipt_id, 'remaining_quantity', total_remaining,
      'has_discrepancy', has_shortage));
  return request_row.id;
end;
$$;
CREATE OR REPLACE FUNCTION "private"."receive_stock_request"("target_organization_id" "uuid", "target_stock_request_id" "uuid", "target_lines" "jsonb", "target_note" "text", "target_operation_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.receive_stock_request_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_stock_request_id,target_lines,target_note,target_operation_id); end; $account$;

-- Shared canonical implementation from database/migrations/0002_provider_neutral_business_identity.sql.
CREATE OR REPLACE FUNCTION private.get_pos_incoming_stock_transfers_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid") RETURNS TABLE("transfer_id" "uuid", "transfer_number" bigint, "stock_request_id" "uuid", "source_store_id" "uuid", "source_store_name" "text", "destination_store_id" "uuid", "destination_store_name" "text", "status" "text", "note" "text", "lines" "jsonb")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select transfer.id, transfer.transfer_number, transfer.stock_request_id, transfer.source_store_id, source_store.name,
    transfer.destination_store_id, destination_store.name, transfer.status, transfer.note,
    coalesce(jsonb_agg(jsonb_build_object('id', transfer_line.id,
      'label', product.name || coalesce(' / ' || variant.name, ''), 'unit', product.unit,
      'quantity', transfer_line.quantity, 'received_quantity', transfer_line.received_quantity,
      'short_quantity', transfer_line.short_quantity) order by product.name, variant.name nulls first)
      filter (where transfer_line.quantity > transfer_line.received_quantity + transfer_line.short_quantity), '[]'::jsonb)
  from public.stock_transfers transfer
  join public.stores source_store on source_store.id = transfer.source_store_id and source_store.organization_id = transfer.organization_id
  join public.stores destination_store on destination_store.id = transfer.destination_store_id and destination_store.organization_id = transfer.organization_id
  join public.stock_transfer_lines transfer_line on transfer_line.stock_transfer_id = transfer.id and transfer_line.organization_id = transfer.organization_id
  join public.products product on product.id = transfer_line.product_id and product.organization_id = transfer_line.organization_id
  left join public.product_variants variant on variant.id = transfer_line.variant_id and variant.product_id = transfer_line.product_id
    and variant.organization_id = transfer_line.organization_id
  where (select (target_actor->>'employeeId')::uuid) is not null
    and exists (select 1 from public.organizations organization where organization.id = target_organization_id and organization.status = 'active')
    and (select private.actor_inventory_capability_v1(target_actor,target_organization_id, 'inventory.transfer.receive'))
    and exists (select 1 from public.organization_features feature where feature.organization_id = target_organization_id
      and feature.feature_key in ('inventory', 'transfers') and feature.is_enabled group by feature.organization_id having count(*) = 2)
    and transfer.organization_id = target_organization_id
    and transfer.status in ('dispatched', 'partially_received')
    and (select private.actor_store_scope_v1(target_actor,target_organization_id, transfer.destination_store_id))
  group by transfer.id, transfer.transfer_number, transfer.stock_request_id, transfer.source_store_id, source_store.name,
    transfer.destination_store_id, destination_store.name, transfer.status, transfer.note
  having bool_or(transfer_line.quantity > transfer_line.received_quantity + transfer_line.short_quantity)
  order by transfer.transfer_number desc;
$$;
CREATE OR REPLACE FUNCTION "public"."get_pos_incoming_stock_transfers"("target_organization_id" "uuid") RETURNS TABLE("transfer_id" "uuid", "transfer_number" bigint, "stock_request_id" "uuid", "source_store_id" "uuid", "source_store_name" "text", "destination_store_id" "uuid", "destination_store_name" "text", "status" "text", "note" "text", "lines" "jsonb")
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.get_pos_incoming_stock_transfers_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id); end; $account$;

-- Shared canonical implementation from database/baseline/0001_tindio_baseline.sql.
CREATE OR REPLACE FUNCTION private.inventory_actor_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select employee.id

  from public.employees employee

  where employee.organization_id =
      target_organization_id

    and employee.id = (target_actor->>'employeeId')::uuid

    and employee.status =
      'active'

    and (
      select private.actor_store_scope_v1(target_actor,
        target_organization_id,
        target_store_id
      )
    )

  order by employee.created_at

  limit 1;
$$;
CREATE OR REPLACE FUNCTION "private"."inventory_actor"("target_organization_id" "uuid", "target_store_id" "uuid") RETURNS "uuid"
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.inventory_actor_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id); end; $account$;

-- Shared canonical implementation from database/migrations/0002_provider_neutral_business_identity.sql.
CREATE OR REPLACE FUNCTION private.require_attendance_terminal_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_employee_id uuid;
begin
  if (select (target_actor->>'employeeId')::uuid) is null
    or not (select private.actor_pos_has_permission_v1(target_actor,target_organization_id, 'attendance.use')) then
    raise exception 'Attendance access is required.' using errcode = '42501';
  end if;

  if target_store_id is null
    or not (select private.actor_store_scope_v1(target_actor,target_organization_id, target_store_id))
    or not exists (
      select 1 from public.stores store
      where store.id = target_store_id
        and store.organization_id = target_organization_id
        and store.is_active
    ) then
    raise exception 'Choose an assigned active store for attendance.' using errcode = '42501';
  end if;

  actor_employee_id := (target_actor->>'employeeId')::uuid;
  if actor_employee_id is null then
    raise exception 'An active terminal employee is required.' using errcode = '42501';
  end if;
  return actor_employee_id;
end;
$$;
CREATE OR REPLACE FUNCTION "private"."require_attendance_terminal"("target_organization_id" "uuid", "target_store_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return private.require_attendance_terminal_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id); end; $account$;

-- Shared canonical implementation from database/baseline/0001_tindio_baseline.sql.
CREATE OR REPLACE FUNCTION private.get_attendance_employees_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid") RETURNS TABLE("employee_id" "uuid", "employee_number" "text", "employee_name" "text", "pin_is_set" boolean, "entry_id" "uuid", "entry_store_id" "uuid", "entry_store_name" "text", "clocked_in_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_attendance_terminal_for_actor_v1(target_actor,target_organization_id, target_store_id);

  return query
  select employee.id,
         employee.employee_number,
         coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number),
         credential.employee_id is not null,
         entry.id,
         entry.store_id,
         entry_store.name,
         entry.clocked_in_at
  from public.employees employee
  join public.profiles profile on profile.id = employee.profile_id
  join public.employee_stores assignment
    on assignment.organization_id = employee.organization_id
   and assignment.employee_id = employee.id
   and assignment.store_id = target_store_id
  left join private.employee_pin_credentials credential on credential.employee_id = employee.id
  left join public.time_clock_entries entry
    on entry.organization_id = employee.organization_id
   and entry.employee_id = employee.id
   and entry.clocked_out_at is null
  left join public.stores entry_store
    on entry_store.id = entry.store_id
   and entry_store.organization_id = entry.organization_id
  where employee.organization_id = target_organization_id
    and employee.status = 'active'
    and private.employee_has_permission(target_organization_id, employee.id, 'attendance.use')
  order by lower(coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number));
end;
$$;
CREATE OR REPLACE FUNCTION "private"."get_attendance_employees"("target_organization_id" "uuid", "target_store_id" "uuid") RETURNS TABLE("employee_id" "uuid", "employee_number" "text", "employee_name" "text", "pin_is_set" boolean, "entry_id" "uuid", "entry_store_id" "uuid", "entry_store_name" "text", "clocked_in_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.get_attendance_employees_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id); end; $account$;

-- Shared canonical implementation from database/baseline/0001_tindio_baseline.sql.
CREATE OR REPLACE FUNCTION private.clock_in_employee_with_pin_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_store_id" "uuid", "target_employee_id" "uuid", "target_pin" "text", "target_request_id" "uuid") RETURNS TABLE("result_code" "text", "message" "text", "entry_id" "uuid", "employee_id" "uuid", "employee_name" "text", "store_id" "uuid", "store_name" "text", "clocked_in_at" timestamp with time zone, "clocked_out_at" timestamp with time zone, "was_replayed" boolean, "shift_id" "uuid", "register_id" "uuid", "register_name" "text", "shift_opened_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_id uuid;
  verification_result text;
  selected_employee public.employees%rowtype;
  selected_name text;
  selected_store_name text;
  selected_entry public.time_clock_entries%rowtype;
begin
  if target_employee_id is null or target_request_id is null then
    raise exception 'Choose an employee and submit a valid attendance request.' using errcode = '23514';
  end if;
  actor_id := private.require_attendance_terminal_for_actor_v1(target_actor,target_organization_id, target_store_id);

  select employee.* into selected_employee
  from public.employees employee
  join public.profiles profile on profile.id = employee.profile_id
  where employee.id = target_employee_id
    and employee.organization_id = target_organization_id
  for update of employee;

  select coalesce(nullif(profile.full_name, ''), profile.email, selected_employee.employee_number)
  into selected_name
  from public.profiles profile
  where profile.id = selected_employee.profile_id;

  select store.name into selected_store_name
  from public.stores store
  where store.id = target_store_id and store.organization_id = target_organization_id;

  select entry.* into selected_entry
  from public.time_clock_entries entry
  where entry.organization_id = target_organization_id
    and entry.clock_in_request_id = target_request_id;

  if selected_entry.id is not null then
    if selected_entry.employee_id is distinct from target_employee_id
      or selected_entry.store_id is distinct from target_store_id then
      raise exception 'This attendance request was already used for a different employee.' using errcode = '23505';
    end if;
    return query select 'CLOCKED_IN', 'This employee is already clocked in.', selected_entry.id,
      target_employee_id, selected_name, selected_entry.store_id, selected_store_name,
      selected_entry.clocked_in_at, selected_entry.clocked_out_at, true,
      null::uuid, null::uuid, null::text, null::timestamptz;
    return;
  end if;

  verification_result := private.verify_attendance_employee_pin(
    target_organization_id, target_store_id, target_employee_id, target_pin, actor_id
  );
  if verification_result <> 'VERIFIED' then
    return query select verification_result,
      case verification_result
        when 'INVALID_PIN' then 'Incorrect employee PIN.'
        when 'PIN_LOCKED' then 'This employee PIN is temporarily locked. Try again later.'
        when 'PIN_NOT_SET' then 'This employee needs a PIN before using attendance.'
        when 'EMPLOYEE_INACTIVE' then 'This employee is no longer active.'
        when 'STORE_NOT_ALLOWED' then 'This employee is not assigned to this store.'
        when 'ATTENDANCE_NOT_ALLOWED' then 'This employee does not have attendance access.'
        else 'This employee is unavailable for attendance.'
      end,
      null::uuid, target_employee_id, selected_name, target_store_id, selected_store_name,
      null::timestamptz, null::timestamptz, false,
      null::uuid, null::uuid, null::text, null::timestamptz;
    return;
  end if;

  select entry.* into selected_entry
  from public.time_clock_entries entry
  where entry.organization_id = target_organization_id
    and entry.employee_id = target_employee_id
    and entry.clocked_out_at is null
  for update;

  if selected_entry.id is not null then
    if selected_entry.store_id is distinct from target_store_id then
      return query select 'ALREADY_CLOCKED_IN', 'Clock out from the current store before clocking in elsewhere.',
        selected_entry.id, target_employee_id, selected_name, selected_entry.store_id,
        (select store.name from public.stores store where store.id = selected_entry.store_id),
        selected_entry.clocked_in_at, null::timestamptz, true,
        null::uuid, null::uuid, null::text, null::timestamptz;
      return;
    end if;
    return query select 'CLOCKED_IN', 'This employee is already clocked in.', selected_entry.id,
      target_employee_id, selected_name, selected_entry.store_id, selected_store_name,
      selected_entry.clocked_in_at, null::timestamptz, true,
      null::uuid, null::uuid, null::text, null::timestamptz;
    return;
  end if;

  insert into public.time_clock_entries (
    organization_id, employee_id, store_id, clock_in_verification_method,
    clock_in_request_id, clocked_in_by_employee_id
  ) values (
    target_organization_id, target_employee_id, target_store_id, 'employee_pin',
    target_request_id, actor_id
  ) returning * into selected_entry;

  perform private.write_audit_log(
    target_organization_id, 'EMPLOYEE_CLOCKED_IN', 'attendance.use', actor_id,
    target_employee_id, target_store_id, null, null, null, null,
    jsonb_build_object('attendance_id', selected_entry.id, 'verification_method', 'employee_pin')
  );

  return query select 'CLOCKED_IN', 'Employee clocked in.', selected_entry.id,
    target_employee_id, selected_name, target_store_id, selected_store_name,
    selected_entry.clocked_in_at, null::timestamptz, false,
    null::uuid, null::uuid, null::text, null::timestamptz;
end;
$$;
CREATE OR REPLACE FUNCTION "private"."clock_in_employee_with_pin"("target_organization_id" "uuid", "target_store_id" "uuid", "target_employee_id" "uuid", "target_pin" "text", "target_request_id" "uuid") RETURNS TABLE("result_code" "text", "message" "text", "entry_id" "uuid", "employee_id" "uuid", "employee_name" "text", "store_id" "uuid", "store_name" "text", "clocked_in_at" timestamp with time zone, "clocked_out_at" timestamp with time zone, "was_replayed" boolean, "shift_id" "uuid", "register_id" "uuid", "register_name" "text", "shift_opened_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.clock_in_employee_with_pin_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_store_id,target_employee_id,target_pin,target_request_id); end; $account$;

-- Shared canonical implementation from database/baseline/0001_tindio_baseline.sql.
CREATE OR REPLACE FUNCTION private.clock_out_employee_with_pin_for_actor_v1(target_actor jsonb,"target_organization_id" "uuid", "target_employee_id" "uuid", "target_pin" "text", "target_request_id" "uuid") RETURNS TABLE("result_code" "text", "message" "text", "entry_id" "uuid", "employee_id" "uuid", "employee_name" "text", "store_id" "uuid", "store_name" "text", "clocked_in_at" timestamp with time zone, "clocked_out_at" timestamp with time zone, "was_replayed" boolean, "shift_id" "uuid", "register_id" "uuid", "register_name" "text", "shift_opened_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  actor_id uuid;
  verification_result text;
  selected_name text;
  selected_entry public.time_clock_entries%rowtype;
  open_shift public.shifts%rowtype;
  selected_store_name text;
  selected_register_name text;
begin
  if target_employee_id is null or target_request_id is null then
    raise exception 'Choose an employee and submit a valid attendance request.' using errcode = '23514';
  end if;

  select entry.* into selected_entry
  from public.time_clock_entries entry
  where entry.organization_id = target_organization_id
    and entry.clock_out_request_id = target_request_id;

  if selected_entry.id is not null then
    if selected_entry.employee_id is distinct from target_employee_id then
      raise exception 'This attendance request was already used for a different employee.' using errcode = '23505';
    end if;
    perform private.require_attendance_terminal_for_actor_v1(target_actor,target_organization_id, selected_entry.store_id);
    select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number), store.name
      into selected_name, selected_store_name
    from public.employees employee
    join public.profiles profile on profile.id = employee.profile_id
    join public.stores store on store.id = selected_entry.store_id
    where employee.id = target_employee_id and employee.organization_id = target_organization_id;
    return query select 'CLOCKED_OUT', 'This employee is already clocked out.', selected_entry.id,
      target_employee_id, selected_name, selected_entry.store_id, selected_store_name,
      selected_entry.clocked_in_at, selected_entry.clocked_out_at, true,
      null::uuid, null::uuid, null::text, null::timestamptz;
    return;
  end if;

  select entry.* into selected_entry
  from public.time_clock_entries entry
  where entry.organization_id = target_organization_id
    and entry.employee_id = target_employee_id
    and entry.clocked_out_at is null
  for update;

  if selected_entry.id is null then
    raise exception 'There is no open attendance entry to close.' using errcode = 'P0002';
  end if;
  actor_id := private.require_attendance_terminal_for_actor_v1(target_actor,target_organization_id, selected_entry.store_id);

  select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number), store.name
  into selected_name, selected_store_name
  from public.employees employee
  join public.profiles profile on profile.id = employee.profile_id
  join public.stores store
    on store.id = selected_entry.store_id and store.organization_id = employee.organization_id
  where employee.id = target_employee_id and employee.organization_id = target_organization_id;

  verification_result := private.verify_attendance_employee_pin(
    target_organization_id, selected_entry.store_id, target_employee_id, target_pin, actor_id
  );
  if verification_result <> 'VERIFIED' then
    return query select verification_result,
      case verification_result
        when 'INVALID_PIN' then 'Incorrect employee PIN.'
        when 'PIN_LOCKED' then 'This employee PIN is temporarily locked. Try again later.'
        when 'PIN_NOT_SET' then 'This employee needs a PIN before using attendance.'
        when 'EMPLOYEE_INACTIVE' then 'This employee is no longer active.'
        when 'ATTENDANCE_NOT_ALLOWED' then 'This employee does not have attendance access.'
        else 'This employee is unavailable for attendance.'
      end,
      selected_entry.id, target_employee_id, selected_name, selected_entry.store_id,
      selected_store_name, selected_entry.clocked_in_at, null::timestamptz, false,
      null::uuid, null::uuid, null::text, null::timestamptz;
    return;
  end if;

  select shift.* into open_shift
  from public.shifts shift
  where shift.organization_id = target_organization_id
    and shift.opened_by_employee_id = target_employee_id
    and shift.status = 'open'
  order by shift.opened_at
  limit 1
  for update;

  if open_shift.id is not null then
    select register.name into selected_register_name
    from public.registers register
    where register.id = open_shift.register_id
      and register.organization_id = target_organization_id;
    return query select 'OPEN_REGISTER_SHIFT', 'Close the register shift before clocking out.',
      selected_entry.id, target_employee_id, selected_name, selected_entry.store_id,
      selected_store_name, selected_entry.clocked_in_at, null::timestamptz, false,
      open_shift.id, open_shift.register_id, selected_register_name, open_shift.opened_at;
    return;
  end if;

  update public.time_clock_entries entry
  set clocked_out_at = now(),
      clock_out_verification_method = 'employee_pin',
      clock_out_request_id = target_request_id,
      clocked_out_by_employee_id = actor_id
  where entry.id = selected_entry.id
  returning * into selected_entry;

  perform private.write_audit_log(
    target_organization_id, 'EMPLOYEE_CLOCKED_OUT', 'attendance.use', actor_id,
    target_employee_id, selected_entry.store_id, null, null, null, null,
    jsonb_build_object('attendance_id', selected_entry.id, 'verification_method', 'employee_pin')
  );

  return query select 'CLOCKED_OUT', 'Employee clocked out.', selected_entry.id,
    target_employee_id, selected_name, selected_entry.store_id, selected_store_name,
    selected_entry.clocked_in_at, selected_entry.clocked_out_at, false,
    null::uuid, null::uuid, null::text, null::timestamptz;
end;
$$;
CREATE OR REPLACE FUNCTION "private"."clock_out_employee_with_pin"("target_organization_id" "uuid", "target_employee_id" "uuid", "target_pin" "text", "target_request_id" "uuid") RETURNS TABLE("result_code" "text", "message" "text", "entry_id" "uuid", "employee_id" "uuid", "employee_name" "text", "store_id" "uuid", "store_name" "text", "clocked_in_at" timestamp with time zone, "clocked_out_at" timestamp with time zone, "was_replayed" boolean, "shift_id" "uuid", "register_id" "uuid", "register_name" "text", "shift_opened_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $account$ begin return query select * from private.clock_out_employee_with_pin_for_actor_v1(private.account_pos_actor_v1(target_organization_id),target_organization_id,target_employee_id,target_pin,target_request_id); end; $account$;
create function public.station_workspace_support_v1(target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid,target_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state jsonb;actor jsonb;org uuid:=target_organization_id;store uuid;reg uuid;employee uuid;action text:=target_payload->>'action';permissions jsonb;features jsonb;
 c jsonb:=target_payload->'_values';candidate jsonb:=target_payload->'_candidate';reply jsonb;result jsonb;rec record;id_value uuid;key_id uuid;cached private.station_support_operations%rowtype;required text[]:=array['pos.access'];
begin
 state:=public.validate_pos_operator_session_v1(org,target_device_id,target_secret,target_app_version,target_session_id);
 if state->>'ok' is distinct from 'true' then return state;end if;
 if state#>>'{session,kind}' is distinct from 'INDIVIDUAL_OPERATOR' or state#>>'{session,sessionId}' is distinct from target_session_id::text or state#>>'{session,deviceId}' is distinct from target_device_id::text then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 actor:=private.station_workspace_actor_v1(state);store:=(actor->>'storeId')::uuid;reg:=(actor->>'registerId')::uuid;employee:=(actor->>'employeeId')::uuid;permissions:=state#>'{session,permissions}';
 if action in('receipt-search','receipt-detail') then required:=required||array['sales.create','receipts.view'];
 elsif action='receipt-delivery' then required:=required||array['receipts.reprint'];
 elsif action in('refund','cash-movement') then
 if not (coalesce(permissions,'[]'::jsonb)?case when action='refund' then 'sales.refund' else case when c->>'target_movement_type'='PAY_OUT' then 'cash.pay_out' else 'cash.pay_in' end end)
 and not (coalesce(permissions,'[]'::jsonb)?'approvals.request' and c->>'target_approval_request_id' is not null) then raise exception 'Operation access is required.' using errcode='42501';end if;
 elsif action in('transfers','transfer-receive','stock-request-receive') then required:=required||array['inventory.transfer.receive'];
 elsif action in('attendance-employees','attendance-clock-in','attendance-clock-out') then required:=required||array['attendance.use'];
 elsif action in('support-approval-prepare','support-approval-status','support-approval-manager') then required:=required||array['approvals.request'];
 elsif action in('support-outcome','support-cancel') then null;
 else return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 if not coalesce(permissions,'[]'::jsonb)?&required then raise exception 'Operation access is required.' using errcode='42501';end if;
 select coalesce(jsonb_object_agg(feature_key,is_enabled),'{}'::jsonb) into features from public.organization_features where organization_id=org;
 if action like 'attendance-%' and coalesce((features->>'time_clock')::boolean,false) is not true then raise exception 'Time clock is disabled.' using errcode='42501';end if;
 if action in('transfers','transfer-receive','stock-request-receive') and (coalesce((features->>'inventory')::boolean,false) is not true or coalesce((features->>'transfers')::boolean,false) is not true) then raise exception 'Transfers are disabled.' using errcode='42501';end if;
 reply:=jsonb_build_object('ok',true,'organizationId',org,'deviceId',target_device_id,'storeId',store,'registerId',reg,'employeeId',employee,'currentOperatorSessionId',target_session_id);
 if action in('support-outcome','support-cancel') then return private.station_support_outcome_v1(actor,target_payload,reply);end if;
 -- Scope is verified independently of the HTTP adapter and canonical account store scope.
 if action in('receipt-detail','receipt-delivery','refund') then
 id_value:=case when action='receipt-delivery' then (target_payload#>>'{delivery,receiptId}')::uuid else (target_payload->>'receiptId')::uuid end;
 perform 1 from public.receipts r join public.sales s on s.id=r.sale_id and s.organization_id=r.organization_id where r.id=id_value and r.organization_id=org and s.store_id=store and s.register_id=reg;
 if not found then raise exception 'This receipt is outside this station.' using errcode='42501';end if;end if;
 if action in('refund','cash-movement','receipt-delivery','transfer-receive','stock-request-receive') then
 key_id:=case when action='receipt-delivery' then (target_payload#>>'{delivery,idempotencyKey}')::uuid when action in('transfer-receive','stock-request-receive') then (c->>'target_operation_id')::uuid else (c->>'target_idempotency_key')::uuid end;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(org::text||':station-support:'||action||':'||key_id::text,0));
 select * into cached from private.station_support_operations where organization_id=org and operation_kind=action and operation_key=key_id for update;
 if cached.operation_key is not null then
 if cached.employee_id<>employee or cached.device_id<>target_device_id or cached.request_payload is distinct from (target_payload-'grant') then raise exception 'This key belongs to another request.' using errcode='23505';end if;
 return reply||cached.result||jsonb_build_object('wasReplayed',true);end if;
 if action='refund' and exists(select 1 from public.refund_requests q where q.organization_id=org and q.idempotency_key=key_id) or action='cash-movement' and exists(select 1 from public.cash_movements m where m.organization_id=org and m.idempotency_key=key_id) then raise exception 'This key is reserved by another principal or operation.' using errcode='23505';end if;
 if action='receipt-delivery' and exists(select 1 from public.receipt_delivery_requests where organization_id=org and idempotency_key=key_id) or action in('transfer-receive','stock-request-receive') and exists(select 1 from public.stock_transfer_receipts where organization_id=org and operation_id=key_id) then raise exception 'This key is reserved by another principal or operation.' using errcode='23505';end if;
 if exists(select 1 from private.station_support_cancellations where organization_id=org and operation_kind=action and operation_key=key_id) then raise exception 'This original operation was cancelled.' using errcode='23514';end if;
 if action in('refund','cash-movement') then perform private.require_actor_pos_shift_v1(actor,org,store,reg);end if;
 end if;
 if action='receipt-search' then
 select jsonb_build_object('kind','RECEIPTS','_receipts',coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb)) into result from private.get_pos_receipt_history_for_actor_v1(actor,org,target_payload->>'query',(target_payload->>'beforeReceiptNumber')::bigint,26) x;
 elsif action='receipt-detail' then result:=jsonb_build_object('kind','RECEIPT_DETAIL','detail',private.get_pos_receipt_detail_for_actor_v1(actor,org,id_value));
 elsif action='receipt-delivery' then
 select * into rec from private.queue_receipt_delivery_for_actor_v1(actor,org,id_value,'EMAIL',target_payload#>>'{delivery,recipient}',(target_payload#>>'{delivery,idempotencyKey}')::uuid);
 result:=jsonb_build_object('kind','DELIVERY','deliveryRequestId',rec.delivery_request_id,'status',rec.delivery_status,'wasReplayed',rec.was_replayed);
 select result||jsonb_build_object('operationKey',r.idempotency_key,'receiptId',r.receipt_id,'recipient',r.recipient) into result from public.receipt_delivery_requests r where r.id=rec.delivery_request_id and r.organization_id=org and r.requested_by_employee_id=employee and r.idempotency_key=(target_payload#>>'{delivery,idempotencyKey}')::uuid and r.receipt_id=id_value and r.recipient=lower(btrim(target_payload#>>'{delivery,recipient}'));
 if result is null then raise exception 'Delivery ledger binding failed.' using errcode='23514';end if;
 elsif action='refund' then
 actor:=private.station_support_authorize_v1(actor,candidate,(c->>'target_approval_request_id')::uuid);
 select * into rec from private.refund_sale_for_actor_v1(actor,org,(c->>'target_sale_id')::uuid,(c->>'target_payment_method_id')::uuid,key_id,c->>'target_reason',c->>'target_reference_number',c->'target_items');
 if rec.was_replayed then raise exception 'This refund key belongs to another operation.' using errcode='23505';end if;
 result:=jsonb_build_object('kind','REFUND','refundId',rec.refund_id,'refundNumber',rec.refund_number,'totalMinor',rec.total_minor,'wasReplayed',rec.was_replayed);
 select result||jsonb_build_object('operationKey',q.idempotency_key,'receiptId',r.id,'saleId',f.sale_id) into result from public.refunds f join public.refund_requests q on q.refund_id=f.id and q.organization_id=f.organization_id join public.receipts r on r.sale_id=f.sale_id and r.organization_id=f.organization_id
 where f.id=rec.refund_id and f.organization_id=org and f.refunded_by_employee_id=employee and q.actor_employee_id=employee and q.idempotency_key=key_id and r.id=id_value and f.sale_id=(c->>'target_sale_id')::uuid;
 if result is null then raise exception 'Refund ledger binding failed.' using errcode='23514';end if;
 elsif action='cash-movement' then
 perform 1 from public.shifts s where s.id=(c->>'target_shift_id')::uuid and s.organization_id=org and s.store_id=store and s.register_id=reg and s.opened_by_employee_id=employee and s.status='open';
 if not found then raise exception 'This shift is outside this station.' using errcode='42501';end if;
 if c->>'target_movement_type'='PAY_OUT' then actor:=private.station_support_authorize_v1(actor,candidate,(c->>'target_approval_request_id')::uuid);end if;
 select * into rec from private.record_cash_movement_for_actor_v1(actor,org,(c->>'target_shift_id')::uuid,c->>'target_movement_type',(c->>'target_amount_minor')::bigint,c->>'target_reason',key_id);
 if rec.was_replayed then raise exception 'This cash key belongs to another operation.' using errcode='23505';end if;
 result:=jsonb_build_object('kind','CASH_MOVEMENT','movementId',rec.cash_movement_id,'createdAt',rec.created_at,'wasReplayed',rec.was_replayed);
 select result||jsonb_build_object('operationKey',m.idempotency_key,'shiftId',m.shift_id,'movementType',m.movement_type,'amountMinor',m.amount_minor,'reason',m.reason) into result from public.cash_movements m where m.id=rec.cash_movement_id and m.organization_id=org and m.employee_id=employee and m.idempotency_key=key_id and m.shift_id=(c->>'target_shift_id')::uuid and m.movement_type=c->>'target_movement_type' and m.amount_minor=(c->>'target_amount_minor')::bigint and m.reason=btrim(c->>'target_reason');
 if result is null then raise exception 'Cash movement ledger binding failed.' using errcode='23514';end if;
 elsif action='transfers' then
 select jsonb_build_object('kind','TRANSFERS','_transfers',coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb)) into result from private.get_pos_incoming_stock_transfers_for_actor_v1(actor,org) x;
 elsif action='transfer-receive' then
 id_value:=private.receive_stock_transfer_for_actor_v1(actor,org,(c->>'target_stock_transfer_id')::uuid,c->'target_lines',c->>'target_note',(c->>'target_operation_id')::uuid);
 result:=jsonb_build_object('kind','TRANSFER_RECEIVED','receiptId',id_value);
 select result||jsonb_build_object('operationKey',r.operation_id,'stockTransferId',r.stock_transfer_id) into result from public.stock_transfer_receipts r where r.id=id_value and r.organization_id=org and r.destination_store_id=store and r.received_by_employee_id=employee and r.operation_id=(c->>'target_operation_id')::uuid and r.stock_transfer_id=(c->>'target_stock_transfer_id')::uuid;
 if result is null then raise exception 'Transfer receipt ledger binding failed.' using errcode='23514';end if;
 elsif action='stock-request-receive' then
 id_value:=private.receive_stock_request_for_actor_v1(actor,org,(c->>'target_stock_request_id')::uuid,c->'target_lines',c->>'target_note',(c->>'target_operation_id')::uuid);
 result:=jsonb_build_object('kind','STOCK_REQUEST_RECEIVED','stockRequestId',id_value);
 select result||jsonb_build_object('operationKey',r.operation_id) into result from public.stock_transfer_receipts r join public.stock_transfers t on t.id=r.stock_transfer_id and t.organization_id=r.organization_id where r.organization_id=org and r.destination_store_id=store and r.received_by_employee_id=employee and r.operation_id=(c->>'target_operation_id')::uuid and t.stock_request_id=id_value;
 if result is null then raise exception 'Stock request receipt ledger binding failed.' using errcode='23514';end if;
 elsif action='attendance-employees' then
 select jsonb_build_object('kind','ATTENDANCE_EMPLOYEES','_employees',coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb)) into result from private.get_attendance_employees_for_actor_v1(actor,org,store) x;
 elsif action='attendance-clock-in' then
 if (c->>'target_store_id')::uuid is distinct from store then raise exception 'Clock in at this station store.' using errcode='42501';end if;
 select * into rec from private.clock_in_employee_with_pin_for_actor_v1(actor,org,store,(c->>'target_employee_id')::uuid,c->>'target_pin',(c->>'target_request_id')::uuid);
 result:=jsonb_build_object('kind','ATTENDANCE','_attendanceRow',to_jsonb(rec));
 if rec.result_code='CLOCKED_IN' and not exists(select 1 from public.time_clock_entries e where e.id=rec.entry_id and e.organization_id=org and e.employee_id=(c->>'target_employee_id')::uuid and e.store_id=store and e.clock_in_request_id=(c->>'target_request_id')::uuid) then raise exception 'Clock-in ledger binding failed.' using errcode='23514';end if;
 result:=result||jsonb_build_object('operationKey',(c->>'target_request_id')::uuid,'targetEmployeeId',rec.employee_id,'direction','IN');
 elsif action='attendance-clock-out' then
 select * into rec from private.clock_out_employee_with_pin_for_actor_v1(actor,org,(c->>'target_employee_id')::uuid,c->>'target_pin',(c->>'target_request_id')::uuid);
 result:=jsonb_build_object('kind','ATTENDANCE','_attendanceRow',to_jsonb(rec));
 if rec.result_code='CLOCKED_OUT' and not exists(select 1 from public.time_clock_entries e where e.id=rec.entry_id and e.organization_id=org and e.employee_id=(c->>'target_employee_id')::uuid and e.store_id=store and e.clock_out_request_id=(c->>'target_request_id')::uuid) then raise exception 'Clock-out ledger binding failed.' using errcode='23514';end if;
 result:=result||jsonb_build_object('operationKey',(c->>'target_request_id')::uuid,'targetEmployeeId',rec.employee_id,'direction','OUT');
 else result:=private.station_support_approval_v1(actor,target_payload);end if;
 if action in('refund','cash-movement','receipt-delivery','transfer-receive','stock-request-receive') then
 insert into private.station_support_operations values(org,action,key_id,employee,target_device_id,target_session_id,target_payload-'grant',result);
 insert into public.audit_logs(organization_id,event_type,operation_code,actor_employee_id,store_id,register_id,operator_session_id,metadata)
 values(org,'STATION_SUPPORT_COMPLETED',case when action='refund' then 'sales.refund' when action='receipt-delivery' then 'receipts.reprint' when action in('transfer-receive','stock-request-receive') then 'inventory.transfer.receive' else case when c->>'target_movement_type'='PAY_OUT' then 'cash.pay_out' else 'cash.pay_in' end end,employee,store,reg,target_session_id,jsonb_build_object('operation_key',key_id,'result',result));end if;
 return reply||result;
exception when insufficient_privilege then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');
 when check_violation or invalid_text_representation or unique_violation or no_data_found then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
end;$$;

do $acl$ declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname=any(array['refund_sale_for_actor_v1','record_cash_movement_for_actor_v1','queue_receipt_delivery_for_actor_v1','get_pos_receipt_detail_pre_tso8_v1_for_actor_v1','get_pos_receipt_detail_for_actor_v1','get_pos_receipt_history_for_actor_v1','receive_inventory_transfer_core_for_actor_v1','receive_inventory_transfer_for_actor_v1','receive_stock_transfer_for_actor_v1','receive_stock_request_for_actor_v1','get_pos_incoming_stock_transfers_for_actor_v1','inventory_actor_for_actor_v1','require_attendance_terminal_for_actor_v1','get_attendance_employees_for_actor_v1','clock_in_employee_with_pin_for_actor_v1','clock_out_employee_with_pin_for_actor_v1','actor_store_scope_v1','actor_sale_scope_v1','actor_inventory_capability_v1','station_support_candidate_v1','station_support_approval_v1','station_support_authorize_v1','station_support_outcome_v1','fence_station_support_cancel_v1']) loop execute format('revoke all on function %s from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api',f.signature);end loop;end;$acl$;
revoke all on function public.station_workspace_support_v1(uuid,uuid,text,text,uuid,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service;
grant execute on function public.station_workspace_support_v1(uuid,uuid,text,text,uuid,jsonb) to tindio_station_api;
commit;
