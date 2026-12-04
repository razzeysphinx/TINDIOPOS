-- PIN-only employee resolution. Scope is verified before lookup; no employee ID
-- is accepted from the client. Keyed tags avoid hashing every employee per tap.
begin;
create table private.pos_pin_lookup_keys(
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 secret_key bytea not null check(octet_length(secret_key)=32)
);
revoke all on table private.pos_pin_lookup_keys from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
alter table private.employee_pin_credentials add column pos_pin_organization_id uuid,
 add column pos_pin_lookup_tag text check(pos_pin_lookup_tag ~ '^[a-f0-9]{64}$');
create unique index employee_pos_pin_unique_lookup on private.employee_pin_credentials(pos_pin_organization_id,pos_pin_lookup_tag) where pos_pin_lookup_tag is not null;

-- A separate POS-only hash cannot approve an action or authenticate attendance.
-- Keep the existing security/attendance PIN intact.
create or replace function public.set_employee_pos_pin_v1(
 target_organization_id uuid,target_employee_id uuid,target_pin text
) returns jsonb language plpgsql security definer set search_path='' as $pospin$
declare lookup_key bytea; lookup_tag text; actor uuid; credential private.employee_pin_credentials%rowtype;
begin
 actor:=private.current_employee_id(target_organization_id);
 if actor is null or not private.has_permission(target_organization_id,'employees.manage')
   or not private.can_access_employee_store_scope(target_organization_id,target_employee_id)
   or not exists(select 1 from public.organizations o where o.id=target_organization_id and o.status='active')
 then return jsonb_build_object('ok',false,'reason','ACCESS_FORBIDDEN');end if;
 if coalesce(target_pin,'') !~ '^[0-9]{4}$' or not exists(
   select 1 from public.employees e where e.id=target_employee_id
     and e.organization_id=target_organization_id and e.status='active'
 ) then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 if not exists(select 1 from public.pos_access_policies p where p.organization_id=target_organization_id
   and p.store_id is null and p.access_mode='INDIVIDUAL_OPERATOR_PIN'
   and not p.owner_quick_access_enabled and p.operator_pin_min_length=4) then
   return jsonb_build_object('ok',false,'reason','POLICY_NOT_ELIGIBLE');
 end if;
 select * into credential from private.employee_pin_credentials c where c.employee_id=target_employee_id for update;
 if credential.employee_id is null then return jsonb_build_object('ok',false,'reason','SECURITY_PIN_REQUIRED');end if;
 insert into private.pos_pin_lookup_keys(organization_id,secret_key)
   values(target_organization_id,extensions.gen_random_bytes(32)) on conflict do nothing;
 select k.secret_key into lookup_key from private.pos_pin_lookup_keys k where k.organization_id=target_organization_id;
 lookup_tag:=encode(extensions.hmac(convert_to(target_organization_id::text||':'||target_pin,'UTF8'),lookup_key,'sha256'),'hex');
 update private.employee_pin_credentials set pos_pin_organization_id=target_organization_id,pos_pin_lookup_tag=lookup_tag,pos_pin_hash=extensions.crypt(target_pin,extensions.gen_salt('bf',12))
   where employee_id=target_employee_id;
 update public.pos_operator_sessions set revoked_at=now(),revoke_reason='POS_PIN_CHANGED'
   where organization_id=target_organization_id and employee_id=target_employee_id and revoked_at is null;
 perform private.write_audit_log(target_organization_id,'EMPLOYEE_POS_PIN_SET',null,actor,
   target_employee_id,null,null,null,null,null,'{}'::jsonb);
 return jsonb_build_object('ok',true);
exception when unique_violation then return jsonb_build_object('ok',false,'reason','PIN_UNAVAILABLE');
end;
$pospin$;

create or replace function private.invalidate_employee_pos_pin_v1() returns trigger
language plpgsql security definer set search_path='' as $resetpin$
begin
 if new.pin_hash is distinct from old.pin_hash then
   new.pos_pin_hash:=null;new.pin_length:=null;new.pin_length_hash:=null;
   new.pos_pin_lookup_tag:=null;new.pos_pin_organization_id:=null;
 end if;
 return new;
