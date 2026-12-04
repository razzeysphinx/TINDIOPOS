-- Discover unresolved authority after a lost issuance response/process restart.
-- Read metadata only: this never issues/restores a native active-process permit.
begin;
create function public.get_pos_station_outage_recovery_v1(
 target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid,target_permit_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $recovery$
declare auth jsonb;p private.pos_outage_permits%rowtype;events jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('outage:'||target_organization_id::text||':'||target_device_id::text,0));
 auth:=public.validate_pos_operator_session_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
 if auth->>'ok' is distinct from 'true' then return auth;end if;
 if auth#>>'{session,kind}' is distinct from 'INDIVIDUAL_OPERATOR'
  or not coalesce(auth#>'{session,permissions}','[]')@>'["pos.access","sales.create","payments.accept"]'::jsonb then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 select * into p from private.pos_outage_permits where organization_id=target_organization_id and device_id=target_device_id
  and ((target_permit_id is null and state='OPEN') or id=target_permit_id) for share;
 if p.id is null then return jsonb_build_object('ok',true,'permit',null,'state',null,'usedSales',0,'usedTotalMinor',0,'events','[]'::jsonb);end if;
 if p.claims->>'employeeId' is distinct from auth#>>'{session,employeeId}'
  or p.claims->>'storeId' is distinct from auth#>>'{session,storeId}'
  or p.claims->>'registerId' is distinct from auth#>>'{session,registerId}' then return jsonb_build_object('ok',false,'reason','OUTAGE_UNRESOLVED');end if;
 select coalesce(jsonb_agg(jsonb_build_object('eventId',event_id,'idempotencyKey',idempotency_key,'totalMinor',total_minor,'state',state) order by event_id::text),'[]') into events from private.pos_outage_sales where permit_id=p.id;
 return jsonb_build_object('ok',true,'permit',p.claims,'state',p.state,'usedSales',p.used_sales,'usedTotalMinor',p.used_total_minor,'events',events);
end;
$recovery$;
revoke all on function public.get_pos_station_outage_recovery_v1(uuid,uuid,text,text,uuid,uuid) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.get_pos_station_outage_recovery_v1(uuid,uuid,text,text,uuid,uuid) to tindio_station_api;
notify pgrst,'reload schema';
commit;
