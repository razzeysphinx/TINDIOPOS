-- Isolated-branch probe after 0035. The JWT adapter and every fixture roll back.
begin;
create or replace function private.current_identity_subject()
returns text language sql stable security definer set search_path = '' as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '');
$$;

insert into public.profiles (id, full_name, email)
values ('17000000-0000-4000-8000-000000000001', 'TSO Session Manager',
  'tso-session-manager@example.test');
insert into public.organizations (id, name, created_by) values
  ('17000000-0000-4000-8000-000000000002', 'TSO Session Org',
    '17000000-0000-4000-8000-000000000001'),
  ('17000000-0000-4000-8000-000000000003', 'TSO Other Org',
    '17000000-0000-4000-8000-000000000001');
insert into public.employees (id, organization_id, profile_id, employee_number) values
  ('17000000-0000-4000-8000-000000000004',
    '17000000-0000-4000-8000-000000000002',
    '17000000-0000-4000-8000-000000000001', 'TSO_SESSION'),
  ('17000000-0000-4000-8000-00000000000e',
    '17000000-0000-4000-8000-000000000003',
    '17000000-0000-4000-8000-000000000001', 'TSO_OTHER');
insert into public.stores (id, organization_id, name, code) values
  ('17000000-0000-4000-8000-000000000005',
    '17000000-0000-4000-8000-000000000002', 'Assigned Store', 'TSO_SESSION_1'),
  ('17000000-0000-4000-8000-000000000006',
    '17000000-0000-4000-8000-000000000002', 'Unassigned Store', 'TSO_SESSION_2'),
  ('17000000-0000-4000-8000-000000000007',
    '17000000-0000-4000-8000-000000000003', 'Other Org Store', 'TSO_SESSION_3');
insert into public.registers (id, organization_id, store_id, name, code) values
  ('17000000-0000-4000-8000-000000000008',
    '17000000-0000-4000-8000-000000000002',
    '17000000-0000-4000-8000-000000000005', 'Register A', 'TSO_SESSION_REG_1'),
  ('17000000-0000-4000-8000-000000000009',
    '17000000-0000-4000-8000-000000000002',
    '17000000-0000-4000-8000-000000000006', 'Register B', 'TSO_SESSION_REG_2');
insert into public.pos_devices
  (id, organization_id, store_id, register_id, name, registered_by_employee_id) values
  ('17000000-0000-4000-8000-00000000000a',
    '17000000-0000-4000-8000-000000000002',
    '17000000-0000-4000-8000-000000000005',
    '17000000-0000-4000-8000-000000000008', 'Station A',
    '17000000-0000-4000-8000-000000000004'),
  ('17000000-0000-4000-8000-00000000000b',
    '17000000-0000-4000-8000-000000000002',
    '17000000-0000-4000-8000-000000000006',
    '17000000-0000-4000-8000-000000000009', 'Station B',
    '17000000-0000-4000-8000-000000000004');
insert into private.identity_links (provider, provider_subject, profile_id)
values ('supabase', '17000000-0000-4000-8000-000000000001',
  '17000000-0000-4000-8000-000000000001');
insert into public.roles (id, organization_id, name, code)
values ('17000000-0000-4000-8000-00000000000c',
  '17000000-0000-4000-8000-000000000002', 'Device Manager', 'tso_device_manager');
insert into public.role_permissions (organization_id, role_id, permission_code)
values ('17000000-0000-4000-8000-000000000002',
  '17000000-0000-4000-8000-00000000000c', 'devices.manage');
insert into public.employee_roles (organization_id, employee_id, role_id)
values ('17000000-0000-4000-8000-000000000002',
  '17000000-0000-4000-8000-000000000004',
  '17000000-0000-4000-8000-00000000000c');
insert into public.employee_stores (organization_id, employee_id, store_id)
values ('17000000-0000-4000-8000-000000000002',
  '17000000-0000-4000-8000-000000000004',
  '17000000-0000-4000-8000-000000000005');
insert into public.pos_access_policies
  (id, organization_id, store_id, access_mode, created_by_employee_id,
   updated_by_employee_id) values
  ('17000000-0000-4000-8000-00000000000d',
    '17000000-0000-4000-8000-000000000002',
    '17000000-0000-4000-8000-000000000005', 'INDIVIDUAL_OPERATOR_PIN',
    '17000000-0000-4000-8000-000000000004',
    '17000000-0000-4000-8000-000000000004'),
  ('17000000-0000-4000-8000-00000000000f',
    '17000000-0000-4000-8000-000000000002',
    '17000000-0000-4000-8000-000000000006', 'INDIVIDUAL_OPERATOR_PIN',
    '17000000-0000-4000-8000-000000000004',
    '17000000-0000-4000-8000-000000000004');
