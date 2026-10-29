-- Run only on an isolated branch after canonical migrations through 0021.
-- All fixtures and the temporary assertion helper are rolled back.
begin;

create function pg_temp.tso_expect_failure(command text, expected_state text)
returns void language plpgsql as $$
begin
  execute command;
  raise exception 'Expected SQLSTATE %, but statement succeeded', expected_state using errcode = 'P0001';
exception when others then
  if sqlstate = 'P0001' or sqlstate <> expected_state then raise; end if;
end;
$$;

insert into public.profiles (id, full_name, email) values
  ('00000000-0000-4000-8000-000000000101', 'TSO Test One', 'tso1@example.test'),
  ('00000000-0000-4000-8000-000000000102', 'TSO Test Two', 'tso2@example.test');
insert into public.organizations (id, name, created_by) values
  ('00000000-0000-4000-8000-000000000201', 'TSO Test Org One', '00000000-0000-4000-8000-000000000101'),
  ('00000000-0000-4000-8000-000000000202', 'TSO Test Org Two', '00000000-0000-4000-8000-000000000102');
insert into public.employees (id, organization_id, profile_id, employee_number) values
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000101', 'TSO_TEST_1'),
  ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000102', 'TSO_TEST_2');
insert into public.stores (id, organization_id, name, code) values
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000201', 'TSO Store One', 'TSO_STORE_1'),
  ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000201', 'TSO Store Two', 'TSO_STORE_2'),
  ('00000000-0000-4000-8000-000000000403', '00000000-0000-4000-8000-000000000202', 'TSO Store Three', 'TSO_STORE_3');
insert into public.registers (id, organization_id, store_id, name, code) values
  ('00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000401', 'TSO Register One', 'TSO_REG_1'),
  ('00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000402', 'TSO Register Two', 'TSO_REG_2'),
  ('00000000-0000-4000-8000-000000000503', '00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000403', 'TSO Register Three', 'TSO_REG_3');
insert into public.pos_devices (id, organization_id, store_id, register_id, name, registered_by_employee_id) values
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000501', 'TSO Station One', '00000000-0000-4000-8000-000000000301');
insert into public.pos_access_policies (id, organization_id, store_id, access_mode, created_by_employee_id, updated_by_employee_id) values
  ('00000000-0000-4000-8000-000000000701', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000401', 'INDIVIDUAL_OPERATOR_PIN', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000301'),
  ('00000000-0000-4000-8000-000000000702', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000402', 'INDIVIDUAL_OPERATOR_PIN', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000301'),
  ('00000000-0000-4000-8000-000000000703', '00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000403', 'INDIVIDUAL_OPERATOR_PIN', '00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000302');
insert into public.pos_shared_permission_profiles (id, organization_id, name, created_by_employee_id, updated_by_employee_id) values
  ('00000000-0000-4000-8000-000000000901', '00000000-0000-4000-8000-000000000201', 'TSO Test Profile', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000301');
insert into public.pos_operator_sessions
  (id, organization_id, device_id, store_id, register_id, operator_kind, employee_id,
   access_policy_id, access_policy_version, permission_version, verification_method, expires_at)
values
  ('00000000-0000-4000-8000-000000000801', '00000000-0000-4000-8000-000000000201',
   '00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000401',
   '00000000-0000-4000-8000-000000000501', 'INDIVIDUAL_OPERATOR',
   '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000701',
   1, 1, 'ONLINE_PIN', now() + interval '5 minutes');

-- Session issuance rejects wrong store, stale policy, and cross-tenant device.
select pg_temp.tso_expect_failure($sql$
  insert into public.pos_operator_sessions
    (organization_id, device_id, store_id, register_id, operator_kind, employee_id,
     access_policy_id, access_policy_version, permission_version, verification_method, expires_at)
  values ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000601',
    '00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000502',
    'INDIVIDUAL_OPERATOR', '00000000-0000-4000-8000-000000000301',
    '00000000-0000-4000-8000-000000000702', 1, 1, 'ONLINE_PIN', now() + interval '5 minutes')
$sql$, '23514');
select pg_temp.tso_expect_failure($sql$
  insert into public.pos_operator_sessions
    (organization_id, device_id, store_id, register_id, operator_kind, employee_id,
     access_policy_id, access_policy_version, permission_version, verification_method, expires_at)
  values ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000601',
    '00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000501',
    'INDIVIDUAL_OPERATOR', '00000000-0000-4000-8000-000000000301',
    '00000000-0000-4000-8000-000000000701', 2, 1, 'ONLINE_PIN', now() + interval '5 minutes')
