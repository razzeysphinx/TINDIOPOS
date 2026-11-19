-- TSO-7: authoritative replay for cash sales accepted under a device-bound
-- offline operator manifest. Historical acceptance authority is distinct
-- from authority to create new work after reconnection.
begin;

create table private.pos_offline_cash_replays (
  event_id uuid primary key,
  organization_id uuid not null,
  device_id uuid not null,
  device_sequence bigint not null check (device_sequence > 0),
  manifest_id uuid not null,
  verifier_id uuid not null,
  employee_id uuid not null,
  trusted_time_sec bigint not null check (trusted_time_sec >= 0),
  trusted_sequence bigint not null check (trusted_sequence >= 0),
  idempotency_key uuid not null,
  local_receipt_reference text not null check
    (local_receipt_reference ~ '^OFF-[A-Z0-9]{6,32}$'),
  state text not null check (state in ('RECEIVED', 'APPLIED', 'REVIEW_REQUIRED')),
  sale_id uuid,
  receipt_id uuid,
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pos_offline_cash_replays_device_fk foreign key
    (device_id, organization_id) references public.pos_devices (id, organization_id) on delete restrict,
  constraint pos_offline_cash_replays_employee_fk foreign key
    (employee_id, organization_id) references public.employees (id, organization_id) on delete restrict,
  constraint pos_offline_cash_replays_manifest_fk foreign key
    (manifest_id) references private.pos_offline_manifest_issuances (id) on delete restrict,
  constraint pos_offline_cash_replays_sale_fk foreign key
    (sale_id, organization_id) references public.sales (id, organization_id) on delete restrict,
  constraint pos_offline_cash_replays_receipt_fk foreign key
    (receipt_id, organization_id) references public.receipts (id, organization_id) on delete restrict,
  constraint pos_offline_cash_replays_device_sequence_unique unique
    (organization_id, device_id, device_sequence),
  constraint pos_offline_cash_replays_idempotency_unique unique
    (organization_id, idempotency_key),
  constraint pos_offline_cash_replays_trusted_sequence_unique unique
    (manifest_id, trusted_sequence),
  constraint pos_offline_cash_replays_state_payload_check check (
    (state = 'APPLIED' and sale_id is not null and receipt_id is not null
      and failure_code is null and failure_message is null)
    or (state = 'REVIEW_REQUIRED' and sale_id is null and receipt_id is null
      and failure_code is not null and failure_message is not null)
    or (state = 'RECEIVED' and sale_id is null and receipt_id is null
      and failure_code is null and failure_message is null)
  )
);

alter table private.pos_offline_cash_replays enable row level security;
revoke all on table private.pos_offline_cash_replays
  from public, anon, authenticated, service_role,
    tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;

create function public.replay_pos_station_offline_cash_sale_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_event_id uuid, target_device_sequence bigint,
  target_local_receipt_reference text, target_local_created_at timestamptz,
  target_shift_id uuid, target_manifest_id uuid, target_verifier_id uuid,
  target_employee_id uuid, target_policy_version bigint,
  target_permission_version bigint, target_revocation_checkpoint bigint,
  target_trusted_time_sec bigint, target_trusted_sequence bigint,
  target_idempotency_key uuid, target_items jsonb,
  target_cash_method_id uuid, target_tendered_minor bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  station jsonb;
  issuance private.pos_offline_manifest_issuances%rowtype;
  existing private.pos_offline_cash_replays%rowtype;
  sequence_receipt public.pos_device_sequence_receipts%rowtype;
  checkout_result record;
  recorded_sale public.sales%rowtype;
  recorded_receipt public.receipts%rowtype;
  checkpoint bigint;
  accepted_at timestamptz;
  failure_code text;
  failure_message text;
