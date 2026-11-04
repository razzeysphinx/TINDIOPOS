-- Run on an isolated branch after 0034. All fixture rows roll back.
-- Direct owner connections have no Data API JWT, so this transaction uses
-- the same provider contract with a local claim only for the SQL fixture.
begin;

create or replace function private.current_identity_subject()
returns text language sql stable security definer set search_path = '' as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '');
$$;

insert into public.profiles (id, full_name, email)
values ('16000000-0000-4000-8000-000000000001', 'TSO Policy Manager',
  'tso-policy-manager@example.test');
insert into public.organizations (id, name, created_by)
values
  ('16000000-0000-4000-8000-000000000002', 'TSO Policy Org',
   '16000000-0000-4000-8000-000000000001'),
  ('16000000-0000-4000-8000-000000000003', 'TSO Other Org',
   '16000000-0000-4000-8000-000000000001');
insert into public.employees (id, organization_id, profile_id, employee_number)
values ('16000000-0000-4000-8000-000000000004',
  '16000000-0000-4000-8000-000000000002',
  '16000000-0000-4000-8000-000000000001', 'TSO_POLICY');
insert into public.stores (id, organization_id, name, code)
values
  ('16000000-0000-4000-8000-000000000005',
   '16000000-0000-4000-8000-000000000002', 'TSO Policy Store', 'TSO_POLICY'),
  ('16000000-0000-4000-8000-000000000006',
   '16000000-0000-4000-8000-000000000003', 'TSO Other Store', 'TSO_OTHER');
insert into private.identity_links (provider, provider_subject, profile_id)
values ('supabase', '16000000-0000-4000-8000-000000000001',
  '16000000-0000-4000-8000-000000000001');
insert into public.roles (id, organization_id, name, code)
values ('16000000-0000-4000-8000-000000000007',
  '16000000-0000-4000-8000-000000000002', 'TSO Policy Role', 'tso_policy');
insert into public.role_permissions (organization_id, role_id, permission_code)
values ('16000000-0000-4000-8000-000000000002',
  '16000000-0000-4000-8000-000000000007', 'settings.manage');
insert into public.employee_roles (organization_id, employee_id, role_id)
values ('16000000-0000-4000-8000-000000000002',
  '16000000-0000-4000-8000-000000000004',
  '16000000-0000-4000-8000-000000000007');
insert into public.employee_stores (organization_id, employee_id, store_id)
values ('16000000-0000-4000-8000-000000000002',
  '16000000-0000-4000-8000-000000000004',
  '16000000-0000-4000-8000-000000000005');

do $$
begin
  if not has_function_privilege('tindio_authenticated',
    'public.save_pos_individual_access_policy_v1(uuid,uuid,integer,integer,boolean,boolean,bigint)',
    'EXECUTE')
    or has_function_privilege('tindio_station_api',
      'public.save_pos_individual_access_policy_v1(uuid,uuid,integer,integer,boolean,boolean,bigint)',
      'EXECUTE')
    or has_table_privilege('tindio_authenticated',
      'public.pos_access_policies', 'UPDATE') then
    raise exception 'TSO policy role grants are unsafe.';
  end if;
end;
$$;

select set_config('request.jwt.claims',
  '{"sub":"16000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
begin
  if private.current_employee_id('16000000-0000-4000-8000-000000000002')
      is distinct from '16000000-0000-4000-8000-000000000004'::uuid then
    raise exception 'Policy fixture identity failed.';
  end if;
  if not private.has_permission('16000000-0000-4000-8000-000000000002',
      'settings.manage') then
    raise exception 'Policy fixture permission failed.';
  end if;
end;
$$;
set local role tindio_authenticated;

do $$
declare
  org_id uuid := '16000000-0000-4000-8000-000000000002';
  store_id uuid := '16000000-0000-4000-8000-000000000005';
  other_store uuid := '16000000-0000-4000-8000-000000000006';
  result jsonb;
begin
  result := public.save_pos_individual_access_policy_v1(
    org_id, null, 6, 300, true, false, null);
  if result ->> 'ok' <> 'true' or result #>> '{policy,version}' <> '1' then
    raise exception 'Organization default save failed: %', result;
  end if;
  result := public.save_pos_individual_access_policy_v1(
    org_id, store_id, 7, 180, true, true, null);
  if result ->> 'ok' <> 'true' then
    raise exception 'Store override save failed: %', result;
  end if;
  result := public.get_pos_access_policy_configuration_v1(org_id, store_id);
  if result ->> 'ok' <> 'true'
    or result #>> '{organizationPolicy,pinMinLength}' <> '6'
    or result #>> '{effectivePolicy,pinMinLength}' <> '7'
    or result #>> '{storeOverride,autoLockSeconds}' <> '180' then
    raise exception 'Policy inheritance read failed: %', result;
  end if;
  if public.save_pos_individual_access_policy_v1(
    org_id, store_id, 5, 180, true, true, 1) ->> 'reason' <> 'INVALID_REQUEST'
    or public.save_pos_individual_access_policy_v1(
      org_id, store_id, 6, 400, true, true, 1) ->> 'reason' <> 'POLICY_CEILING'
    or public.save_pos_individual_access_policy_v1(
      org_id, store_id, 7, 180, true, true, 999) ->> 'reason'
      <> 'POLICY_VERSION_CONFLICT' then
    raise exception 'Policy bounds, ceiling, or version check failed.';
  end if;
  if public.save_pos_individual_access_policy_v1(
    org_id, null, 8, 120, true, false, 1) ->> 'reason' <> 'POLICY_CEILING' then
    raise exception 'Organization update weakened a live store override.';
  end if;
  if public.save_pos_individual_access_policy_v1(
    org_id, other_store, 7, 180, true, true, null) ->> 'reason'
    <> 'STORE_SCOPE_INVALID'
    or public.get_pos_access_policy_configuration_v1(org_id, other_store)
      ->> 'reason' <> 'STORE_SCOPE_INVALID'
    or public.get_pos_access_policy_configuration_v1(
      '16000000-0000-4000-8000-000000000003', null) ->> 'reason'
      <> 'ACCESS_FORBIDDEN' then
    raise exception 'Tenant or store scope check failed.';
  end if;
  result := public.save_pos_individual_access_policy_v1(
    org_id, store_id, 8, 100, true, true, 1);
  if result #>> '{policy,version}' <> '2' then
    raise exception 'Store policy version did not advance: %', result;
  end if;
  result := public.save_pos_individual_access_policy_v1(
    org_id, null, 8, 120, true, false, 1);
  if result #>> '{policy,version}' <> '2' then
    raise exception 'Organization policy version did not advance: %', result;
  end if;
end;
$$;

reset role;
do $$
begin
  if (select count(*) from private.pos_access_events event
      where event.organization_id = '16000000-0000-4000-8000-000000000002'
        and event.event_code in ('POLICY_CREATED', 'POLICY_UPDATED')) <> 4
    or exists (select 1 from public.pos_access_policies policy
      where policy.organization_id = '16000000-0000-4000-8000-000000000002'
        and (policy.offline_unlock_enabled or policy.allow_shared_drawer_sales)) then
    raise exception 'Policy audit or offline/shared guard failed.';
  end if;
end;
$$;

rollback;
