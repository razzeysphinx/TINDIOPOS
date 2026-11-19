-- Rollback-only proof for verified individual/shared and legacy attribution.
do $$
declare
  org uuid := '18530000-0000-4000-8000-000000000001';
  profile uuid := '18530000-0000-4000-8000-000000000002';
  employee uuid := '18530000-0000-4000-8000-000000000003';
  individual_store uuid := '18530000-0000-4000-8000-000000000004';
  shared_store uuid := '18530000-0000-4000-8000-000000000005';
  individual_register uuid := '18530000-0000-4000-8000-000000000006';
  shared_register uuid := '18530000-0000-4000-8000-000000000007';
  individual_device uuid := '18530000-0000-4000-8000-000000000008';
  shared_device uuid := '18530000-0000-4000-8000-000000000009';
  individual_policy uuid := '18530000-0000-4000-8000-000000000010';
  shared_policy uuid := '18530000-0000-4000-8000-000000000011';
  shared_profile uuid := '18530000-0000-4000-8000-000000000014';
  individual_session uuid := '18530000-0000-4000-8000-000000000012';
  shared_session uuid := '18530000-0000-4000-8000-000000000013';
  result jsonb;
begin
  begin
    insert into public.profiles(id,full_name,email) values(profile,'TSO 8 Operator','tso8@example.test');
    insert into public.organizations(id,name,created_by) values(org,'TSO 8 Org',profile);
    insert into public.employees(id,organization_id,profile_id,employee_number) values(employee,org,profile,'TSO8');
    insert into public.stores(id,organization_id,name,code) values
      (individual_store,org,'Individual Store','TSO8_IND'),(shared_store,org,'Shared Store','TSO8_SHARED');
    insert into public.registers(id,organization_id,store_id,name,code) values
      (individual_register,org,individual_store,'Individual Register','TSO8_IND_REG'),
      (shared_register,org,shared_store,'Shared Register','TSO8_SHARED_REG');
    insert into public.pos_devices(id,organization_id,store_id,register_id,name,registered_by_employee_id) values
      (individual_device,org,individual_store,individual_register,'Individual Device',employee),
      (shared_device,org,shared_store,shared_register,'Shared Device',employee);
    insert into private.pos_shared_mode_controls(organization_id,allowed,updated_by_employee_id)
      values(org,true,employee);
    insert into public.pos_shared_permission_profiles(id,organization_id,name,permission_codes,
      created_by_employee_id,updated_by_employee_id)
      values(shared_profile,org,'Shared location operator',array['pos.access','sales.create','payments.accept'],employee,employee);
    insert into public.pos_access_policies(id,organization_id,store_id,access_mode,
      shared_permission_profile_id,created_by_employee_id,updated_by_employee_id) values
      (individual_policy,org,individual_store,'INDIVIDUAL_OPERATOR_PIN',null,employee,employee),
      (shared_policy,org,shared_store,'SHARED_LOCATION_PIN',shared_profile,employee,employee);
    insert into public.employee_stores(organization_id,employee_id,store_id) values
      (org,employee,individual_store),(org,employee,shared_store);
    insert into public.pos_operator_sessions(id,organization_id,device_id,store_id,register_id,
      operator_kind,employee_id,access_policy_id,access_policy_version,permission_version,
      verification_method,opened_at,last_seen_at,expires_at) values
      (individual_session,org,individual_device,individual_store,individual_register,
       'INDIVIDUAL_OPERATOR',employee,individual_policy,1,1,'ONLINE_PIN',now(),now(),now()+interval '1 hour'),
      (shared_session,org,shared_device,shared_store,shared_register,
       'SHARED_LOCATION_OPERATOR',null,shared_policy,1,1,'ONLINE_PIN',now(),now(),now()+interval '1 hour');
    result := private.resolve_pos_operator_attribution_v1(org,individual_session,employee,null,individual_store);
    if result->>'kind'<>'INDIVIDUAL_OPERATOR' or result->>'integrity'<>'VERIFIED'
      or result->>'employeeId'<>employee::text then raise exception 'individual failed: %',result; end if;
    result := private.resolve_pos_operator_attribution_v1(org,shared_session,null,null,shared_store);
    if result->>'kind'<>'SHARED_LOCATION_OPERATOR' or result->>'integrity'<>'VERIFIED'
      or result->>'employeeId' is not null or result->>'label'<>'Shared location · Shared Store'
      then raise exception 'shared failed: %',result; end if;
    result := private.resolve_pos_operator_attribution_v1(org,shared_session,employee,'Owner',shared_store);
    if result->>'integrity'<>'BROKEN' or result->>'employeeId' is not null
      then raise exception 'shared owner fallback was not rejected: %',result; end if;
    result := private.resolve_pos_operator_attribution_v1(org,null,employee,'Historic Cashier',individual_store);
    if result->>'kind'<>'LEGACY_EMPLOYEE' or result->>'integrity'<>'LEGACY'
      then raise exception 'legacy employee failed: %',result; end if;
    result := private.resolve_pos_operator_attribution_v1(org,null,null,null,individual_store);
    if result->>'kind'<>'LEGACY_UNATTRIBUTED' then raise exception 'legacy unattributed failed: %',result; end if;
    raise exception 'rollback fixture' using errcode='TX999';
  exception when sqlstate 'TX999' then null; end;
  if exists(select 1 from public.organizations where id=org) then raise exception 'TSO-8 probe leaked rows'; end if;
end;
$$;