$sql$, '23514');
select pg_temp.tso_expect_failure($sql$
  insert into public.pos_operator_sessions
    (organization_id, device_id, store_id, register_id, operator_kind, employee_id,
     access_policy_id, access_policy_version, permission_version, verification_method, expires_at)
  values ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000601',
    '00000000-0000-4000-8000-000000000403', '00000000-0000-4000-8000-000000000503',
    'INDIVIDUAL_OPERATOR', '00000000-0000-4000-8000-000000000302',
    '00000000-0000-4000-8000-000000000703', 1, 1, 'ONLINE_PIN', now() + interval '5 minutes')
$sql$, '23514');

-- Financial and audit attribution must reference the same store/tenant.
select pg_temp.tso_expect_failure($sql$
  insert into public.audit_logs (organization_id, store_id, register_id, event_type, operator_session_id)
  values ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000402',
    '00000000-0000-4000-8000-000000000502', 'TSO_SCOPE_PROBE',
    '00000000-0000-4000-8000-000000000801')
$sql$, '23503');
select pg_temp.tso_expect_failure($sql$
  insert into private.pos_access_events (organization_id, store_id, device_id, operator_session_id, event_code)
  values ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000402',
    '00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000801',
    'TSO_SCOPE_PROBE')
$sql$, '23503');
select pg_temp.tso_expect_failure($sql$
  insert into public.refund_requests
    (organization_id, actor_employee_id, idempotency_key, request_payload,
     store_id, register_id, operator_session_id)
  values ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000301',
    gen_random_uuid(), '{}'::jsonb, '00000000-0000-4000-8000-000000000402',
    '00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000801')
$sql$, '23503');
select pg_temp.tso_expect_failure($sql$
  insert into private.pos_shared_pin_credentials
    (organization_id, store_id, pin_hash, rotated_by_employee_id)
  values ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000403',
    repeat('x', 60), '00000000-0000-4000-8000-000000000301')
$sql$, '23503');
select pg_temp.tso_expect_failure($sql$
  insert into public.pos_access_policies
    (organization_id, access_mode, shared_permission_profile_id,
     created_by_employee_id, updated_by_employee_id)
  values ('00000000-0000-4000-8000-000000000202', 'SHARED_LOCATION_PIN',
    '00000000-0000-4000-8000-000000000901',
    '00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000302')
$sql$, '23503');

-- Shared mode stores an honest session with no employee identity.
update public.pos_access_policies
set access_mode = 'SHARED_LOCATION_PIN',
    shared_permission_profile_id = '00000000-0000-4000-8000-000000000901',
    policy_version = 2
where id = '00000000-0000-4000-8000-000000000701';
insert into public.pos_operator_sessions
  (id, organization_id, device_id, store_id, register_id, operator_kind, employee_id,
   access_policy_id, access_policy_version, permission_version, verification_method, expires_at)
values
  ('00000000-0000-4000-8000-000000000802', '00000000-0000-4000-8000-000000000201',
   '00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000401',
   '00000000-0000-4000-8000-000000000501', 'SHARED_LOCATION_OPERATOR', null,
   '00000000-0000-4000-8000-000000000701', 2, 1, 'ONLINE_PIN', now() + interval '5 minutes');
do $$
begin
  if not exists (select 1 from public.pos_operator_sessions
    where id = '00000000-0000-4000-8000-000000000802'
      and operator_kind = 'SHARED_LOCATION_OPERATOR' and employee_id is null) then
    raise exception 'Shared operator attribution failed.';
  end if;
end;
$$;

-- Legacy audit writes remain valid; session identity cannot be rewritten.
insert into public.audit_logs (organization_id, store_id, register_id, actor_employee_id, event_type)
values ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000301',
  'TSO_LEGACY_PROBE');
do $$
begin
  if not exists (select 1 from public.audit_logs
    where event_type = 'TSO_LEGACY_PROBE' and operator_session_id is null) then
    raise exception 'Legacy audit compatibility failed.';
  end if;
end;
$$;
select pg_temp.tso_expect_failure($sql$
  update public.pos_operator_sessions
  set store_id = '00000000-0000-4000-8000-000000000402'
  where id = '00000000-0000-4000-8000-000000000801'
$sql$, '23514');

-- No application role receives direct access to the new tables.
do $$
begin
  if (select count(*) from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where (n.nspname, c.relname) in
        (('public','pos_access_policies'), ('public','pos_shared_permission_profiles'),
         ('private','pos_shared_pin_credentials'), ('public','pos_operator_sessions'),
         ('private','pos_access_events'))
        and c.relrowsecurity and not has_table_privilege('authenticated', c.oid, 'SELECT')
        and not has_table_privilege('service_role', c.oid, 'INSERT')) <> 5 then
    raise exception 'RLS or direct-grant boundary failed.';
  end if;
end;
$$;

select 'TSO-2 attribution probes passed' as result;
rollback;
