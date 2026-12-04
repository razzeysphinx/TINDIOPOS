-- Additive short-outage issuance. No default allowance and no activation.
-- Older certified manifests/replays are untouched. No sale writer is replaced.
begin;

create table private.pos_outage_limits (
 policy_id uuid primary key references public.pos_access_policies(id) on delete restrict,
 organization_id uuid not null references public.organizations(id) on delete restrict,
 policy_version bigint not null check(policy_version>0),
 enabled boolean not null default false,
 currency_code text not null check(currency_code ~ '^[A-Z]{3}$'),
 ttl_seconds integer not null check(ttl_seconds between 1 and 900),
 max_sales integer not null check(max_sales between 1 and 10000),
 max_sale_minor bigint not null check(max_sale_minor between 1 and 9999999999999),
 max_total_minor bigint not null check(max_total_minor between 1 and 9999999999999),
 check(max_sale_minor<=max_total_minor)
);
create table private.pos_outage_permits (
 id uuid primary key,
 organization_id uuid not null,
 device_id uuid not null,
 operator_session_id uuid not null references public.pos_operator_sessions(id) on delete restrict,
 process_nonce text not null check(process_nonce ~ '^[a-f0-9]{64}$'),
 claims jsonb not null,
 workspace_json text not null,
 issued_at timestamptz not null,
 expires_at timestamptz not null,
 state text not null default 'OPEN' check(state in('OPEN','CLOSED')),
 used_sales integer not null default 0 check(used_sales>=0),
 used_total_minor bigint not null default 0 check(used_total_minor>=0),
 foreign key(device_id,organization_id) references public.pos_devices(id,organization_id) on delete restrict,
 unique(organization_id,device_id,operator_session_id,process_nonce),
 check(expires_at>issued_at and expires_at<=issued_at+interval '15 minutes'),
 check(used_sales<=(claims->>'maxSales')::integer and used_total_minor<=(claims->>'maxTotalMinor')::bigint)
);
create unique index pos_outage_one_open_per_device on private.pos_outage_permits(organization_id,device_id) where state='OPEN';
create table private.pos_outage_sales (
 event_id uuid primary key,
 permit_id uuid not null references private.pos_outage_permits(id) on delete restrict,
 idempotency_key uuid not null unique,
 payload_sha256 text not null check(payload_sha256 ~ '^[a-f0-9]{64}$'),
 payload jsonb not null,
 total_minor bigint not null check(total_minor between 1 and 9999999999999),
 state text not null check(state in('RECEIVED','APPLIED','REVIEW_REQUIRED')),
 result_json jsonb,
 created_at timestamptz not null default clock_timestamp()
);
alter table private.pos_outage_limits enable row level security;
alter table private.pos_outage_permits enable row level security;
alter table private.pos_outage_sales enable row level security;
revoke all on table private.pos_outage_limits,private.pos_outage_permits,private.pos_outage_sales
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;

