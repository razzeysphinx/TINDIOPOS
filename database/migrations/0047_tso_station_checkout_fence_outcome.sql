-- TSO-5: report manager-fenced keys as CANCELLED. An unfenced absent key
-- remains UNKNOWN because absence alone cannot prove that checkout is safe.
begin;

create or replace function public.get_pos_station_cash_checkout_outcome_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid, target_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  validated_state jsonb;
  recovered record;
begin
  if target_organization_id is null or target_device_id is null
    or target_session_id is null or target_idempotency_key is null then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  validated_state := public.validate_pos_operator_session_v1(
    target_organization_id, target_device_id, target_secret,
    target_app_version, target_session_id);
  if validated_state ->> 'ok' is distinct from 'true' then return validated_state; end if;
  if validated_state #>> '{session,sessionId}' <> target_session_id::text
    or validated_state #>> '{session,deviceId}' <> target_device_id::text
    or not coalesce(validated_state #> '{session,permissions}', '[]'::jsonb)
      @> '["pos.access","sales.create","payments.accept"]'::jsonb then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;

  select sale.id as sale_id, receipt.id as receipt_id,
    receipt.receipt_number, sale.total_minor,
    payment.payment_method_id, payment.amount_tendered_minor,
    payment.change_given_minor, original.id as original_session_id,
    original.operator_kind, original.employee_id
  into recovered
  from public.checkout_requests request
  join public.pos_operator_sessions original
    on original.id = request.operator_session_id
    and original.organization_id = request.organization_id
    and original.device_id = target_device_id
    and original.store_id = (validated_state #>> '{station,storeId}')::uuid
    and original.register_id = (validated_state #>> '{station,registerId}')::uuid
    and original.operator_kind = (validated_state #>> '{session,kind}')
    and original.employee_id is not distinct from
      (validated_state #>> '{session,employeeId}')::uuid
  join public.sales sale
    on sale.id = request.sale_id and sale.organization_id = request.organization_id
    and sale.operator_session_id = original.id
    and sale.store_id = original.store_id
    and sale.register_id = original.register_id
    and sale.cashier_employee_id is not distinct from original.employee_id
    and sale.operator_kind = original.operator_kind
  join public.receipts receipt
    on receipt.sale_id = sale.id and receipt.organization_id = sale.organization_id
    and receipt.operator_session_id = original.id
  join public.payments payment
    on payment.sale_id = sale.id and payment.organization_id = sale.organization_id
    and payment.operator_session_id = original.id
    and payment.payment_method_type_snapshot = 'CASH'
    and payment.amount_minor = sale.total_minor
    and payment.amount_tendered_minor >= sale.total_minor
    and payment.change_given_minor = payment.amount_tendered_minor - sale.total_minor
  where request.organization_id = target_organization_id
    and request.idempotency_key = target_idempotency_key
    and request.actor_employee_id is not distinct from original.employee_id;

  if recovered.sale_id is null and exists (
    select 1 from private.pos_station_checkout_fences fence
    join public.pos_operator_sessions original
      on original.id = fence.original_session_id
      and original.organization_id = fence.organization_id
    where fence.organization_id = target_organization_id
      and fence.idempotency_key = target_idempotency_key
      and fence.device_id = target_device_id
      and fence.store_id = (validated_state #>> '{station,storeId}')::uuid
      and fence.register_id = (validated_state #>> '{station,registerId}')::uuid
      and original.operator_kind = (validated_state #>> '{session,kind}')
      and original.employee_id is not distinct from
        (validated_state #>> '{session,employeeId}')::uuid
  ) then
    return jsonb_build_object('ok', true, 'status', 'CANCELLED',
      'organizationId', target_organization_id,
      'storeId', validated_state #>> '{station,storeId}',
      'registerId', validated_state #>> '{station,registerId}',
      'deviceId', target_device_id,
      'currentOperatorSessionId', target_session_id,
      'originalOperatorSessionId', (
        select fence.original_session_id from private.pos_station_checkout_fences fence
        where fence.organization_id = target_organization_id
          and fence.idempotency_key = target_idempotency_key),
      'idempotencyKey', target_idempotency_key);
  end if;
  if recovered.sale_id is null then
    return jsonb_build_object('ok', true, 'status', 'UNKNOWN',
      'organizationId', target_organization_id,
      'storeId', validated_state #>> '{station,storeId}',
      'registerId', validated_state #>> '{station,registerId}',
      'deviceId', target_device_id,
      'currentOperatorSessionId', target_session_id,
      'idempotencyKey', target_idempotency_key);
  end if;
  return jsonb_build_object('ok', true, 'status', 'COMPLETED',
    'organizationId', target_organization_id,
    'storeId', validated_state #>> '{station,storeId}',
    'registerId', validated_state #>> '{station,registerId}',
    'deviceId', target_device_id,
    'currentOperatorSessionId', target_session_id,
    'originalOperatorSessionId', recovered.original_session_id,
    'operatorKind', recovered.operator_kind,
    'employeeId', recovered.employee_id,
    'idempotencyKey', target_idempotency_key,
    'saleId', recovered.sale_id, 'receiptId', recovered.receipt_id,
    'receiptNumber', recovered.receipt_number,
    'totalMinor', recovered.total_minor,
    'paymentMethodId', recovered.payment_method_id,
    'tenderedMinor', recovered.amount_tendered_minor,
    'changeMinor', recovered.change_given_minor);
end;
$$;

revoke all on function public.get_pos_station_cash_checkout_outcome_v1(
  uuid, uuid, text, text, uuid, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.get_pos_station_cash_checkout_outcome_v1(
  uuid, uuid, text, text, uuid, uuid) to tindio_station_api;

commit;
