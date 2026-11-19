-- Run after 0052 on an isolated branch. TX999 rolls back every fixture row.
do $$
declare
  org uuid := '17520000-0000-4000-8000-000000000001';
  profile uuid := '17520000-0000-4000-8000-000000000002';
  employee uuid := '17520000-0000-4000-8000-000000000003';
  store uuid := '17520000-0000-4000-8000-000000000004';
  register uuid := '17520000-0000-4000-8000-000000000005';
  device uuid := '17520000-0000-4000-8000-000000000006';
  policy uuid := '17520000-0000-4000-8000-000000000007';
  role uuid := '17520000-0000-4000-8000-000000000008';
  manifest uuid := '17520000-0000-4000-8000-000000000009';
  verifier uuid := '17520000-0000-4000-8000-000000000010';
  product uuid := '17520000-0000-4000-8000-000000000011';
  method uuid := '17520000-0000-4000-8000-000000000012';
  event uuid := '17520000-0000-4000-8000-000000000013';
  checkout_key uuid := '17520000-0000-4000-8000-000000000014';
  secret text := repeat('8', 64);
  session uuid; shift_id uuid; issued bigint; permission_version bigint;
  prepared jsonb; result jsonb; replayed jsonb; adversarial jsonb;
begin
  begin
    insert into public.profiles(id,full_name,email) values(profile,'TSO Replay','tso-replay@example.test');
    insert into public.organizations(id,name,created_by) values(org,'TSO Replay Org',profile);
    insert into public.employees(id,organization_id,profile_id,employee_number) values(employee,org,profile,'TSO_REPLAY');
    insert into public.stores(id,organization_id,name,code) values(store,org,'TSO Replay Store','TSO_REPLAY_STORE');
    insert into public.registers(id,organization_id,store_id,name,code) values(register,org,store,'TSO Replay Register','TSO_REPLAY_REG');
    insert into public.pos_devices(id,organization_id,store_id,register_id,name,registered_by_employee_id)
      values(device,org,store,register,'TSO Replay Station',employee);
    insert into private.pos_device_credentials(device_id,secret_hash) values(device,extensions.digest(secret,'sha256'));
    insert into public.pos_access_policies(id,organization_id,store_id,access_mode,operator_pin_min_length,
      offline_unlock_enabled,offline_unlock_ttl_seconds,created_by_employee_id,updated_by_employee_id)
      values(policy,org,store,'INDIVIDUAL_OPERATOR_PIN',6,true,28800,employee,employee);
    insert into public.roles(id,organization_id,name,code) values(role,org,'TSO Replay Role','tso_replay_role');
    insert into public.role_permissions(organization_id,role_id,permission_code)
      select org,role,code from public.permissions where code in
        ('pos.access','sales.create','payments.accept','receipts.view','shifts.open','approvals.authorize');
    insert into public.employee_roles(organization_id,employee_id,role_id) values(org,employee,role);
    insert into public.employee_stores(organization_id,employee_id,store_id) values(org,employee,store);
    insert into private.employee_pin_credentials(employee_id,pin_hash)
      values(employee,extensions.crypt('123456',extensions.gen_salt('bf',8)));
    insert into public.shifts(organization_id,store_id,register_id,opened_by_employee_id)
      values(org,store,register,employee) returning id into shift_id;
    insert into public.products(id,organization_id,name,price_minor,track_inventory)
      values(product,org,'TSO Replay Item',100,true);
    insert into public.product_store_settings(organization_id,store_id,product_id) values(org,store,product);
    update public.inventory_levels set quantity=10 where organization_id=org and store_id=store and product_id=product;
    insert into public.payment_methods(id,organization_id,name,code,payment_type)
      values(method,org,'TSO Replay Cash','TSO_REPLAY_CASH','CASH');
    insert into public.store_payment_methods(organization_id,store_id,payment_method_id) values(org,store,method);
    result := public.unlock_pos_station_employee_v1(org,device,secret,'1.0.0',employee,'123456');
    session := (result->>'sessionId')::uuid;
    insert into private.pos_device_trusted_time_capabilities(device_id,organization_id,capability,
      attestation_id,trusted_sequence,revocation_checkpoint,certified_at,certified_by_employee_id)
      values(device,org,'OFFLINE_POST_REBOOT_TRUSTED_TIME_V1','certified-replay-attestation-1752',50,7,now(),employee);
    prepared := public.prepare_pos_station_offline_manifest_v1(org,device,secret,'1.0.0',session,manifest,verifier);
    if prepared->>'ok'<>'true' then raise exception 'prepare failed: %',prepared; end if;
    issued := (prepared->>'issuedAtSec')::bigint;
    permission_version := (prepared->>'permissionVersion')::bigint;
    result := public.replay_pos_station_offline_cash_sale_v1(org,device,secret,'1.0.0',event,1,
      'OFF-REPLAY1752',to_timestamp(issued+1),shift_id,manifest,verifier,employee,
      (prepared->>'policyVersion')::bigint,permission_version,7,issued+1,51,checkout_key,
      jsonb_build_array(jsonb_build_object('product_id',product,'variant_id',null,'quantity',2)),method,250);
    if result->>'state'<>'SYNCED' or result->>'employeeId'<>employee::text
      or (result->>'receiptNumber')::bigint<1 then raise exception 'replay failed: %',result; end if;
    replayed := public.replay_pos_station_offline_cash_sale_v1(org,device,secret,'1.0.0',event,1,
      'OFF-REPLAY1752',to_timestamp(issued+1),shift_id,manifest,verifier,employee,
      (prepared->>'policyVersion')::bigint,permission_version,7,issued+1,51,checkout_key,
      jsonb_build_array(jsonb_build_object('product_id',product,'variant_id',null,'quantity',2)),method,250);
    if replayed->>'wasReplayed'<>'true' or replayed->>'saleId'<>result->>'saleId'
      then raise exception 'idempotent replay failed: %',replayed; end if;
    adversarial := public.replay_pos_station_offline_cash_sale_v1(org,device,secret,'1.0.0',gen_random_uuid(),2,
      'OFF-REPLAY1753',to_timestamp(issued+1),shift_id,manifest,verifier,employee,
      (prepared->>'policyVersion')::bigint,permission_version,7,issued+1,51,gen_random_uuid(),
      jsonb_build_array(jsonb_build_object('product_id',product,'variant_id',null,'quantity',1)),method,150);
    if adversarial->>'reason'<>'TRUSTED_SEQUENCE_CONFLICT' then
      raise exception 'trusted sequence reuse did not fail closed: %',adversarial; end if;
    if (select quantity from public.inventory_levels where organization_id=org and store_id=store and product_id=product)<>8
      then raise exception 'replay applied inventory more than once'; end if;
    raise exception 'rollback fixture' using errcode='TX999';
  exception when sqlstate 'TX999' then null; end;
  if exists(select 1 from public.organizations where id=org)
    or exists(select 1 from private.pos_offline_cash_replays where organization_id=org)
    then raise exception 'TSO-7 replay probe leaked fixture rows'; end if;
end;
$$;
