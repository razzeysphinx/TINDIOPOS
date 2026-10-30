-- Run only on an isolated branch after canonical migrations through 0023.
-- All fixtures and the temporary assertion helper are rolled back.
begin;

create function pg_temp.tso_expect_failure(
  command text, expected_state text, expected_message text default null)
returns void language plpgsql as $$
begin
  execute command;
  raise exception 'Expected SQLSTATE %, but statement succeeded', expected_state using errcode = 'P0001';
exception when others then
  if sqlstate = 'P0001' or sqlstate <> expected_state
    or (expected_message is not null and position(expected_message in sqlerrm) = 0) then
    raise;
  end if;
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

-- Financial child records retain legacy writes and reject an operator from
-- another store in the same organization.
insert into public.shifts (id, organization_id, store_id, register_id, opened_by_employee_id)
values ('00000000-0000-4000-8000-000000000b01',
  '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000301');
insert into public.sales
  (id, organization_id, store_id, register_id, cashier_employee_id, currency_code,
   organization_name_snapshot, store_name_snapshot, register_name_snapshot,
   cashier_name_snapshot, subtotal_minor, discount_minor, tax_minor, total_minor)
values
  ('00000000-0000-4000-8000-000000000a01', '00000000-0000-4000-8000-000000000201',
   '00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000501',
   '00000000-0000-4000-8000-000000000301', 'PHP', 'TSO Test Org One', 'TSO Store One',
   'TSO Register One', 'TSO Test One', 100, 0, 0, 100),
  ('00000000-0000-4000-8000-000000000a02', '00000000-0000-4000-8000-000000000201',
   '00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000501',
   '00000000-0000-4000-8000-000000000301', 'PHP', 'TSO Test Org One', 'TSO Store One',
   'TSO Register One', 'TSO Test One', 100, 0, 0, 100);
insert into public.payment_methods (id, organization_id, name, code, payment_type)
values ('00000000-0000-4000-8000-000000000c01',
  '00000000-0000-4000-8000-000000000201', 'TSO Cash', 'TSO_CASH', 'CASH');
insert into public.payments
  (organization_id, sale_id, amount_minor, amount_tendered_minor, change_given_minor,
   payment_method_id, payment_method_name_snapshot, payment_method_code_snapshot,
   payment_method_type_snapshot, operator_session_id)
values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000a01',
   100, 100, 0, '00000000-0000-4000-8000-000000000c01', 'TSO Cash', 'TSO_CASH',
   'CASH', '00000000-0000-4000-8000-000000000801'),
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000a02',
   100, 100, 0, '00000000-0000-4000-8000-000000000c01', 'TSO Cash', 'TSO_CASH',
   'CASH', null);
insert into public.receipts (organization_id, sale_id, receipt_number, operator_session_id)
values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000a01',
   1, '00000000-0000-4000-8000-000000000801'),
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000a02',
   2, null);
insert into public.refunds
  (id, organization_id, sale_id, store_id, register_id, refunded_by_employee_id,
   refund_number, currency_code, reason, total_minor)
values
  ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000201',
   '00000000-0000-4000-8000-000000000a01', '00000000-0000-4000-8000-000000000401',
   '00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000301',
   1, 'PHP', 'TSO test refund', 100);
insert into public.refund_payments
  (organization_id, refund_id, payment_method_id, payment_method_name_snapshot,
   payment_method_code_snapshot, payment_method_type_snapshot, amount_minor,
   operator_session_id)
values ('00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000c01',
  'TSO Cash', 'TSO_CASH', 'CASH', 100, '00000000-0000-4000-8000-000000000801');

insert into public.pos_devices
  (id, organization_id, store_id, register_id, name, registered_by_employee_id)
values ('00000000-0000-4000-8000-000000000602',
  '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000402',
  '00000000-0000-4000-8000-000000000502', 'TSO Station Two',
  '00000000-0000-4000-8000-000000000301');
insert into public.pos_operator_sessions
  (id, organization_id, device_id, store_id, register_id, operator_kind, employee_id,
   access_policy_id, access_policy_version, permission_version, verification_method, expires_at)
values ('00000000-0000-4000-8000-000000000803',
  '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000602',
  '00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000502',
  'INDIVIDUAL_OPERATOR', '00000000-0000-4000-8000-000000000301',
  '00000000-0000-4000-8000-000000000702', 1, 1, 'ONLINE_PIN',
  now() + interval '5 minutes');

select pg_temp.tso_expect_failure($sql$
  insert into public.payments
    (organization_id, sale_id, amount_minor, amount_tendered_minor, change_given_minor,
     payment_method_id, payment_method_name_snapshot, payment_method_code_snapshot,
     payment_method_type_snapshot, operator_session_id)
  values ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000a01',
    1, 1, 0, '00000000-0000-4000-8000-000000000c01', 'TSO Cash', 'TSO_CASH',
    'CASH', '00000000-0000-4000-8000-000000000803')