insert into public.pos_operator_sessions
  (id, organization_id, device_id, store_id, register_id, operator_kind,
   employee_id, access_policy_id, access_policy_version, permission_version,
   verification_method, expires_at) values
  ('17000000-0000-4000-8000-000000000010',
    '17000000-0000-4000-8000-000000000002',
    '17000000-0000-4000-8000-00000000000a',
    '17000000-0000-4000-8000-000000000005',
    '17000000-0000-4000-8000-000000000008', 'INDIVIDUAL_OPERATOR',
    '17000000-0000-4000-8000-000000000004',
    '17000000-0000-4000-8000-00000000000d', 1, 1, 'ONLINE_PIN',
    now() + interval '1 hour'),
  ('17000000-0000-4000-8000-000000000011',
    '17000000-0000-4000-8000-000000000002',
    '17000000-0000-4000-8000-00000000000b',
    '17000000-0000-4000-8000-000000000006',
    '17000000-0000-4000-8000-000000000009', 'INDIVIDUAL_OPERATOR',
    '17000000-0000-4000-8000-000000000004',
    '17000000-0000-4000-8000-00000000000f', 1, 1, 'ONLINE_PIN',
    now() + interval '1 hour');

do $$ begin
  if not has_function_privilege('tindio_authenticated',
    'public.list_pos_station_sessions_back_office_v1(uuid,uuid,integer)', 'EXECUTE')
    or has_function_privilege('tindio_station_api',
      'public.revoke_pos_station_session_back_office_v1(uuid,uuid)', 'EXECUTE')
    or has_table_privilege('tindio_authenticated',
      'public.pos_operator_sessions', 'UPDATE') then
    raise exception 'Back Office session grants are unsafe.';
  end if;
end $$;

select set_config('request.jwt.claims',
  '{"sub":"17000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role tindio_authenticated;
do $$
declare
  org_id uuid := '17000000-0000-4000-8000-000000000002';
  assigned_store uuid := '17000000-0000-4000-8000-000000000005';
  unassigned_store uuid := '17000000-0000-4000-8000-000000000006';
  result jsonb;
begin
  result := public.list_pos_station_sessions_back_office_v1(org_id, null, 50);
  if result ->> 'ok' <> 'true' or jsonb_array_length(result -> 'sessions') <> 1
    or result #>> '{sessions,0,sessionId}' <> '17000000-0000-4000-8000-000000000010'
    or result #>> '{sessions,0,deviceName}' <> 'Station A' then
    raise exception 'Session listing crossed store scope: %', result;
  end if;
  if public.list_pos_station_sessions_back_office_v1(org_id, unassigned_store, 50)
      ->> 'reason' <> 'STORE_SCOPE_INVALID'
    or public.list_pos_station_sessions_back_office_v1(
      '17000000-0000-4000-8000-000000000003', null, 50)
      ->> 'reason' <> 'ACCESS_FORBIDDEN'
    or public.list_pos_station_sessions_back_office_v1(org_id, assigned_store, 101)
      ->> 'reason' <> 'INVALID_REQUEST' then
    raise exception 'Session list guard failed.';
  end if;
  if public.revoke_pos_station_session_back_office_v1(
      org_id, '17000000-0000-4000-8000-000000000011')
      ->> 'reason' <> 'SESSION_NOT_FOUND'
    or public.revoke_pos_station_session_back_office_v1(
      org_id, '17000000-0000-4000-8000-000000000099')
      ->> 'reason' <> 'SESSION_NOT_FOUND' then
    raise exception 'Session revoke scope guard failed.';
  end if;
  result := public.revoke_pos_station_session_back_office_v1(
    org_id, '17000000-0000-4000-8000-000000000010');
  if result ->> 'ok' <> 'true' or result ->> 'alreadyRevoked' <> 'false'
    or result ->> 'revokedAt' is null then
    raise exception 'Session revoke failed: %', result;
  end if;
  result := public.revoke_pos_station_session_back_office_v1(
    org_id, '17000000-0000-4000-8000-000000000010');
  if result ->> 'alreadyRevoked' <> 'true' then
    raise exception 'Session revoke was not idempotent: %', result;
  end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from private.pos_access_events event
      where event.organization_id='17000000-0000-4000-8000-000000000002'
        and event.event_code='BACK_OFFICE_SESSION_REVOKED'
        and event.actor_employee_id='17000000-0000-4000-8000-000000000004') <> 1
    or (select count(*) from private.pos_access_events event
      where event.organization_id='17000000-0000-4000-8000-000000000002'
        and event.event_code='OPERATOR_REVOKED') <> 1 then
    raise exception 'Session revoke audit failed.';
  end if;
end $$;
rollback;
