-- TSO-5: allow the same cashier on the same station to reopen a completed
-- receipt after locking and unlocking into a new session.
begin;

create or replace function public.get_pos_station_receipt_detail_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid, target_receipt_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  state jsonb;
  receipt_record record;
  detail jsonb;
begin
  if target_organization_id is null or target_device_id is null
    or target_session_id is null or target_receipt_id is null then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  state := public.validate_pos_operator_session_v1(
    target_organization_id, target_device_id, target_secret,
    target_app_version, target_session_id);
  if coalesce(state ->> 'ok', 'false') <> 'true' then return state; end if;
  if state #>> '{session,sessionId}' <> target_session_id::text
    or state #>> '{session,deviceId}' <> target_device_id::text
    or not ((state #> '{session,permissions}') ?&
      array['pos.access', 'receipts.view']) then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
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
    and receipt.organization_id = target_organization_id
    and receipt.operator_session_id = sale.operator_session_id
    and exists (
      select 1 from public.pos_operator_sessions original
      where original.id = sale.operator_session_id
        and original.organization_id = target_organization_id
        and original.device_id = target_device_id
        and original.store_id = (state #>> '{station,storeId}')::uuid
        and original.register_id = (state #>> '{station,registerId}')::uuid
        and original.operator_kind = (state #>> '{session,kind}')
        and original.employee_id is not distinct from
          (state #>> '{session,employeeId}')::uuid
    )
    and sale.store_id = (state #>> '{station,storeId}')::uuid
    and sale.register_id = (state #>> '{station,registerId}')::uuid;

  if receipt_record.receipt_id is null then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  detail := jsonb_build_object(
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
  return jsonb_build_object(
    'ok', true,
    'organizationId', target_organization_id,
    'storeId', receipt_record.store_id,
    'registerId', receipt_record.register_id,
    'deviceId', target_device_id,
    'operatorSessionId', target_session_id,
    'operatorKind', state #>> '{session,kind}',
    'employeeId', (state #>> '{session,employeeId}')::uuid,
    'receiptId', receipt_record.receipt_id,
    'detail', detail);
end;
$$;

revoke all on function public.get_pos_station_receipt_detail_v1(
  uuid, uuid, text, text, uuid, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
grant execute on function public.get_pos_station_receipt_detail_v1(
  uuid, uuid, text, text, uuid, uuid) to tindio_station_api;

notify pgrst, 'reload schema';
commit;