$sql$, '23514', 'Financial operator session scope mismatch.');
select pg_temp.tso_expect_failure($sql$
  insert into public.receipts (organization_id, sale_id, receipt_number, operator_session_id)
  values ('00000000-0000-4000-8000-000000000201',
    '00000000-0000-4000-8000-000000000a01', 3,
    '00000000-0000-4000-8000-000000000803')
$sql$, '23514', 'Financial operator session scope mismatch.');
select pg_temp.tso_expect_failure($sql$
  insert into public.refund_payments
    (organization_id, refund_id, payment_method_id, payment_method_name_snapshot,
     payment_method_code_snapshot, payment_method_type_snapshot, amount_minor,
     operator_session_id)
  values ('00000000-0000-4000-8000-000000000201',
    '00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000c01',
    'TSO Cash', 'TSO_CASH', 'CASH', 1, '00000000-0000-4000-8000-000000000803')
$sql$, '23514', 'Financial operator session scope mismatch.');
do $$
begin
  if (select count(*) from public.payments where operator_session_id is null) <> 1
    or (select count(*) from public.receipts where operator_session_id is null) <> 1
    or (select count(*) from public.refund_payments where operator_session_id is not null) <> 1 then
    raise exception 'Financial child compatibility probe failed.';
  end if;
end;
$$;

-- Database-owned audit events contain bounded codes and survive lock/revoke.
select pg_temp.tso_expect_failure($sql$
  update public.pos_access_policies set lock_after_checkout = true
  where id = '00000000-0000-4000-8000-000000000701'
$sql$, '23514');
select pg_temp.tso_expect_failure($sql$
  update public.pos_shared_permission_profiles set name = 'TSO Changed Profile'
  where id = '00000000-0000-4000-8000-000000000901'
$sql$, '23514');
insert into private.pos_shared_pin_credentials
  (organization_id, store_id, pin_hash, rotated_by_employee_id)
values ('00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000401', repeat('x', 60),
  '00000000-0000-4000-8000-000000000301');
update private.pos_shared_pin_credentials set failed_attempts = 1
where organization_id = '00000000-0000-4000-8000-000000000201'
  and store_id = '00000000-0000-4000-8000-000000000401';
update private.pos_shared_pin_credentials set locked_until = now() + interval '1 minute'
where organization_id = '00000000-0000-4000-8000-000000000201'
  and store_id = '00000000-0000-4000-8000-000000000401';
update private.pos_shared_pin_credentials
set pin_hash = repeat('y', 60), credential_version = 2, failed_attempts = 0
where organization_id = '00000000-0000-4000-8000-000000000201'
  and store_id = '00000000-0000-4000-8000-000000000401';
update private.pos_shared_pin_credentials set revoked_at = now()
where organization_id = '00000000-0000-4000-8000-000000000201'
  and store_id = '00000000-0000-4000-8000-000000000401';
update public.pos_operator_sessions
set locked_at = now(), revoked_at = now(), revoke_reason = 'TEST_REVOKE'
where id = '00000000-0000-4000-8000-000000000801';
select pg_temp.tso_expect_failure($sql$
  update private.pos_access_events set reason_code = 'ALTERED'
  where event_code = 'OPERATOR_UNLOCKED'
$sql$, '23514');
do $$
begin
  if (select count(*) from private.pos_access_events where event_code = 'POLICY_CREATED') <> 3
    or (select count(*) from private.pos_access_events where event_code = 'POLICY_UPDATED') <> 1
    or (select count(*) from private.pos_access_events where event_code = 'SHARED_PROFILE_CREATED') <> 1
    or (select count(*) from private.pos_access_events where event_code = 'OPERATOR_UNLOCKED') <> 3
    or (select count(*) from private.pos_access_events where event_code = 'OPERATOR_LOCKED') <> 1
    or (select count(*) from private.pos_access_events where event_code = 'OPERATOR_REVOKED') <> 1
    or (select count(*) from private.pos_access_events where event_code = 'SHARED_PIN_ROTATED') <> 2
    or (select count(*) from private.pos_access_events where event_code = 'SHARED_PIN_FAILURE') <> 1
    or (select count(*) from private.pos_access_events where event_code = 'SHARED_PIN_LOCKED') <> 1
    or (select count(*) from private.pos_access_events where event_code = 'SHARED_PIN_REVOKED') <> 1 then
    raise exception 'Access event coverage failed.';
  end if;
end;
$$;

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
