-- Optional PIN uses existing account authorization; device credentials alone never authorize account POS.
begin;
alter table public.pos_access_policies add column pin_required boolean not null default true;
alter table public.pos_access_policies add constraint pos_optional_pin_individual_only check
 (pin_required or (access_mode='INDIVIDUAL_OPERATOR_PIN' and not owner_quick_access_enabled and not offline_unlock_enabled));

create function private.guard_pos_pin_requirement() returns trigger
language plpgsql security definer set search_path='' as $$
declare organization_policy public.pos_access_policies%rowtype;
begin
 if new.owner_quick_access_enabled or new.access_mode<>'INDIVIDUAL_OPERATOR_PIN' then new.pin_required:=true;end if;
 if new.store_id is not null then
  select * into organization_policy from public.pos_access_policies
   where organization_id=new.organization_id and store_id is null for update;
  if not new.pin_required and (organization_policy.id is null or organization_policy.pin_required) then
   raise exception 'Location cannot disable an organization PIN requirement.' using errcode='23514';end if;
 elsif new.pin_required and exists(select 1 from public.pos_access_policies p
   where p.organization_id=new.organization_id and p.store_id is not null and not p.pin_required) then
  raise exception 'Review location PIN overrides before requiring organization PIN.' using errcode='23514';
 end if;
 if tg_op='UPDATE' and new.pin_required is distinct from old.pin_required and new.policy_version<=old.policy_version then
  new.policy_version:=old.policy_version+1;end if;
 return new;
end;
$$;
revoke all on function private.guard_pos_pin_requirement() from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
create trigger guard_pos_pin_requirement before insert or update on public.pos_access_policies
 for each row execute function private.guard_pos_pin_requirement();

create or replace function private.pos_access_policy_summary_v1(
  target_policy public.pos_access_policies
) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', target_policy.id,
    'organizationId', target_policy.organization_id,
    'storeId', target_policy.store_id,
    'mode', case when target_policy.owner_quick_access_enabled then 'OWNER_QUICK_ACCESS' else target_policy.access_mode end,
    'pinMinLength', target_policy.operator_pin_min_length,
    'pinRequired', target_policy.pin_required,
    'autoLockSeconds', target_policy.auto_lock_seconds,
    'lockOnBackground', target_policy.lock_on_background,
    'lockAfterCheckout', target_policy.lock_after_checkout,
    'offlineUnlockEnabled', target_policy.offline_unlock_enabled,
    'sharedPermissionProfileId', target_policy.shared_permission_profile_id,
    'allowSharedDrawerSales', target_policy.allow_shared_drawer_sales,
    'version', target_policy.policy_version,
    'updatedAt', target_policy.updated_at);
$$;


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
      'pinRequired', access_policy.pin_required,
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

create function public.save_pos_individual_access_policy_v2(
 target_organization_id uuid,target_store_id uuid,target_pin_min_length integer,
 target_auto_lock_seconds integer,target_lock_on_background boolean,target_lock_after_checkout boolean,
 target_expected_version bigint,target_pin_required boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;saved_policy public.pos_access_policies%rowtype;
begin
 if target_pin_required is null then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
 -- The v1 RPC retains account permission, store scope, organization locking,
 -- owner-policy guard, optimistic version and all existing safety ceilings.
 result:=public.save_pos_individual_access_policy_v1(target_organization_id,target_store_id,
  target_pin_min_length,target_auto_lock_seconds,target_lock_on_background,target_lock_after_checkout,target_expected_version);
 if result->>'ok' is distinct from 'true' then return result;end if;
 if result#>>'{policy,mode}' is distinct from 'INDIVIDUAL_OPERATOR_PIN' then
  raise exception 'Owner access requires PIN.' using errcode='23514';end if;
 update public.pos_access_policies set pin_required=target_pin_required,updated_at=now()
 where id=(result#>>'{policy,id}')::uuid and organization_id=target_organization_id
 and pin_required is distinct from target_pin_required
 returning * into saved_policy;
 if not found then select * into saved_policy from public.pos_access_policies
  where id=(result#>>'{policy,id}')::uuid and organization_id=target_organization_id;end if;
 perform private.write_audit_log(target_organization_id,'STATION_PIN_REQUIREMENT_CHANGED','settings.manage',
  private.current_employee_id(target_organization_id),private.current_employee_id(target_organization_id),
  target_store_id,null,null,null,null,jsonb_build_object('pin_required',saved_policy.pin_required,'policy_version',saved_policy.policy_version));
 return jsonb_build_object('ok',true,'policy',private.pos_access_policy_summary_v1(saved_policy));
exception when insufficient_privilege then return jsonb_build_object('ok',false,'reason','ACCESS_FORBIDDEN');
 when check_violation then return jsonb_build_object('ok',false,'reason','POLICY_CEILING');
end;
$$;
revoke all on function public.save_pos_individual_access_policy_v2(uuid,uuid,integer,integer,boolean,boolean,bigint,boolean)
 from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.save_pos_individual_access_policy_v2(uuid,uuid,integer,integer,boolean,boolean,bigint,boolean) to tindio_authenticated;
notify pgrst,'reload schema';
commit;
