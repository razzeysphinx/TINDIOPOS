-- TSO-7: authoritative, dormant preparation for signed offline manifests.
-- The database returns bounded claims only. It never stores or returns a PIN,
-- PIN hash, local verifier, signing key, or trusted-time evidence payload.
begin;

create table private.pos_device_trusted_time_capabilities (
  device_id uuid not null,
  organization_id uuid not null,
  capability text not null check (capability = 'OFFLINE_POST_REBOOT_TRUSTED_TIME_V1'),
  attestation_id text not null check (char_length(attestation_id) between 16 and 512),
  trusted_sequence bigint not null check (trusted_sequence >= 0),
  revocation_checkpoint bigint not null default 1 check (revocation_checkpoint > 0),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REVOKED')),
  certified_at timestamptz not null,
  certified_by_employee_id uuid not null,
  revoked_at timestamptz,
  revoke_reason text check (revoke_reason is null or char_length(revoke_reason) between 2 and 100),
  primary key (device_id, capability),
  constraint pos_device_trusted_time_device_fk foreign key (device_id, organization_id)
    references public.pos_devices (id, organization_id) on delete restrict,
  constraint pos_device_trusted_time_certifier_fk foreign key
    (certified_by_employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict,
  constraint pos_device_trusted_time_revocation_check check
    ((status = 'ACTIVE' and revoked_at is null and revoke_reason is null)
      or (status = 'REVOKED' and revoked_at is not null and revoke_reason is not null))
);

create table private.pos_offline_manifest_issuances (
  id uuid primary key,
  organization_id uuid not null,
  device_id uuid not null,
  store_id uuid not null,
  register_id uuid not null,
  operator_session_id uuid not null,
  employee_id uuid not null,
  access_policy_id uuid not null,
  access_policy_version bigint not null check (access_policy_version > 0),
  permission_version bigint not null check (permission_version > 0),
  verifier_id uuid not null,
  trusted_time_attestation_id text not null check
    (char_length(trusted_time_attestation_id) between 16 and 512),
  trusted_time_minimum_sequence bigint not null check (trusted_time_minimum_sequence >= 0),
  revocation_checkpoint bigint not null check (revocation_checkpoint > 0),
  operations text[] not null check
    (cardinality(operations) between 1 and 3
      and operations <@ array['CATALOG_READ', 'RECEIPT_READ', 'CASH_SALE_CREATE']::text[]),
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoke_reason text check (revoke_reason is null or char_length(revoke_reason) between 2 and 100),
  constraint pos_offline_manifest_device_fk foreign key (device_id, organization_id)
    references public.pos_devices (id, organization_id) on delete restrict,
  constraint pos_offline_manifest_store_fk foreign key (store_id, organization_id)
    references public.stores (id, organization_id) on delete restrict,
  constraint pos_offline_manifest_register_fk foreign key (register_id, organization_id)
    references public.registers (id, organization_id) on delete restrict,
  constraint pos_offline_manifest_session_fk foreign key (operator_session_id, organization_id)
    references public.pos_operator_sessions (id, organization_id) on delete restrict,
  constraint pos_offline_manifest_employee_fk foreign key (employee_id, organization_id)
    references public.employees (id, organization_id) on delete restrict,
  constraint pos_offline_manifest_policy_fk foreign key (access_policy_id, organization_id)
    references public.pos_access_policies (id, organization_id) on delete restrict,
  constraint pos_offline_manifest_time_check check
    (expires_at > issued_at and expires_at <= issued_at + interval '8 hours'),
  constraint pos_offline_manifest_revocation_check check
    ((revoked_at is null and revoke_reason is null)
      or (revoked_at is not null and revoke_reason is not null))
);

create index pos_offline_manifest_active_device_idx
  on private.pos_offline_manifest_issuances (organization_id, device_id, expires_at)
  where revoked_at is null;

alter table private.pos_device_trusted_time_capabilities enable row level security;
alter table private.pos_offline_manifest_issuances enable row level security;
revoke all on table private.pos_device_trusted_time_capabilities,
  private.pos_offline_manifest_issuances
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;

create function public.prepare_pos_station_offline_manifest_v1(
  target_organization_id uuid, target_device_id uuid, target_secret text,
  target_app_version text, target_session_id uuid, target_manifest_id uuid,
  target_verifier_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  station jsonb;
  operator_session public.pos_operator_sessions%rowtype;
  access_policy public.pos_access_policies%rowtype;
  capability private.pos_device_trusted_time_capabilities%rowtype;
  current_permission_version bigint;
  current_permissions text[];
  allowed_operations text[] := array['CATALOG_READ']::text[];
  actor_name text;
  issued_at timestamptz := date_trunc('second', clock_timestamp());
  expires_at timestamptz;
begin
  if target_session_id is null or target_manifest_id is null or target_verifier_id is null then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  station := public.get_pos_station_bootstrap_v1(
    target_organization_id, target_device_id, target_secret, target_app_version);
  if station ->> 'ok' <> 'true' then return station; end if;

  select session.* into operator_session from public.pos_operator_sessions session
  where session.id = target_session_id
    and session.organization_id = target_organization_id
    and session.device_id = target_device_id
    and session.store_id = (station ->> 'storeId')::uuid
    and session.register_id = (station ->> 'registerId')::uuid
  for update;
  if operator_session.id is null then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_INVALID');
  end if;
  if operator_session.revoked_at is not null or operator_session.locked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_REVOKED');
  end if;
  if operator_session.expires_at <= issued_at then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_EXPIRED');
  end if;
  if operator_session.verification_method <> 'ONLINE_PIN'
    or operator_session.operator_kind <> 'INDIVIDUAL_OPERATOR'
    or operator_session.employee_id is null then
    return jsonb_build_object('ok', false, 'reason', 'OFFLINE_UNLOCK_UNAVAILABLE');
  end if;

  select policy.* into access_policy from public.pos_access_policies policy
  where policy.id = (station #>> '{policy,id}')::uuid
    and policy.organization_id = target_organization_id
  for share;
  if access_policy.id is null
    or access_policy.access_mode <> 'INDIVIDUAL_OPERATOR_PIN'
    or operator_session.access_policy_id <> access_policy.id
    or operator_session.access_policy_version <> access_policy.policy_version then
    return jsonb_build_object('ok', false, 'reason', 'POLICY_CHANGED');
  end if;
  if not access_policy.offline_unlock_enabled
    or access_policy.offline_unlock_ttl_seconds <= 0
    or access_policy.offline_unlock_ttl_seconds > 28800
    or access_policy.operator_pin_min_length < 6 then
    return jsonb_build_object('ok', false, 'reason', 'OFFLINE_UNLOCK_UNAVAILABLE');
  end if;
  if operator_session.last_seen_at <= issued_at
    - make_interval(secs => access_policy.auto_lock_seconds) then
    update public.pos_operator_sessions set locked_at = issued_at
      where id = operator_session.id and locked_at is null;
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_LOCKED');
  end if;
  if not exists (
    select 1 from public.employees employee
    join public.employee_stores assignment
      on assignment.organization_id = employee.organization_id
        and assignment.employee_id = employee.id
        and assignment.store_id = operator_session.store_id
    where employee.id = operator_session.employee_id
      and employee.organization_id = target_organization_id
      and employee.status = 'active'
  ) or not private.employee_has_permission(
    target_organization_id, operator_session.employee_id, 'pos.access') then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;

  current_permission_version := private.pos_employee_permission_version(
    target_organization_id, operator_session.employee_id);
  if current_permission_version is null
    or current_permission_version <> operator_session.permission_version then
    return jsonb_build_object('ok', false, 'reason', 'PERMISSION_CHANGED');
  end if;
  select coalesce(array_agg(distinct permission.permission_code order by permission.permission_code), '{}'::text[])
    into current_permissions
  from public.employee_roles employee_role
  join public.role_permissions permission
    on permission.organization_id = employee_role.organization_id
      and permission.role_id = employee_role.role_id
  where employee_role.organization_id = target_organization_id
    and employee_role.employee_id = operator_session.employee_id;
  if 'receipts.view' = any(current_permissions) then
    allowed_operations := array_append(allowed_operations, 'RECEIPT_READ');
  end if;
  if 'sales.create' = any(current_permissions)
    and 'payments.accept' = any(current_permissions) then
    allowed_operations := array_append(allowed_operations, 'CASH_SALE_CREATE');
  end if;

  select trusted.* into capability
  from private.pos_device_trusted_time_capabilities trusted
  where trusted.organization_id = target_organization_id
    and trusted.device_id = target_device_id
    and trusted.capability = 'OFFLINE_POST_REBOOT_TRUSTED_TIME_V1'
    and trusted.status = 'ACTIVE'
  for update;
  if capability.device_id is null then
    return jsonb_build_object('ok', false, 'reason', 'OFFLINE_UNLOCK_UNAVAILABLE');
  end if;
  expires_at := least(
    issued_at + make_interval(secs => access_policy.offline_unlock_ttl_seconds),
    operator_session.expires_at);
  if expires_at <= issued_at then
    return jsonb_build_object('ok', false, 'reason', 'GRANT_EXPIRED');
  end if;

  update private.pos_offline_manifest_issuances issuance
  set revoked_at = issued_at, revoke_reason = 'REPLACED'
  where issuance.organization_id = target_organization_id
    and issuance.device_id = target_device_id
    and issuance.employee_id = operator_session.employee_id
    and issuance.revoked_at is null and issuance.expires_at > issued_at;
  insert into private.pos_offline_manifest_issuances
    (id, organization_id, device_id, store_id, register_id,
     operator_session_id, employee_id, access_policy_id, access_policy_version,
     permission_version, verifier_id, trusted_time_attestation_id,
     trusted_time_minimum_sequence, revocation_checkpoint, operations,
     issued_at, expires_at)
  values
    (target_manifest_id, target_organization_id, target_device_id,
     operator_session.store_id, operator_session.register_id,
     operator_session.id, operator_session.employee_id, access_policy.id,
     access_policy.policy_version, current_permission_version,
     target_verifier_id, capability.attestation_id, capability.trusted_sequence,
     capability.revocation_checkpoint, allowed_operations, issued_at, expires_at);
  insert into private.pos_access_events
    (organization_id, store_id, device_id, operator_session_id,
     actor_employee_id, event_code, policy_version)
  values (target_organization_id, operator_session.store_id, target_device_id,
    operator_session.id, operator_session.employee_id,
    'OFFLINE_MANIFEST_ISSUED', access_policy.policy_version);

  select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
    into actor_name
  from public.employees employee
  join public.profiles profile on profile.id = employee.profile_id
  where employee.id = operator_session.employee_id
    and employee.organization_id = target_organization_id;
  return jsonb_build_object(
    'ok', true, 'version', 1, 'manifestId', target_manifest_id,
    'organizationId', target_organization_id,
    'storeId', operator_session.store_id, 'registerId', operator_session.register_id,
    'deviceId', target_device_id, 'operatorKind', 'INDIVIDUAL_OPERATOR',
    'employeeId', operator_session.employee_id, 'displayName', actor_name,
    'policyId', access_policy.id, 'policyVersion', access_policy.policy_version,
    'permissionVersion', current_permission_version,
    'permissionCodes', to_jsonb(current_permissions),
    'verifierId', target_verifier_id,
    'issuedAtSec', extract(epoch from issued_at)::bigint,
    'expiresAtSec', extract(epoch from expires_at)::bigint,
    'revocationCheckpoint', capability.revocation_checkpoint,
    'trustedTimeCapability', capability.capability,
    'trustedTimeAttestationId', capability.attestation_id,
    'trustedTimeMinimumSequence', capability.trusted_sequence,
    'operations', to_jsonb(allowed_operations));
end;
$$;

revoke all on function public.prepare_pos_station_offline_manifest_v1(
  uuid, uuid, text, text, uuid, uuid, uuid)
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
grant execute on function public.prepare_pos_station_offline_manifest_v1(
  uuid, uuid, text, text, uuid, uuid, uuid) to tindio_station_api;

notify pgrst, 'reload schema';
commit;