end;
$resetpin$;
create or replace function public.unlock_pos_station_pin_v1(
 target_organization_id uuid,target_device_id uuid,target_secret text,target_app_version text,target_pin text
) returns jsonb language plpgsql security definer set search_path='' as $resolvepin$
declare station jsonb;policy public.pos_access_policies%rowtype;lookup_key bytea;lookup_tag text;actor uuid;actors uuid[];locked boolean;
begin
 station:=public.get_pos_station_bootstrap_v1(target_organization_id,target_device_id,target_secret,target_app_version);
 if station->>'ok' is distinct from 'true' then return station;end if;
 if station#>>'{policy,mode}'='SHARED_LOCATION_PIN' then
   return public.unlock_pos_station_shared_v1(target_organization_id,target_device_id,target_secret,target_app_version,target_pin);
 end if;
 select * into policy from public.pos_access_policies p where p.id=(station#>>'{policy,id}')::uuid
   and p.organization_id=target_organization_id and p.policy_version=(station#>>'{policy,version}')::bigint for share;
 if policy.id is null then return jsonb_build_object('ok',false,'reason','POLICY_CHANGED');end if;
 if private.pos_station_pin_rate_locked(target_organization_id,(station->>'storeId')::uuid,target_device_id) then
   return jsonb_build_object('ok',false,'reason','PIN_LOCKED');end if;
 if policy.access_mode='INDIVIDUAL_OPERATOR_PIN' and policy.operator_pin_min_length=4
   and coalesce(target_pin,'') ~ '^[0-9]{4}$' then
   select k.secret_key into lookup_key from private.pos_pin_lookup_keys k where k.organization_id=target_organization_id;
   if lookup_key is not null then
     lookup_tag:=encode(extensions.hmac(convert_to(target_organization_id::text||':'||target_pin,'UTF8'),lookup_key,'sha256'),'hex');
     select e.id into actor from public.employees e
       join private.employee_pin_credentials c on c.employee_id=e.id and c.pos_pin_hash is not null
         and c.pos_pin_organization_id=target_organization_id and c.pos_pin_lookup_tag=lookup_tag
       join public.employee_stores es on es.employee_id=e.id and es.organization_id=e.organization_id
         and es.store_id=(station->>'storeId')::uuid
       where e.organization_id=target_organization_id and e.status='active'
         and private.employee_has_permission(target_organization_id,e.id,'pos.access');
   end if;
 else
   -- Compatibility for one eligible legacy/owner credential. Multiple legacy
   -- users retain the explicit employee recovery path behind PIN help.
   select array_agg(e.id) into actors from public.employees e
     join public.employee_stores es on es.employee_id=e.id and es.organization_id=e.organization_id
       and es.store_id=(station->>'storeId')::uuid
     where e.organization_id=target_organization_id and e.status='active'
       and private.employee_has_permission(target_organization_id,e.id,'pos.access')
       and (not policy.owner_quick_access_enabled or private.pos_employee_is_owner(target_organization_id,e.id));
   if cardinality(actors)=1 then actor:=actors[1];end if;
 end if;
 if actor is null then
   locked:=private.record_pos_station_pin_failure(target_organization_id,(station->>'storeId')::uuid,target_device_id);
   insert into private.pos_access_events(organization_id,store_id,device_id,event_code,reason_code,policy_version)
     values(target_organization_id,(station->>'storeId')::uuid,target_device_id,'EMPLOYEE_PIN_FAILED',case when locked then 'PIN_LOCKED' else 'PIN_INVALID' end,policy.policy_version);
   return jsonb_build_object('ok',false,'reason',case when locked then 'PIN_LOCKED' else 'PIN_INVALID' end);
 end if;
 return public.unlock_pos_station_employee_v1(target_organization_id,target_device_id,target_secret,target_app_version,actor,target_pin);
end;
$resolvepin$;
revoke all on function public.unlock_pos_station_pin_v1(uuid,uuid,text,text,text) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.unlock_pos_station_pin_v1(uuid,uuid,text,text,text) to tindio_station_api;
CREATE OR REPLACE FUNCTION public.get_pos_station_bootstrap_v1(target_organization_id uuid, target_device_id uuid, target_secret text, target_app_version text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  station record;
  access_policy public.pos_access_policies%rowtype;
  current_session public.pos_operator_sessions%rowtype;
  current_name text;
begin
  if target_organization_id is null or target_device_id is null
    or coalesce(target_secret, '') !~ '^[0-9A-Fa-f]{64}$'
    or nullif(btrim(coalesce(target_app_version, '')), '') is null
    or char_length(target_app_version) > 80 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;

  if not exists (
    select 1 from public.organizations organization
    where organization.id = target_organization_id and organization.status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end if;

  begin
    select verified.device_id, verified.store_id, verified.register_id,
      verified.device_name, verified.app_version
    into station
    from private.verify_pos_device_credential(
      target_organization_id, target_device_id, target_secret, target_app_version
    ) verified;
  exception when insufficient_privilege then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end;

  if station.device_id is null or not exists (
    select 1 from public.registers register_row
    where register_row.id = station.register_id
      and register_row.organization_id = target_organization_id
      and register_row.store_id = station.store_id
      and register_row.is_active
  ) then
    return jsonb_build_object('ok', false, 'reason', 'STATION_BINDING_INVALID');
  end if;

  select policy.* into access_policy
  from public.pos_access_policies policy
  where policy.organization_id = target_organization_id
    and (policy.store_id = station.store_id or policy.store_id is null)
  order by (policy.store_id is not null) desc
  limit 1;

  if access_policy.id is null then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_LOCKED');
  end if;

  select session.* into current_session
  from public.pos_operator_sessions session
  where session.organization_id = target_organization_id
    and session.device_id = station.device_id
    and session.store_id = station.store_id
    and session.register_id = station.register_id
    and session.locked_at is null and session.revoked_at is null
    and session.expires_at > now()
    and session.last_seen_at > now() - make_interval(secs => access_policy.auto_lock_seconds)
    and session.access_policy_id = access_policy.id
    and session.access_policy_version = access_policy.policy_version
  order by session.opened_at desc, session.id desc
  limit 1;

  if access_policy.owner_quick_access_enabled and current_session.id is not null
    and not private.pos_employee_is_owner(target_organization_id,current_session.employee_id) then current_session.id:=null;end if;
  if current_session.id is not null and current_session.employee_id is not null then
    select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
    into current_name
    from public.employees employee
    join public.profiles profile on profile.id = employee.profile_id
    where employee.id = current_session.employee_id
      and employee.organization_id = target_organization_id
      and employee.status = 'active';
    if current_name is null then current_session.id := null; end if;
  end if;

  return jsonb_build_object(
    'ok', true, 'protocolVersion', 1,
    'organizationId', target_organization_id,
    'storeId', station.store_id, 'registerId', station.register_id,
    'deviceId', station.device_id, 'deviceName', station.device_name,
    'policy', jsonb_build_object(
      'id', access_policy.id, 'version', access_policy.policy_version,
      'mode', case when access_policy.owner_quick_access_enabled then 'OWNER_QUICK_ACCESS' else access_policy.access_mode end,
      'pinMinLength', access_policy.operator_pin_min_length, 'pinOnlyEntry', true,
      'pinLength', (select case when c.pin_length_hash=c.pin_hash then c.pin_length else null end from private.pos_shared_pin_credentials c where c.organization_id=target_organization_id and c.store_id=station.store_id and c.revoked_at is null),
      'autoLockSeconds', access_policy.auto_lock_seconds,
      'lockOnBackground', access_policy.lock_on_background,
      'lockAfterCheckout', access_policy.lock_after_checkout,
      'offlineUnlockEnabled', false
    ),
    'currentOperator', case
      when current_session.id is null then null
      when current_session.operator_kind = 'SHARED_LOCATION_OPERATOR' then
        jsonb_build_object('kind', 'SHARED_LOCATION_OPERATOR',
          'employeeId', null, 'displayName', 'Shared location')
      else jsonb_build_object('kind', 'INDIVIDUAL_OPERATOR',
        'employeeId', current_session.employee_id, 'displayName', current_name)
    end
  );
end;
$function$;
commit;
