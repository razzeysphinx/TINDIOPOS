-- Default-off owner approval. No change to staff/manager separation of duties.
create table private.owner_access_policy (
 organization_id uuid primary key references public.organizations(id),
 enabled boolean not null default false, version integer not null default 1,
 updated_at timestamptz not null default now()
);
create table private.owner_action_challenges (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null,
 request_id uuid not null references public.approval_requests(id), employee_id uuid not null,
 digest text not null, policy_version integer not null, expires_at timestamptz not null,
 consumed_at timestamptz, unique(organization_id,request_id)
);
revoke all on private.owner_access_policy, private.owner_action_challenges from public, tindio_authenticated;

create or replace function private.owner_action_digest(approval_row public.approval_requests)
returns text language sql immutable set search_path='' as $digest$ select pg_catalog.encode(extensions.digest(jsonb_build_object('request',(approval_row).id,'organization',(approval_row).organization_id,
  'store',(approval_row).store_id,'register',(approval_row).register_id,'requester',(approval_row).requested_by_employee_id,
  'operation',(approval_row).operation_code,'amount',(approval_row).requested_amount_minor,'reason',(approval_row).reason,
  'payload',(approval_row).request_payload,'expires',(approval_row).expires_at)::text,'sha256'),'hex') $digest$;
revoke all on function private.owner_action_digest(public.approval_requests) from public,tindio_authenticated;

create or replace function public.owner_access_v1(target_organization_id uuid, input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := private.current_employee_id(target_organization_id);
 policy private.owner_access_policy%rowtype;
 request public.approval_requests%rowtype;
 challenge private.owner_action_challenges%rowtype;
 credential private.employee_pin_credentials%rowtype;
 action text := input->>'ownerAction'; fingerprint text; failures integer; nonce uuid;
begin
 if actor is null or not exists (
   select 1 from public.employee_roles er join public.roles r on r.id=er.role_id
    join public.employees e on e.id=er.employee_id and e.organization_id=er.organization_id
    join public.organizations o on o.id=er.organization_id
   where er.organization_id=target_organization_id and er.employee_id=actor
    and r.organization_id=target_organization_id and r.code='owner' and r.is_system
    and e.status='active' and o.status='active'
 ) then return jsonb_build_object('ok',false,'reason','OWNER_REQUIRED'); end if;
 if action not in ('read','save','pending','challenge','approve') or action is null then
   return jsonb_build_object('ok',false,'reason','INVALID_REQUEST'); end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('owner-policy:'||target_organization_id::text,0));
 select * into policy from private.owner_access_policy where organization_id=target_organization_id for update;
 if action='save' then
   if not private.employee_has_permission(target_organization_id,actor,'approvals.manage') then
     return jsonb_build_object('ok',false,'reason','ACCESS_FORBIDDEN'); end if;
   if jsonb_typeof(input->'enabled') is distinct from 'boolean'
     or (input->>'expectedVersion')::integer is distinct from coalesce(policy.version,0) then
     return jsonb_build_object('ok',false,'reason','POLICY_VERSION_CONFLICT'); end if;
   insert into private.owner_access_policy(organization_id,enabled,version)
    values(target_organization_id,(input->>'enabled')::boolean,1)
    on conflict(organization_id) do update set enabled=excluded.enabled,
      version=owner_access_policy.version+1,updated_at=now() returning * into policy;
   perform private.write_audit_log(target_organization_id,'OWNER_ACCESS_POLICY_CHANGED','approvals.manage',
    actor,actor,null,null,null,null,null,jsonb_build_object('enabled',policy.enabled,'version',policy.version));
 end if;
 if action in ('read','save') then return jsonb_build_object('ok',true,'enabled',coalesce(policy.enabled,false),'version',coalesce(policy.version,0)); end if;
 if policy.enabled is distinct from true then return jsonb_build_object('ok',false,'reason','OWNER_POLICY_DISABLED'); end if;
 if action='pending' then
  return jsonb_build_object('ok',true,'enabled',true,'version',policy.version,'requests',coalesce((
   select jsonb_agg(jsonb_build_object('id',p.id,'operation',p.operation_code,'reason',p.reason)) from (
    select ar.* from public.approval_requests ar where ar.organization_id=target_organization_id
     and ar.requested_by_employee_id=actor and ar.status='PENDING' and ar.expires_at>now()
     and ar.operation_code in ('sales.refund','cash.pay_out','inventory.adjust')
     and private.employee_has_permission(target_organization_id,actor,'approvals.authorize')
     and private.employee_has_permission(target_organization_id,actor,private.approval_operation_permission(ar.operation_code))
     and exists(select 1 from public.employee_stores es where es.organization_id=target_organization_id
      and es.employee_id=actor and es.store_id=ar.store_id)
    order by ar.requested_at desc limit 20
   ) p),'[]'::jsonb));
 end if;
 select * into request from public.approval_requests where organization_id=target_organization_id
  and id=(input->>'approvalRequestId')::uuid for update;
 if request.id is null or request.requested_by_employee_id is distinct from actor
  or request.status<>'PENDING' or request.expires_at<=now()
  or request.operation_code not in ('sales.refund','cash.pay_out','inventory.adjust')
  or not private.employee_has_permission(target_organization_id,actor,'approvals.authorize')
  or not private.employee_has_permission(target_organization_id,actor,private.approval_operation_permission(request.operation_code))
  or not exists(select 1 from public.employee_stores es where es.organization_id=target_organization_id
    and es.employee_id=actor and es.store_id=request.store_id)
 then return jsonb_build_object('ok',false,'reason','ACTION_FORBIDDEN'); end if;
 fingerprint := private.owner_action_digest(request);
 if action='challenge' then
  insert into private.owner_action_challenges(organization_id,request_id,employee_id,digest,policy_version,expires_at)
   values(target_organization_id,request.id,actor,fingerprint,policy.version,least(request.expires_at,now()+interval '2 minutes'))
   on conflict(organization_id,request_id) do update set id=gen_random_uuid(),employee_id=excluded.employee_id,
    digest=excluded.digest,policy_version=excluded.policy_version,expires_at=excluded.expires_at,consumed_at=null
   returning * into challenge;
  return jsonb_build_object('ok',true,'enabled',true,'version',policy.version,'challenge',jsonb_build_object(
   'id',challenge.id,'requestId',request.id,'digest',challenge.digest,'operation',request.operation_code,
   'reason',request.reason,'amountMinor',request.requested_amount_minor,'expiresAt',challenge.expires_at,
   'currencyCode',(select o.currency_code from public.organizations o where o.id=target_organization_id)));
 end if;
 select * into challenge from private.owner_action_challenges where id=(input->>'challengeId')::uuid
  and organization_id=target_organization_id and request_id=request.id and employee_id=actor for update;
 if challenge.id is null or challenge.consumed_at is not null or challenge.expires_at<=now()
  or challenge.policy_version<>policy.version or challenge.digest<>fingerprint
  or input->>'digest' is distinct from fingerprint then return jsonb_build_object('ok',false,'reason','PROOF_INVALID'); end if;
 select * into credential from private.employee_pin_credentials where employee_id=actor for update;
 if credential.employee_id is null or credential.locked_until>now() then return jsonb_build_object('ok',false,'reason','PIN_UNAVAILABLE'); end if;
 if coalesce(input->>'pin','') !~ '^[0-9]{6,12}$'
  or credential.pin_hash<>extensions.crypt(input->>'pin',credential.pin_hash) then
  failures := case when credential.failed_window_started_at is null or credential.failed_window_started_at<now()-interval '15 minutes'
   then 1 else credential.failed_attempts+1 end;
  update private.employee_pin_credentials set failed_attempts=least(failures,5),
   failed_window_started_at=case when failures=1 then now() else failed_window_started_at end,
   locked_until=case when failures>=5 then now()+interval '15 minutes' else null end,updated_at=now() where employee_id=actor;
  -- Return, do not raise: rejected attempts must commit the lockout counter.
  return jsonb_build_object('ok',false,'reason','PIN_INVALID');
 end if;
 update private.employee_pin_credentials set failed_attempts=0,failed_window_started_at=null,locked_until=null,updated_at=now() where employee_id=actor;
 update private.owner_action_challenges set consumed_at=now() where id=challenge.id;
 update public.approval_requests set status='APPROVED',approved_by_employee_id=actor,decided_at=now(),updated_at=now()
  where id=request.id and organization_id=target_organization_id;
 perform private.write_audit_log(target_organization_id,'OWNER_ACTION_APPROVED',request.operation_code,
  actor,actor,request.store_id,request.register_id,request.id,request.requested_amount_minor,request.reason,
  jsonb_build_object('challenge_id',challenge.id,'policy_version',policy.version,'payload_digest',fingerprint,'proof','OWNER_PIN'));
 return jsonb_build_object('ok',true,'enabled',true,'version',policy.version);