-- Reuse the canonical readers/materialization from0068 with a separate online
-- named-session gate. Never alter the six-digit/certified v1 preparation gate.
create function private.build_pos_station_outage_workspace_v1(
 target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_session_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $workspace$
#variable_conflict use_variable
declare state jsonb; boot jsonb; page jsonb; item jsonb; selected_items jsonb:='[]';all_count integer;page_offset integer:=0;
 store_id uuid;register_id uuid;employee_id uuid;shift_id uuid;unsupported integer:=0;cash_methods jsonb;categories jsonb;currency_code text;
begin
 state:=public.validate_pos_operator_session_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
 if state->>'ok' is distinct from 'true' then return state;end if;
 if state#>>'{session,kind}'<>'INDIVIDUAL_OPERATOR' or not coalesce(state#>'{session,permissions}','[]')@>'["pos.access","sales.create","payments.accept"]'::jsonb then return jsonb_build_object('ok',false,'reason','OFFLINE_UNLOCK_UNAVAILABLE');end if;
 boot:=public.get_pos_station_bootstrap_v1(target_organization_id,target_device_id,target_secret,target_app_version);
 if boot->>'ok' is distinct from 'true' then return boot;end if;
 if boot#>>'{policy,mode}' is distinct from 'INDIVIDUAL_OPERATOR_PIN' then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 if exists(select 1 from public.tax_rates t where t.organization_id=target_organization_id and t.is_active and t.is_default) then return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');end if;
 store_id:=(boot->>'storeId')::uuid;register_id:=(boot->>'registerId')::uuid;employee_id:=(state#>>'{session,employeeId}')::uuid;
 select s.id into shift_id from public.shifts s where s.organization_id=target_organization_id and s.store_id=store_id and s.register_id=register_id and s.opened_by_employee_id=employee_id and s.closed_at is null order by s.opened_at desc limit 1;
 if shift_id is null then return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');end if;
 loop
  page:=public.get_pos_station_cash_catalog_v2(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id,'',jsonb_build_object('categoryId',null,'favoritesOnly',false,'barcode',null,'offset',page_offset,'pageSize',12));
  if page->>'ok' is distinct from 'true' then return page;end if;
  if all_count is null then all_count:=(page#>>'{browse,total}')::integer;currency_code:=page->>'currencyCode';cash_methods:=page->'cashPaymentMethods';categories:=page#>'{browse,categories}';unsupported:=(page#>>'{browse,unsupportedCount}')::integer;end if;
  if all_count>10000 or all_count<>(page#>>'{browse,total}')::integer or currency_code is distinct from page->>'currencyCode' then return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');end if;
  for item in select value from jsonb_array_elements(page->'items') loop
   if not coalesce((item->>'isVariablePrice')::boolean,false)
    and not coalesce((item->>'allowFractionalQuantity')::boolean,false)
    and jsonb_array_length(coalesce(item->'modifierGroups','[]'::jsonb))=0
    and exists(select 1 from public.products p where p.id=(item->>'productId')::uuid and p.organization_id=target_organization_id and not p.track_inventory) then
    item:=item||jsonb_build_object('categoryId',(select p.category_id from public.products p where p.id=(item->>'productId')::uuid and p.organization_id=target_organization_id),
      'barcode',coalesce((select v.barcode from public.product_variants v where v.id=(item->>'variantId')::uuid and v.organization_id=target_organization_id),(select p.barcode from public.products p where p.id=(item->>'productId')::uuid and p.organization_id=target_organization_id)),
      'favoritePosition',(select t.position from public.pos_favorite_tiles t where t.organization_id=target_organization_id and t.store_id=store_id and t.product_id=(item->>'productId')::uuid and t.variant_id is not distinct from (item->>'variantId')::uuid));
    selected_items:=selected_items||jsonb_build_array(item);
   else unsupported:=unsupported+1;end if;
  end loop;
  exit when page#>>'{browse,nextOffset}' is null;
  if (page#>>'{browse,nextOffset}')::integer<=page_offset then return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');end if;
  page_offset:=(page#>>'{browse,nextOffset}')::integer;
 end loop;
 select coalesce(jsonb_agg(value),'[]'::jsonb) into cash_methods from jsonb_array_elements(cash_methods) a(value) join public.payment_methods m on m.id=(value->>'id')::uuid and m.organization_id=target_organization_id where m.offline_policy='cash' and not m.requires_reference;
 if jsonb_array_length(selected_items)=0 or jsonb_array_length(cash_methods)=0 then return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');end if;
 return jsonb_build_object('ok',true,'workspace',jsonb_build_object(
  'version',1,'organizationId',target_organization_id,'deviceId',target_device_id,'storeId',store_id,'registerId',register_id,
  'employeeId',employee_id,'operatorSessionId',target_session_id,'policyId',boot#>>'{policy,id}','policyVersion',boot#>'{policy,version}',
  'permissionVersion',state#>'{session,permissionVersion}',
  'organizationName',(select o.name from public.organizations o where o.id=target_organization_id),
  'storeName',(select s.name from public.stores s where s.id=store_id and s.organization_id=target_organization_id),
  'registerName',(select r.name from public.registers r where r.id=register_id and r.organization_id=target_organization_id),
  'currencyCode',currency_code,'shiftId',shift_id,'preparedAt',date_trunc('second',clock_timestamp()),
  'inventoryPolicy','UNTRACKED_ITEMS_ONLY','items',selected_items,'cashPaymentMethods',cash_methods,'categories',categories,'unsupportedCount',unsupported));
end;
$workspace$;

revoke all on function private.build_pos_station_outage_workspace_v1(uuid,uuid,text,text,uuid)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;

create function public.issue_pos_station_outage_permit_v1(
 target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,
 target_session_id uuid,target_process_nonce text,target_permit_id uuid,target_grant_expires_at timestamptz
) returns jsonb language plpgsql security definer set search_path='' as $issue$
#variable_conflict use_variable
declare
 state jsonb; boot jsonb; limits private.pos_outage_limits%rowtype;
 previous private.pos_outage_permits%rowtype; current_session public.pos_operator_sessions%rowtype;
 workspace_response jsonb; workspace jsonb; workspace_text text; claims jsonb;
 issued timestamptz:=date_trunc('second',clock_timestamp()); expires timestamptz;
begin
 if target_session_id is null or target_permit_id is null or target_grant_expires_at is null
  or target_process_nonce is null or target_process_nonce !~ '^[a-f0-9]{64}$'
  or target_grant_expires_at<>date_trunc('second',target_grant_expires_at)
  or target_grant_expires_at<=issued or target_grant_expires_at>issued+interval '15 minutes' then
  return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('outage:'||target_organization_id::text||':'||target_device_id::text,0));
 select * into current_session from public.pos_operator_sessions s where s.id=target_session_id
  and s.organization_id=target_organization_id and s.device_id=target_device_id for update;
 issued:=date_trunc('second',clock_timestamp());
 if target_grant_expires_at<=issued then return jsonb_build_object('ok',false,'reason','GRANT_EXPIRED');end if;
 state:=public.validate_pos_operator_session_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
 if state->>'ok' is distinct from 'true' then return state;end if;
 if current_session.id is null or current_session.operator_kind<>'INDIVIDUAL_OPERATOR'
  or current_session.employee_id is null or current_session.verification_method<>'ONLINE_PIN'
  or not coalesce(state#>'{session,permissions}','[]'::jsonb)@>'["pos.access","sales.create","payments.accept"]'::jsonb then
  return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');
 end if;
 if target_grant_expires_at>current_session.expires_at then return jsonb_build_object('ok',false,'reason','GRANT_INVALID');end if;
 boot:=public.get_pos_station_bootstrap_v1(target_organization_id,target_device_id,target_secret,target_app_version);
 if boot->>'ok' is distinct from 'true' then return boot;end if;
 if boot#>>'{policy,mode}' is distinct from 'INDIVIDUAL_OPERATOR_PIN' then return jsonb_build_object('ok',false,'reason','OPERATOR_UNAUTHORIZED');end if;
 select * into limits from private.pos_outage_limits l where l.policy_id=current_session.access_policy_id
  and l.organization_id=target_organization_id and l.policy_version=current_session.access_policy_version and l.enabled for share;
 if limits.policy_id is null then return jsonb_build_object('ok',false,'reason','OUTAGE_NOT_CONFIGURED');end if;
 select * into previous from private.pos_outage_permits p where p.organization_id=target_organization_id and p.device_id=target_device_id and p.state='OPEN' for update;
 if previous.id is not null then
  if previous.operator_session_id is distinct from target_session_id or previous.process_nonce is distinct from target_process_nonce then
   return jsonb_build_object('ok',false,'reason','OUTAGE_UNRESOLVED');
  end if;
  if previous.expires_at<=issued then return jsonb_build_object('ok',false,'reason','OUTAGE_EXPIRED');end if;
  if previous.claims->>'policyId' is distinct from current_session.access_policy_id::text
   or (previous.claims->>'policyVersion')::bigint is distinct from current_session.access_policy_version
   or (previous.claims->>'permissionVersion')::bigint is distinct from current_session.permission_version
   or (previous.claims->>'employeeId')::uuid is distinct from current_session.employee_id
   or (previous.claims->>'operatorGrantExpiresAtSec')::bigint<>extract(epoch from target_grant_expires_at)::bigint then
   return jsonb_build_object('ok',false,'reason','PERMISSION_CHANGED');
  end if;
  if not exists(select 1 from public.shifts s where s.id=(previous.claims->>'shiftId')::uuid
   and s.organization_id=target_organization_id and s.store_id=current_session.store_id and s.register_id=current_session.register_id
   and s.opened_by_employee_id=current_session.employee_id and s.closed_at is null) then return jsonb_build_object('ok',false,'reason','SHIFT_CLOSED');end if;
  return jsonb_build_object('ok',true,'permit',previous.claims,'workspaceJson',previous.workspace_json);
 end if;
 -- A closed permit cannot be silently replaced in the same process/session.
 if exists(select 1 from private.pos_outage_permits p where p.organization_id=target_organization_id and p.device_id=target_device_id
  and p.operator_session_id=target_session_id and p.process_nonce=target_process_nonce) then return jsonb_build_object('ok',false,'reason','OUTAGE_UNRESOLVED');end if;
 workspace_response:=private.build_pos_station_outage_workspace_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_session_id);
 if workspace_response->>'ok' is distinct from 'true' then return workspace_response;end if;
 workspace:=workspace_response->'workspace';workspace_text:=workspace::text;
 if workspace->>'currencyCode' is distinct from limits.currency_code or octet_length(workspace_text)>8388608 then
  return jsonb_build_object('ok',false,'reason','OFFLINE_WORKSPACE_UNAVAILABLE');
 end if;
 expires:=least(target_grant_expires_at,current_session.expires_at,issued+pg_catalog.make_interval(secs=>limits.ttl_seconds));
 claims:=jsonb_build_object('version',1,'mode','ACTIVE_PROCESS_CASH_OUTAGE','permitId',target_permit_id,
  'organizationId',target_organization_id,'deviceId',target_device_id,'storeId',current_session.store_id,'registerId',current_session.register_id,
  'employeeId',current_session.employee_id,'operatorSessionId',target_session_id,'operatorKind','INDIVIDUAL_OPERATOR',
  'policyId',current_session.access_policy_id,'policyVersion',current_session.access_policy_version,'permissionVersion',current_session.permission_version,
  'permissionCodes',state#>'{session,permissions}','shiftId',workspace->'shiftId','processNonce',target_process_nonce,
  'workspaceSha256',encode(extensions.digest(convert_to(workspace_text,'UTF8'),'sha256'),'hex'),
  'currencyCode',limits.currency_code,'inventoryPolicy','UNTRACKED_ITEMS_ONLY','paymentKind','CASH',
  'issuedAtSec',extract(epoch from issued)::bigint,'expiresAtSec',extract(epoch from expires)::bigint,
  'operatorGrantExpiresAtSec',extract(epoch from target_grant_expires_at)::bigint,
  'maxSales',limits.max_sales,'maxSaleMinor',limits.max_sale_minor,'maxTotalMinor',limits.max_total_minor);
 insert into private.pos_outage_permits(id,organization_id,device_id,operator_session_id,process_nonce,claims,workspace_json,issued_at,expires_at)
 values(target_permit_id,target_organization_id,target_device_id,target_session_id,target_process_nonce,claims,workspace_text,issued,expires);
 return jsonb_build_object('ok',true,'permit',claims,'workspaceJson',workspace_text);
end;
$issue$;
revoke all on function public.issue_pos_station_outage_permit_v1(uuid,uuid,text,text,uuid,text,uuid,timestamptz)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.issue_pos_station_outage_permit_v1(uuid,uuid,text,text,uuid,text,uuid,timestamptz) to tindio_station_api;
notify pgrst,'reload schema';
commit;
