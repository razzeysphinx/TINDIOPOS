-- Additive recovery and authorized station receipt history. No production activation.
begin;
create table private.station_cash_pay_in_cancellations (
  organization_id uuid not null, idempotency_key uuid not null,
  device_id uuid not null, store_id uuid not null, register_id uuid not null,
  employee_id uuid not null, original_session_id uuid not null, shift_id uuid not null,
  amount_minor bigint not null check(amount_minor between 1 and 1000000000000), reason text not null,
  cancelled_by_session_id uuid not null, created_at timestamptz not null default now(),
  primary key(organization_id,idempotency_key)
);
revoke all on private.station_cash_pay_in_cancellations from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
create or replace function public.record_pos_station_cash_pay_in_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid, target_shift_id uuid,
  target_amount_minor bigint, target_reason text, target_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  state jsonb;
  shift_row public.shifts%rowtype;
  existing public.cash_movements%rowtype;
  movement public.cash_movements%rowtype;
  actor_id uuid;
  normalized_reason text;
  replayed boolean := false;
begin
  if target_organization_id is null or target_device_id is null
    or target_session_id is null or target_shift_id is null
    or target_idempotency_key is null or target_amount_minor is null
    or target_amount_minor not between 1 and 1000000000000 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  normalized_reason := btrim(coalesce(target_reason, ''));
  if char_length(normalized_reason) not between 2 and 500 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  -- Locks the issued session until this transaction commits, so a concurrent
  -- lock/revoke cannot slip between authorization and ledger insertion.
  state := public.validate_pos_operator_session_v1(
    target_organization_id, target_device_id, target_secret,
    target_app_version, target_session_id);
  if state ->> 'ok' <> 'true' then return state; end if;
  if state #>> '{session,kind}' <> 'INDIVIDUAL_OPERATOR'
    or not ((state #> '{session,permissions}') ?& array['pos.access', 'cash.pay_in']) then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text || ':pay-in:' || target_idempotency_key::text,0));
  if exists(select 1 from private.station_cash_pay_in_cancellations c where c.organization_id=target_organization_id and c.idempotency_key=target_idempotency_key) then
    return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
  end if;
  actor_id := (state #>> '{session,employeeId}')::uuid;
  if actor_id is null or state #>> '{session,sessionId}' <> target_session_id::text
    or state #>> '{session,deviceId}' <> target_device_id::text then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_INVALID');
  end if;

  select shift.* into shift_row from public.shifts shift
  where shift.id = target_shift_id and shift.organization_id = target_organization_id
  for update;
  if shift_row.id is null or shift_row.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'SHIFT_CLOSED');
  end if;
  if shift_row.store_id::text <> (state #>> '{station,storeId}')
    or shift_row.register_id::text <> (state #>> '{station,registerId}')
    or shift_row.opened_by_employee_id is distinct from actor_id then
    return jsonb_build_object('ok', false, 'reason', 'SHIFT_CONFLICT');
  end if;

  select movement_row.* into existing from public.cash_movements movement_row
  where movement_row.organization_id = target_organization_id
    and movement_row.idempotency_key = target_idempotency_key for update;
  if existing.id is not null then
    if existing.shift_id is distinct from target_shift_id
      or existing.store_id is distinct from shift_row.store_id
      or existing.register_id is distinct from shift_row.register_id
      or existing.employee_id is distinct from actor_id
      or existing.operator_session_id is distinct from target_session_id
      or existing.movement_type <> 'PAY_IN'
      or existing.amount_minor is distinct from target_amount_minor
      or existing.reason is distinct from normalized_reason then
      return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
    end if;
    movement := existing;
    replayed := true;
  else
    insert into public.cash_movements (
      organization_id, shift_id, store_id, register_id, employee_id,
      operator_session_id, movement_type, amount_minor, reason, idempotency_key
    ) values (
      target_organization_id, target_shift_id, shift_row.store_id, shift_row.register_id,
      actor_id, target_session_id, 'PAY_IN', target_amount_minor,
      normalized_reason, target_idempotency_key
    ) returning * into movement;
  end if;
  return jsonb_build_object(
    'ok', true, 'movementId', movement.id, 'createdAt', movement.created_at,
    'wasReplayed', replayed, 'organizationId', movement.organization_id,
    'storeId', movement.store_id, 'registerId', movement.register_id,
    'deviceId', target_device_id, 'shiftId', movement.shift_id,
    'operatorSessionId', movement.operator_session_id,
    'employeeId', movement.employee_id, 'amountMinor', movement.amount_minor);
end;
$$;


create function public.station_operations_v1(target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid,target_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
  state jsonb; envelope jsonb; action text:=target_payload->>'action'; p jsonb:=target_payload->'payIn';
  original public.pos_operator_sessions%rowtype; movement public.cash_movements%rowtype;
  cancelled private.station_cash_pay_in_cancellations%rowtype; result jsonb;
  actor uuid; search text; items jsonb; next_cursor jsonb; key_id uuid; old_session uuid; shift_id uuid; amount bigint; reason_text text;
begin
  state:=public.validate_pos_operator_session_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
  if coalesce(state->>'ok','false')<>'true' then return state;end if;
  if state#>>'{session,sessionId}' is distinct from target_session_id::text or state#>>'{session,deviceId}' is distinct from target_device_id::text
    or not coalesce((state#>'{session,permissions}') ? 'pos.access',false) then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
  actor:=(state#>>'{session,employeeId}')::uuid;
  envelope:=jsonb_build_object('ok',true,'organizationId',target_organization_id,'deviceId',target_device_id,'storeId',state#>>'{station,storeId}',
    'registerId',state#>>'{station,registerId}','currentOperatorSessionId',target_session_id);
  if action='capabilities' then return envelope||jsonb_build_object('kind','CAPABILITIES',
    'cashPayIn',state#>>'{session,kind}'='INDIVIDUAL_OPERATOR' and coalesce((state#>'{session,permissions}') ? 'cash.pay_in',false),
    'receiptHistory',coalesce((state#>'{session,permissions}') ? 'receipts.view',false));end if;
  if action='receipt-history' then
    if not coalesce((state#>'{session,permissions}') ? 'receipts.view',false) then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
    search:=coalesce(target_payload->>'search','');
    if search !~ '^[0-9]{0,18}$' then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
    with page as (
      select r.id,r.issued_at,jsonb_build_object('receiptId',r.id,'saleId',s.id,'receiptNumber',r.receipt_number,'totalMinor',s.total_minor,
        'currencyCode',s.currency_code,'issuedAt',r.issued_at,'originalSessionId',o.id,'operatorKind',o.operator_kind,'employeeId',o.employee_id,
        'storeId',s.store_id,'registerId',s.register_id) as item
      from public.receipts r join public.sales s on s.id=r.sale_id and s.organization_id=r.organization_id
      join public.pos_operator_sessions o on o.id=s.operator_session_id and o.organization_id=s.organization_id
      where r.organization_id=target_organization_id and r.operator_session_id=s.operator_session_id
        and s.store_id=(state#>>'{station,storeId}')::uuid and s.register_id=(state#>>'{station,registerId}')::uuid
        and o.device_id=target_device_id and o.store_id=s.store_id and o.register_id=s.register_id
        and o.operator_kind=state#>>'{session,kind}' and o.employee_id is not distinct from actor
        and (search='' or r.receipt_number=nullif(search,'')::numeric)
        and (target_payload->'cursor' is null or target_payload->'cursor'='null'::jsonb
          or (r.issued_at,r.id)<((target_payload#>>'{cursor,issuedAt}')::timestamptz,(target_payload#>>'{cursor,receiptId}')::uuid))
      order by r.issued_at desc,r.id desc limit 21
    ), shown as (select * from page order by issued_at desc,id desc limit 20)
    select coalesce((select jsonb_agg(item order by issued_at desc,id desc) from shown),'[]'::jsonb),
      case when (select count(*) from page)>20 then (select jsonb_build_object('issuedAt',issued_at,'receiptId',id) from shown order by issued_at,id limit 1) else null end
    into items,next_cursor;
    return envelope||jsonb_build_object('kind','RECEIPT_HISTORY','items',items,'nextCursor',next_cursor);
  end if;
  if action not in ('pay-in','pay-in-outcome','pay-in-cancel') or action is null then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
  if state#>>'{session,kind}'<>'INDIVIDUAL_OPERATOR' or actor is null or not coalesce((state#>'{session,permissions}') ? 'cash.pay_in',false) then
    return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
  key_id:=(p->>'idempotencyKey')::uuid;old_session:=(p->>'originalSessionId')::uuid;shift_id:=(p->>'shiftId')::uuid;
  amount:=(p->>'amountMinor')::bigint;reason_text:=btrim(p->>'reason');
  if key_id is null or old_session is null or shift_id is null or amount is null or amount not between 1 and 1000000000000
    or reason_text is null or char_length(reason_text) not between 2 and 500 then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
  select * into original from public.pos_operator_sessions where id=old_session and organization_id=target_organization_id;
  if original.id is null or original.device_id<>target_device_id or original.store_id::text<>state#>>'{station,storeId}'
    or original.register_id::text<>state#>>'{station,registerId}' or original.operator_kind<>'INDIVIDUAL_OPERATOR' or original.employee_id is distinct from actor then
    return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_organization_id::text||':pay-in:'||key_id::text,0));
  select * into movement from public.cash_movements where organization_id=target_organization_id and idempotency_key=key_id;
  select * into cancelled from private.station_cash_pay_in_cancellations where organization_id=target_organization_id and idempotency_key=key_id;
  if movement.id is not null and (movement.operator_session_id is distinct from old_session or movement.employee_id is distinct from actor
    or movement.shift_id<>shift_id or movement.store_id<>original.store_id or movement.register_id<>original.register_id
    or movement.movement_type<>'PAY_IN' or movement.amount_minor<>amount or movement.reason<>reason_text) then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
  if cancelled.idempotency_key is not null and (cancelled.original_session_id<>old_session or cancelled.device_id<>target_device_id or cancelled.shift_id<>shift_id
    or cancelled.employee_id<>actor or cancelled.amount_minor<>amount or cancelled.reason<>reason_text) then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
  if action='pay-in' and movement.id is null and cancelled.idempotency_key is null then
    if old_session<>target_session_id then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
    result:=public.record_pos_station_cash_pay_in_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id,shift_id,amount,reason_text,key_id);
    if coalesce(result->>'ok','false')<>'true' then return result;end if;
    select * into movement from public.cash_movements where organization_id=target_organization_id and idempotency_key=key_id;
  end if;
  if action='pay-in-cancel' and movement.id is null and cancelled.idempotency_key is null then
    insert into private.station_cash_pay_in_cancellations(organization_id,idempotency_key,device_id,store_id,register_id,employee_id,original_session_id,shift_id,amount_minor,reason,cancelled_by_session_id)
    values(target_organization_id,key_id,target_device_id,original.store_id,original.register_id,actor,old_session,shift_id,amount,reason_text,target_session_id) returning * into cancelled;
    perform private.write_audit_log(target_organization_id,'STATION_PAY_IN_CANCELLED','cash.pay_in',actor,null,original.store_id,original.register_id,null,amount,reason_text,
      jsonb_build_object('idempotencyKey',key_id,'originalSessionId',old_session,'cancelledBySessionId',target_session_id));
  end if;
  return envelope||jsonb_build_object('kind','PAY_IN_OUTCOME','status',case when movement.id is not null then 'COMPLETED' when cancelled.idempotency_key is not null then 'CANCELLED' else 'UNRESOLVED' end,
    'employeeId',actor,'payIn',jsonb_build_object('idempotencyKey',key_id,'originalSessionId',old_session,'shiftId',shift_id,'amountMinor',amount,'reason',reason_text),
    'movementId',movement.id,'createdAt',movement.created_at);
end;
$fn$;
revoke all on function public.station_operations_v1(uuid,uuid,text,text,uuid,jsonb) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service;
grant execute on function public.station_operations_v1(uuid,uuid,text,text,uuid,jsonb) to tindio_station_api;
commit;