end $$;
revoke all on function public.owner_access_v1(uuid,jsonb) from public;
grant execute on function public.owner_access_v1(uuid,jsonb) to tindio_authenticated;

-- Revalidate owner proof when the protected operation consumes approval.
create or replace function private.guard_owner_action_consumption() returns trigger
language plpgsql security definer set search_path='' as $guard$
begin
 if new.status='CONSUMED' and old.status is distinct from 'CONSUMED'
  and new.approved_by_employee_id=new.requested_by_employee_id then
  if not exists(select 1 from private.owner_access_policy p
   join private.owner_action_challenges c on c.organization_id=p.organization_id and c.policy_version=p.version
   where p.organization_id=new.organization_id and p.enabled and c.request_id=new.id
    and c.employee_id=new.requested_by_employee_id and c.consumed_at is not null
    and c.expires_at>now() and c.digest=private.owner_action_digest(new))
   or not exists(select 1 from public.employee_roles er join public.roles r on r.id=er.role_id
    join public.employees e on e.id=er.employee_id and e.organization_id=er.organization_id
    join public.organizations o on o.id=er.organization_id
    where er.organization_id=new.organization_id and er.employee_id=new.requested_by_employee_id
     and r.organization_id=new.organization_id and r.code='owner' and r.is_system and e.status='active' and o.status='active')
   or not private.employee_has_permission(new.organization_id,new.requested_by_employee_id,'approvals.authorize')
   or not private.employee_has_permission(new.organization_id,new.requested_by_employee_id,private.approval_operation_permission(new.operation_code))
   or not exists(select 1 from public.employee_stores es where es.organization_id=new.organization_id
    and es.employee_id=new.requested_by_employee_id and es.store_id=new.store_id)
  then raise exception 'Owner action proof expired, changed or was revoked.' using errcode='42501';end if;
 end if;
 return new;
end $guard$;
revoke all on function private.guard_owner_action_consumption() from public,tindio_authenticated;
create trigger guard_upx_owner_action_consumption before update on public.approval_requests
 for each row execute function private.guard_owner_action_consumption();
