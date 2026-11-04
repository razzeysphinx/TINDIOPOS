-- TSO-3: individual operators may add cash to their own open register shift.
-- Payout and shared-drawer movement remain on the manager-approved path.
begin;

-- Preserve legacy audit behavior and attach the issued session to new station
-- movements in the same transaction as the ledger insertion.
create or replace function private.audit_cash_movement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.operator_session_id is null then
    perform private.write_audit_log(
      new.organization_id, 'CASH_MOVEMENT_RECORDED',
      case when new.movement_type = 'PAY_OUT' then 'cash.pay_out' else 'cash.pay_in' end,
      new.employee_id, null, new.store_id, new.register_id, null,
      new.amount_minor, new.reason,
      jsonb_build_object('cash_movement_id', new.id, 'shift_id', new.shift_id,
        'movement_type', new.movement_type));
  else
    insert into public.audit_logs (
      organization_id, event_type, operation_code, actor_employee_id,
      store_id, register_id, amount_minor, reason, metadata, operator_session_id
    ) values (
      new.organization_id, 'CASH_MOVEMENT_RECORDED',
      case when new.movement_type = 'PAY_OUT' then 'cash.pay_out' else 'cash.pay_in' end,
      new.employee_id, new.store_id, new.register_id, new.amount_minor,
      new.reason,
      jsonb_build_object('cash_movement_id', new.id, 'shift_id', new.shift_id,
        'movement_type', new.movement_type),
      new.operator_session_id);
  end if;
  return new;
end;
$$;

create function public.record_pos_station_cash_pay_in_v1(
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

revoke all on function public.record_pos_station_cash_pay_in_v1(
  uuid, uuid, text, text, uuid, uuid, bigint, text, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
grant execute on function public.record_pos_station_cash_pay_in_v1(
  uuid, uuid, text, text, uuid, uuid, bigint, text, uuid)
  to tindio_station_api;

notify pgrst, 'reload schema';
commit;
