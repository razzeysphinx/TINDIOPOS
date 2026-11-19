-- TSO-7: authoritative reconnect revalidation for prepared offline authority.
begin;

create function public.revalidate_pos_station_offline_manifest_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_manifest_id uuid, target_verifier_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  station jsonb;
  issuance private.pos_offline_manifest_issuances%rowtype;
  policy public.pos_access_policies%rowtype;
  capability private.pos_device_trusted_time_capabilities%rowtype;
  current_permission_version bigint;
  checked_at timestamptz := date_trunc('second', clock_timestamp());
  revoke_reason text;
  newly_revoked boolean := false;
begin
  if target_manifest_id is null or target_verifier_id is null then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;

  select item.* into issuance from private.pos_offline_manifest_issuances item
  where item.id = target_manifest_id
    and item.verifier_id = target_verifier_id
    and item.organization_id = target_organization_id
    and item.device_id = target_device_id
  for update;
  if issuance.id is null then
    return jsonb_build_object('ok', true, 'state', 'REVOKE',
      'manifestId', target_manifest_id, 'verifierId', target_verifier_id,
      'reason', 'MANIFEST_NOT_CURRENT');
  end if;

  if issuance.revoked_at is not null then revoke_reason := 'MANIFEST_NOT_CURRENT';
  elsif issuance.expires_at <= checked_at then revoke_reason := 'MANIFEST_EXPIRED';
  elsif issuance.store_id <> (station ->> 'storeId')::uuid
    or issuance.register_id <> (station ->> 'registerId')::uuid then
    revoke_reason := 'STATION_CHANGED';
  elsif exists (select 1 from public.pos_operator_sessions session
    where session.id = issuance.operator_session_id
      and session.organization_id = issuance.organization_id
      and session.revoked_at is not null) then revoke_reason := 'SESSION_REVOKED';
  else
    select trusted.* into capability
    from private.pos_device_trusted_time_capabilities trusted
    where trusted.device_id = issuance.device_id
      and trusted.organization_id = issuance.organization_id
      and trusted.capability = 'OFFLINE_POST_REBOOT_TRUSTED_TIME_V1';
    if capability.device_id is null or capability.status <> 'ACTIVE'
      or capability.attestation_id <> issuance.trusted_time_attestation_id
      or capability.revocation_checkpoint <> issuance.revocation_checkpoint then
      revoke_reason := 'TRUST_REVOKED';
    end if;
  end if;

  if revoke_reason is null then
    select current_policy.* into policy from public.pos_access_policies current_policy
    where current_policy.id = issuance.access_policy_id
      and current_policy.organization_id = issuance.organization_id;
    if policy.id is null or policy.access_mode <> 'INDIVIDUAL_OPERATOR_PIN'
      or not policy.offline_unlock_enabled
      or policy.policy_version <> issuance.access_policy_version
      or policy.operator_pin_min_length < 6 then revoke_reason := 'POLICY_CHANGED';
    end if;
  end if;

  if revoke_reason is null and not exists (
    select 1 from public.employees employee
    join public.employee_stores assignment
      on assignment.organization_id = employee.organization_id
        and assignment.employee_id = employee.id
        and assignment.store_id = issuance.store_id
    where employee.id = issuance.employee_id
      and employee.organization_id = issuance.organization_id
      and employee.status = 'active'
  ) then revoke_reason := 'OPERATOR_UNAUTHORIZED'; end if;
  if revoke_reason is null and not private.employee_has_permission(
    issuance.organization_id, issuance.employee_id, 'pos.access') then
    revoke_reason := 'OPERATOR_UNAUTHORIZED';
  end if;
  if revoke_reason is null then
    current_permission_version := private.pos_employee_permission_version(
      issuance.organization_id, issuance.employee_id);
    if current_permission_version is null
      or current_permission_version <> issuance.permission_version then
      revoke_reason := 'PERMISSION_CHANGED';
    end if;
  end if;

  if revoke_reason is not null then
    if issuance.revoked_at is null then
      update private.pos_offline_manifest_issuances item
      set revoked_at = checked_at, revoke_reason = revoke_reason
      where item.id = issuance.id;
      newly_revoked := true;
    end if;
    if newly_revoked then
      insert into private.pos_access_events
        (organization_id, store_id, device_id, operator_session_id,
         actor_employee_id, event_code, reason_code, policy_version)
      values (issuance.organization_id, issuance.store_id, issuance.device_id,
        issuance.operator_session_id, issuance.employee_id,
        'OFFLINE_MANIFEST_REVOKED', revoke_reason, issuance.access_policy_version);
    end if;
    return jsonb_build_object('ok', true, 'state', 'REVOKE',
      'manifestId', issuance.id, 'verifierId', issuance.verifier_id,
      'reason', revoke_reason);
  end if;

  return jsonb_build_object('ok', true, 'state', 'CURRENT',
    'manifestId', issuance.id, 'verifierId', issuance.verifier_id,
    'policyVersion', issuance.access_policy_version,
    'permissionVersion', issuance.permission_version,
    'revocationCheckpoint', issuance.revocation_checkpoint,
    'expiresAt', to_char(issuance.expires_at at time zone 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
end;
$$;

revoke all on function public.revalidate_pos_station_offline_manifest_v1(
  uuid, uuid, text, text, uuid, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
grant execute on function public.revalidate_pos_station_offline_manifest_v1(
  uuid, uuid, text, text, uuid, uuid) to tindio_station_api;

notify pgrst, 'reload schema';
commit;
