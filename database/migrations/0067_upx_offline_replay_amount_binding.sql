-- Carry the locally accepted amount/currency through canonical station replay.
-- No new sale engine: v1 remains the writer; a mismatch rolls back its entire subtransaction.
begin;
create function public.replay_pos_station_offline_cash_sale_v2(
 target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,
 target_event_id uuid,target_device_sequence bigint,target_local_receipt_reference text,
 target_local_created_at timestamptz,target_shift_id uuid,target_manifest_id uuid,target_verifier_id uuid,
 target_employee_id uuid,target_policy_version bigint,target_permission_version bigint,
 target_revocation_checkpoint bigint,target_trusted_time_sec bigint,target_trusted_sequence bigint,
 target_idempotency_key uuid,target_items jsonb,target_cash_method_id uuid,target_tendered_minor bigint,
 target_expected_total_minor bigint,target_currency_code text
) returns jsonb language plpgsql security definer set search_path='' as $checkedreplay$
declare result jsonb; recorded_total bigint; recorded_currency text;expected_items jsonb;actual_items jsonb;
begin
 if target_expected_total_minor is null or target_expected_total_minor<=0
  or target_expected_total_minor>9007199254740991 or target_currency_code is null
  or target_currency_code !~ '^[A-Z]{3}$' or target_tendered_minor<target_expected_total_minor then
  return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
 end if;
 begin
  result:=public.replay_pos_station_offline_cash_sale_v1(
   target_organization_id,target_device_id,target_secret,target_app_version,target_event_id,
   target_device_sequence,target_local_receipt_reference,target_local_created_at,target_shift_id,
   target_manifest_id,target_verifier_id,target_employee_id,target_policy_version,
   target_permission_version,target_revocation_checkpoint,target_trusted_time_sec,
   target_trusted_sequence,target_idempotency_key,target_items,target_cash_method_id,target_tendered_minor);
  if result->>'ok' is distinct from 'true' then return result;end if;
  select s.total_minor,s.currency_code into recorded_total,recorded_currency from public.sales s
   where s.id=(result->>'saleId')::uuid and s.organization_id=target_organization_id;
  if recorded_total is null or recorded_total<>target_expected_total_minor then
   raise exception using errcode='P67T1',message='OFFLINE_TOTAL_CHANGED';
  end if;
  if recorded_currency is distinct from target_currency_code then
   raise exception using errcode='P67C1',message='OFFLINE_CURRENCY_CHANGED';
  end if;
  if (select count(*) from public.payments p where p.organization_id=target_organization_id and p.sale_id=(result->>'saleId')::uuid)<>1
   or not exists(select 1 from public.payments p where p.organization_id=target_organization_id and p.sale_id=(result->>'saleId')::uuid and p.payment_method_id=target_cash_method_id and p.amount_minor=recorded_total and p.amount_tendered_minor=target_tendered_minor) then raise exception using errcode='P67P1',message='OFFLINE_PAYMENT_CHANGED';end if;
  select jsonb_agg(jsonb_build_array(product_id,variant_id,quantity) order by product_id,variant_id nulls first) into expected_items from
   (select product_id,variant_id,sum(quantity) quantity from jsonb_to_recordset(target_items) as x(product_id uuid,variant_id uuid,quantity numeric) group by product_id,variant_id) q;
  select jsonb_agg(jsonb_build_array(product_id,variant_id,quantity) order by product_id,variant_id nulls first) into actual_items from
   (select product_id,variant_id,sum(quantity) quantity from public.sale_items s where s.organization_id=target_organization_id and s.sale_id=(result->>'saleId')::uuid group by product_id,variant_id) q;
  if actual_items is distinct from expected_items then raise exception using errcode='P67I1',message='OFFLINE_ITEMS_CHANGED';end if;
  return result||jsonb_build_object('totalMinor',recorded_total,'currencyCode',recorded_currency,'tenderedMinor',target_tendered_minor,'changeMinor',target_tendered_minor-recorded_total);
 exception
  when sqlstate 'P67T1' then return jsonb_build_object('ok',false,'reason','OFFLINE_TOTAL_CHANGED');
  when sqlstate 'P67C1' then return jsonb_build_object('ok',false,'reason','OFFLINE_CURRENCY_CHANGED');
  when sqlstate 'P67P1' then return jsonb_build_object('ok',false,'reason','OFFLINE_PAYMENT_CHANGED');
  when sqlstate 'P67I1' then return jsonb_build_object('ok',false,'reason','OFFLINE_ITEMS_CHANGED');
 end;
end;
$checkedreplay$;
revoke all on function public.replay_pos_station_offline_cash_sale_v2(uuid,uuid,text,text,uuid,bigint,text,timestamptz,uuid,uuid,uuid,uuid,bigint,bigint,bigint,bigint,bigint,uuid,jsonb,uuid,bigint,bigint,text)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.replay_pos_station_offline_cash_sale_v2(uuid,uuid,text,text,uuid,bigint,text,timestamptz,uuid,uuid,uuid,uuid,bigint,bigint,bigint,bigint,bigint,uuid,jsonb,uuid,bigint,bigint,text) to tindio_station_api;
notify pgrst,'reload schema';
commit;