begin
  if target_event_id is null or target_device_sequence is null or target_device_sequence < 1
    or target_manifest_id is null or target_verifier_id is null
    or target_employee_id is null or target_idempotency_key is null
    or target_shift_id is null or target_cash_method_id is null
    or target_trusted_time_sec is null or target_trusted_time_sec < 0
    or target_trusted_sequence is null or target_trusted_sequence < 0
    or target_local_created_at is null
    or target_local_receipt_reference !~ '^OFF-[A-Z0-9]{6,32}$'
    or target_items is null or jsonb_typeof(target_items) <> 'array'
    or jsonb_array_length(target_items) not between 1 and 100
    or target_tendered_minor not between 1 and 1000000000000 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;

  select item.* into issuance from private.pos_offline_manifest_issuances item
  where item.id = target_manifest_id and item.organization_id = target_organization_id
    and item.device_id = target_device_id and item.verifier_id = target_verifier_id
  for share;
  if issuance.id is null then
    return jsonb_build_object('ok', false, 'reason', 'MANIFEST_NOT_CURRENT');
  end if;
  accepted_at := to_timestamp(target_trusted_time_sec);
  if issuance.store_id::text <> station ->> 'storeId'
    or issuance.register_id::text <> station ->> 'registerId'
    or issuance.employee_id <> target_employee_id
    or issuance.access_policy_version <> target_policy_version
    or issuance.permission_version <> target_permission_version
    or issuance.revocation_checkpoint <> target_revocation_checkpoint
    or not ('CASH_SALE_CREATE' = any(issuance.operations)) then
    return jsonb_build_object('ok', false, 'reason', 'MANIFEST_EVIDENCE_MISMATCH');
  end if;
  if accepted_at < issuance.issued_at or accepted_at >= issuance.expires_at
    or target_trusted_sequence < issuance.trusted_time_minimum_sequence
    or abs(extract(epoch from (target_local_created_at - accepted_at))) > 1 then
    return jsonb_build_object('ok', false, 'reason', 'MANIFEST_ACCEPTANCE_INVALID');
  end if;
  if issuance.revoked_at is not null and accepted_at >= issuance.revoked_at then
    return jsonb_build_object('ok', false, 'reason', 'REVIEW_REQUIRED');
  end if;
  if not exists (select 1 from public.shifts shift
    where shift.id = target_shift_id and shift.organization_id = target_organization_id
      and shift.store_id = issuance.store_id and shift.register_id = issuance.register_id
      and shift.opened_by_employee_id = issuance.employee_id and shift.status = 'open') then
    return jsonb_build_object('ok', false, 'reason', 'SHIFT_CONFLICT');
  end if;

  select replay.* into existing from private.pos_offline_cash_replays replay
  where replay.event_id = target_event_id for update;
  if existing.event_id is not null then
    if existing.organization_id <> target_organization_id
      or existing.device_id <> target_device_id
      or existing.device_sequence <> target_device_sequence
      or existing.manifest_id <> target_manifest_id
      or existing.idempotency_key <> target_idempotency_key
      or existing.local_receipt_reference <> target_local_receipt_reference then
      return jsonb_build_object('ok', false, 'reason', 'REPLAY_IDENTITY_CONFLICT');
    end if;
    if existing.state = 'REVIEW_REQUIRED' then
      return jsonb_build_object('ok', false, 'reason', 'REVIEW_REQUIRED');
    elsif existing.state = 'APPLIED' then
      select sale.* into recorded_sale from public.sales sale
      where sale.id = existing.sale_id and sale.organization_id = target_organization_id;
      select receipt.* into recorded_receipt from public.receipts receipt
      where receipt.id = existing.receipt_id and receipt.organization_id = target_organization_id;
      select server_checkpoint into checkpoint from public.pos_device_sync_checkpoints
      where organization_id = target_organization_id and device_id = target_device_id;
      return jsonb_build_object('ok', true, 'state', 'SYNCED',
        'eventId', target_event_id, 'deviceSequence', target_device_sequence,
        'serverCheckpoint', checkpoint, 'saleId', recorded_sale.id,
        'receiptId', recorded_receipt.id, 'receiptNumber', recorded_receipt.receipt_number,
        'wasReplayed', true, 'employeeId', existing.employee_id);
    end if;
  end if;
  if exists (select 1 from private.pos_offline_cash_replays replay
    where replay.manifest_id = target_manifest_id
      and replay.trusted_sequence = target_trusted_sequence
      and replay.event_id <> target_event_id) then
    return jsonb_build_object('ok', false, 'reason', 'TRUSTED_SEQUENCE_CONFLICT');
  end if;
  if exists (select 1 from private.pos_offline_cash_replays replay
    where replay.organization_id = target_organization_id
      and replay.idempotency_key = target_idempotency_key
      and replay.event_id <> target_event_id) then
    return jsonb_build_object('ok', false, 'reason', 'REPLAY_IDENTITY_CONFLICT');
  end if;

  insert into public.pos_device_sync_checkpoints
    (organization_id, device_id, server_checkpoint, updated_at)
  values (target_organization_id, target_device_id, 0, now()) on conflict do nothing;
  select item.server_checkpoint into checkpoint from public.pos_device_sync_checkpoints item
  where item.organization_id = target_organization_id and item.device_id = target_device_id
  for update;
  select item.* into sequence_receipt from public.pos_device_sequence_receipts item
  where item.organization_id = target_organization_id and item.device_id = target_device_id
    and item.device_sequence = target_device_sequence for update;
  if sequence_receipt.device_id is not null and
    (sequence_receipt.idempotency_key <> target_idempotency_key
      or sequence_receipt.local_receipt_reference <> target_local_receipt_reference) then
    return jsonb_build_object('ok', false, 'reason', 'SEQUENCE_CONFLICT');
  end if;
  if target_device_sequence <> checkpoint + 1 then
    return jsonb_build_object('ok', false,
      'reason', case when target_device_sequence > checkpoint + 1 then 'SEQUENCE_GAP' else 'SEQUENCE_CONFLICT' end,
      'serverCheckpoint', checkpoint);
  end if;
  if sequence_receipt.device_id is null then
    insert into public.pos_device_sequence_receipts
      (organization_id, device_id, store_id, register_id, device_sequence,
       idempotency_key, local_receipt_reference, state, first_seen_at)
    values (target_organization_id, target_device_id, issuance.store_id,
      issuance.register_id, target_device_sequence, target_idempotency_key,
      target_local_receipt_reference, 'RECEIVED', now());
  end if;
  if existing.event_id is null then
    insert into private.pos_offline_cash_replays
      (event_id, organization_id, device_id, device_sequence, manifest_id,
       verifier_id, employee_id, trusted_time_sec, trusted_sequence,
       idempotency_key, local_receipt_reference, state)
    values (target_event_id, target_organization_id, target_device_id,
      target_device_sequence, target_manifest_id, target_verifier_id,
      target_employee_id, target_trusted_time_sec, target_trusted_sequence,
      target_idempotency_key, target_local_receipt_reference, 'RECEIVED');
  end if;

  begin
    select * into checkout_result from private.checkout_station_cash_v1(
      target_organization_id, issuance.store_id, issuance.register_id,
      issuance.operator_session_id, target_idempotency_key, target_items,
      jsonb_build_array(jsonb_build_object('payment_method_id', target_cash_method_id,
        'amount_tendered_minor', target_tendered_minor)));
    select sale.* into recorded_sale from public.sales sale
    where sale.id = checkout_result.sale_id and sale.organization_id = target_organization_id;
    select receipt.* into recorded_receipt from public.receipts receipt
    where receipt.sale_id = recorded_sale.id and receipt.organization_id = target_organization_id;
    if recorded_sale.cashier_employee_id is distinct from issuance.employee_id
      or recorded_sale.operator_session_id is distinct from issuance.operator_session_id
      or recorded_sale.shift_id is distinct from target_shift_id
      or recorded_receipt.id is null then
      raise exception 'Offline replay attribution mismatch.' using errcode = '23514';
    end if;
  exception when others then
    get stacked diagnostics failure_message = message_text;
    failure_code := case when sqlstate = '23505' then 'DUPLICATE_TRANSACTION'
      when failure_message ilike '%shift%' then 'INVALID_SHIFT'
      when failure_message ilike '%stock%' or failure_message ilike '%inventory%'
        then 'INVENTORY_CONFLICT' else 'PERMISSION_CHANGED' end;
    update private.pos_offline_cash_replays set state = 'REVIEW_REQUIRED',
      failure_code = failure_code, failure_message = left(failure_message, 1000), updated_at = now()
    where event_id = target_event_id;
    update public.pos_device_sequence_receipts set state = 'CONFLICT', finalized_at = now()
    where organization_id = target_organization_id and device_id = target_device_id
      and device_sequence = target_device_sequence;
    update public.pos_device_sync_checkpoints set server_checkpoint = target_device_sequence,
      updated_at = now() where organization_id = target_organization_id and device_id = target_device_id;
    return jsonb_build_object('ok', false, 'reason', 'REVIEW_REQUIRED',
      'failureCode', failure_code, 'serverCheckpoint', target_device_sequence);
  end;

  update private.pos_offline_cash_replays set state = 'APPLIED',
    sale_id = recorded_sale.id, receipt_id = recorded_receipt.id, updated_at = now()
  where event_id = target_event_id;
  update public.pos_device_sequence_receipts set state = 'APPLIED', finalized_at = now()
  where organization_id = target_organization_id and device_id = target_device_id
    and device_sequence = target_device_sequence;
  update public.pos_device_sync_checkpoints set server_checkpoint = target_device_sequence,
    updated_at = now() where organization_id = target_organization_id and device_id = target_device_id;
  return jsonb_build_object('ok', true, 'state', 'SYNCED',
    'eventId', target_event_id, 'deviceSequence', target_device_sequence,
    'serverCheckpoint', target_device_sequence, 'saleId', recorded_sale.id,
    'receiptId', recorded_receipt.id, 'receiptNumber', recorded_receipt.receipt_number,
    'wasReplayed', checkout_result.was_replayed, 'employeeId', issuance.employee_id);
end;
$$;

revoke execute on function public.replay_pos_station_offline_cash_sale_v1(
  uuid, uuid, text, text, uuid, bigint, text, timestamptz, uuid, uuid, uuid,
  uuid, bigint, bigint, bigint, bigint, bigint, uuid, jsonb, uuid, bigint)
  from public, anon, authenticated, service_role, tindio_anon, tindio_authenticated, tindio_service;
grant execute on function public.replay_pos_station_offline_cash_sale_v1(
  uuid, uuid, text, text, uuid, bigint, text, timestamptz, uuid, uuid, uuid,
  uuid, bigint, bigint, bigint, bigint, bigint, uuid, jsonb, uuid, bigint)
  to tindio_station_api;

notify pgrst, 'reload schema';
commit;
