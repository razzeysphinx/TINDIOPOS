-- Run after 0050 on an isolated branch. TX999 rolls back every fixture row.
do $$
#variable_conflict use_variable
declare
  org_id uuid := '17000000-0000-4000-8000-000000000001';
  profile_id uuid := '17000000-0000-4000-8000-000000000002';
  employee_id uuid := '17000000-0000-4000-8000-000000000003';
  store_id uuid := '17000000-0000-4000-8000-000000000004';
  register_id uuid := '17000000-0000-4000-8000-000000000005';
  device_id uuid := '17000000-0000-4000-8000-000000000006';
  policy_id uuid := '17000000-0000-4000-8000-000000000007';
  role_id uuid := '17000000-0000-4000-8000-000000000008';
  manifest_id uuid := '17000000-0000-4000-8000-000000000009';
  verifier_id uuid := '17000000-0000-4000-8000-000000000010';
  replacement_manifest_id uuid := '17000000-0000-4000-8000-000000000011';
  secret text := repeat('7', 64);
  answer jsonb;
  session_id uuid;
begin
  if not has_function_privilege('tindio_station_api',
      'public.prepare_pos_station_offline_manifest_v1(uuid,uuid,text,text,uuid,uuid,uuid)',
      'EXECUTE')
    or has_function_privilege('tindio_authenticated',
      'public.prepare_pos_station_offline_manifest_v1(uuid,uuid,text,text,uuid,uuid,uuid)',
      'EXECUTE')
    or has_table_privilege('tindio_station_api',
      'private.pos_offline_manifest_issuances', 'SELECT')
    or has_table_privilege('tindio_station_api',
      'private.pos_device_trusted_time_capabilities', 'SELECT') then
    raise exception 'Offline manifest ownership boundary is unsafe.';
  end if;
  if not has_function_privilege('tindio_station_api',
      'public.revalidate_pos_station_offline_manifest_v1(uuid,uuid,text,text,uuid,uuid)',
      'EXECUTE')
    or has_function_privilege('tindio_authenticated',
      'public.revalidate_pos_station_offline_manifest_v1(uuid,uuid,text,text,uuid,uuid)',
      'EXECUTE') then
    raise exception 'Offline manifest revalidation ownership boundary is unsafe.';
  end if;

  begin
    insert into public.profiles (id, full_name, email)
      values (profile_id, 'TSO Offline Operator', 'tso-offline@example.test');
    insert into public.organizations (id, name, created_by)
      values (org_id, 'TSO Offline Org', profile_id);
    insert into public.employees (id, organization_id, profile_id, employee_number)
      values (employee_id, org_id, profile_id, 'TSO_OFFLINE');
    insert into public.stores (id, organization_id, name, code)
      values (store_id, org_id, 'TSO Offline Store', 'TSO_OFFLINE_STORE');
    insert into public.registers (id, organization_id, store_id, name, code)
      values (register_id, org_id, store_id, 'TSO Offline Register', 'TSO_OFFLINE_REG');
    insert into public.pos_devices
      (id, organization_id, store_id, register_id, name, registered_by_employee_id)
      values (device_id, org_id, store_id, register_id, 'TSO Offline Station', employee_id);
    insert into private.pos_device_credentials (device_id, secret_hash)
      values (device_id, extensions.digest(secret, 'sha256'));
    insert into public.pos_access_policies
      (id, organization_id, store_id, access_mode, operator_pin_min_length,
       offline_unlock_enabled, offline_unlock_ttl_seconds,
       created_by_employee_id, updated_by_employee_id)
      values (policy_id, org_id, store_id, 'INDIVIDUAL_OPERATOR_PIN', 6,
        true, 28800, employee_id, employee_id);
    insert into public.roles (id, organization_id, name, code)
      values (role_id, org_id, 'TSO Offline Role', 'tso_offline_role');
    insert into public.role_permissions (organization_id, role_id, permission_code)
      values (org_id, role_id, 'pos.access'),
        (org_id, role_id, 'sales.create'),
        (org_id, role_id, 'payments.accept'),
        (org_id, role_id, 'receipts.view');
    insert into public.employee_roles (organization_id, employee_id, role_id)
      values (org_id, employee_id, role_id);
    insert into public.employee_stores (organization_id, employee_id, store_id)
      values (org_id, employee_id, store_id);
    insert into private.employee_pin_credentials (employee_id, pin_hash)
      values (employee_id, extensions.crypt('123456', extensions.gen_salt('bf', 8)));

    answer := public.unlock_pos_station_employee_v1(
      org_id, device_id, secret, '1.0.0', employee_id, '123456');
    session_id := (answer ->> 'sessionId')::uuid;
    if answer ->> 'ok' <> 'true' then
      raise exception 'Online preparation unlock failed: %', answer;
    end if;

    answer := public.prepare_pos_station_offline_manifest_v1(
      org_id, device_id, secret, '1.0.0', session_id, manifest_id, verifier_id);
    if answer ->> 'reason' <> 'OFFLINE_UNLOCK_UNAVAILABLE' then
      raise exception 'Uncertified trusted time did not fail closed: %', answer;
    end if;

    insert into private.pos_device_trusted_time_capabilities
      (device_id, organization_id, capability, attestation_id,
       trusted_sequence, revocation_checkpoint, certified_at,
       certified_by_employee_id)
      values (device_id, org_id, 'OFFLINE_POST_REBOOT_TRUSTED_TIME_V1',
        'certified-hardware-attestation-1700', 41, 3, now(), employee_id);
    answer := public.prepare_pos_station_offline_manifest_v1(
      org_id, device_id, secret, '1.0.0', session_id, manifest_id, verifier_id);
    if answer ->> 'ok' <> 'true'
      or answer ->> 'manifestId' <> manifest_id::text
      or answer ->> 'employeeId' <> employee_id::text
      or answer ->> 'deviceId' <> device_id::text
      or answer ->> 'operatorKind' <> 'INDIVIDUAL_OPERATOR'
      or answer ->> 'trustedTimeCapability' <> 'OFFLINE_POST_REBOOT_TRUSTED_TIME_V1'
      or (answer ->> 'trustedTimeMinimumSequence')::bigint <> 41
      or (answer ->> 'revocationCheckpoint')::bigint <> 3
      or not (answer -> 'operations') ?& array[
        'CATALOG_READ', 'RECEIPT_READ', 'CASH_SALE_CREATE']
      or (answer ->> 'expiresAtSec')::bigint - (answer ->> 'issuedAtSec')::bigint > 28800
      or not exists (
        select 1 from private.pos_offline_manifest_issuances issuance
        where issuance.id = manifest_id
          and issuance.organization_id = org_id
          and issuance.device_id = device_id
          and issuance.employee_id = employee_id
          and issuance.verifier_id = verifier_id
          and issuance.revoked_at is null)
      or not exists (
        select 1 from private.pos_access_events event
        where event.organization_id = org_id
          and event.event_code = 'OFFLINE_MANIFEST_ISSUED'
          and event.operator_session_id = session_id) then
      raise exception 'Authoritative manifest preparation failed: %', answer;
    end if;

    answer := public.prepare_pos_station_offline_manifest_v1(
      org_id, device_id, secret, '1.0.0', session_id,
      replacement_manifest_id, verifier_id);
    if answer ->> 'ok' <> 'true'
      or not exists (
        select 1 from private.pos_offline_manifest_issuances issuance
        where issuance.id = manifest_id
          and issuance.revoked_at is not null
          and issuance.revoke_reason = 'REPLACED') then
      raise exception 'Manifest replacement did not revoke prior authority: %', answer;
    end if;

    answer := public.revalidate_pos_station_offline_manifest_v1(
      org_id, device_id, secret, '1.0.0', replacement_manifest_id, verifier_id);
    if answer ->> 'state' <> 'CURRENT'
      or (answer ->> 'policyVersion')::bigint < 1
      or (answer ->> 'permissionVersion')::bigint < 1
      or (answer ->> 'revocationCheckpoint')::bigint <> 3 then
      raise exception 'Current manifest did not revalidate: %', answer;
    end if;

    delete from public.role_permissions permission
    where permission.organization_id = org_id
      and permission.role_id = role_id
      and permission.permission_code = 'receipts.view';
    answer := public.revalidate_pos_station_offline_manifest_v1(
      org_id, device_id, secret, '1.0.0', replacement_manifest_id, verifier_id);
    if answer ->> 'state' <> 'REVOKE'
      or answer ->> 'reason' <> 'PERMISSION_CHANGED'
      or not exists (
        select 1 from private.pos_offline_manifest_issuances issuance
        where issuance.id = replacement_manifest_id
          and issuance.revoked_at is not null
          and issuance.revoke_reason = 'PERMISSION_CHANGED')
      or not exists (
        select 1 from private.pos_access_events event
        where event.organization_id = org_id
          and event.event_code = 'OFFLINE_MANIFEST_REVOKED'
          and event.reason_code = 'PERMISSION_CHANGED') then
      raise exception 'Permission drift did not revoke offline authority: %', answer;
    end if;
    answer := public.prepare_pos_station_offline_manifest_v1(
      org_id, device_id, secret, '1.0.0', session_id,
      gen_random_uuid(), gen_random_uuid());
    if answer ->> 'reason' <> 'PERMISSION_CHANGED' then
      raise exception 'Permission change did not stop preparation: %', answer;
    end if;

    raise exception 'rollback fixture' using errcode = 'TX999';
  exception when sqlstate 'TX999' then
    null;
  end;

  if exists (select 1 from public.organizations where id = org_id)
    or exists (select 1 from private.pos_offline_manifest_issuances
      where organization_id = org_id)
    or exists (select 1 from private.pos_device_trusted_time_capabilities
      where organization_id = org_id)
    or exists (select 1 from private.pos_access_events where organization_id = org_id) then
    raise exception 'TSO-7 probe leaked fixture rows.';
  end if;
end;
$$;
