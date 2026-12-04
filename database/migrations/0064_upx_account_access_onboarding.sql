-- UPX-3..6 account entry uses verified identity links and existing business writers.
-- No public signup, email-based identity linking, device enrollment or station grant.
begin;
create or replace function private.account_access_snapshot_v1() returns jsonb
language plpgsql security definer set search_path='' as $snapshot$
declare
  subject text:=private.current_identity_subject();
  profile uuid:=private.current_profile_id();
  current_email text:=nullif(lower(btrim(private.current_identity_email())), '');
  memberships jsonb:='[]'; invitations jsonb:='[]'; has_history boolean:=false;
begin
  if subject is null or btrim(subject)='' then return jsonb_build_object('ok',false,'reason','AUTH_REQUIRED');end if;
  if profile is not null then
    has_history:=exists(select 1 from public.employees e where e.profile_id=profile);
    select coalesce(jsonb_agg(to_jsonb(row_data)),'[]'::jsonb) into memberships from (
      select o.id as "organizationId",o.name,o.status,
        (o.status='active' and private.has_permission(o.id,'pos.access') and private.has_permission(o.id,'sales.create')) as "canUsePos",
        (o.status='active' and private.has_permission(o.id,'devices.manage')) as "canManageDevices"
      from public.employees e join public.organizations o on o.id=e.organization_id
      where e.profile_id=profile and e.status='active' order by e.created_at,o.id limit 101
    ) row_data;
    if not has_history then
      select coalesce(jsonb_agg(to_jsonb(row_data)),'[]'::jsonb) into invitations from (
        select i.id,i.organization_name_snapshot as "organizationName",i.role_name_snapshot as "roleName",
          i.store_name_snapshot as "storeName",i.expires_at as "expiresAt"
        from public.employee_invitations i join public.organizations o on o.id=i.organization_id and o.status='active'
        where i.email=current_email and i.accepted_at is null and i.revoked_at is null and i.expires_at>now()
        order by i.created_at,i.id limit 101
      ) row_data;
    end if;
  end if;
  if jsonb_array_length(memberships)>100 or jsonb_array_length(invitations)>100 then
    return jsonb_build_object('ok',false,'reason','ACCOUNT_ACCESS_UNAVAILABLE');
  end if;
  return jsonb_build_object('ok',true,'subject',subject,'profileId',profile,'email',current_email,
    'hasMembershipHistory',has_history,'memberships',memberships,'invitations',invitations,
    'canCreateBusiness',profile is not null and not has_history and jsonb_array_length(invitations)=0);
end;
$snapshot$;
revoke all on function private.account_access_snapshot_v1() from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;

create or replace function public.account_access_v1(target_command text) returns jsonb
language plpgsql security definer set search_path='' as $account$
declare
  command jsonb; action text; profile uuid:=private.current_profile_id();
  invitation_hash text; business jsonb; snapshot jsonb;
begin
  if target_command is null or octet_length(target_command)>4096 then
    return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
  end if;
  command:=target_command::jsonb;
  if jsonb_typeof(command)<>'object' or jsonb_typeof(command->'action') is distinct from 'string' then
    return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
  end if;
  action:=command->>'action';
  if action='review' and (select count(*) from jsonb_object_keys(command))=1 then
    return private.account_access_snapshot_v1();
  end if;
  if profile is null or nullif(private.current_identity_subject(),'') is null then
    return jsonb_build_object('ok',false,'reason','BUSINESS_SETUP_UNAVAILABLE');
  end if;
  -- Serialize new account decisions; retry after a lost response discovers the
  -- resulting membership rather than creating another business or assignment.
  perform pg_advisory_xact_lock(hashtextextended('account-onboarding:'||profile::text,0));
  if exists(select 1 from public.employees e where e.profile_id=profile) then
    return jsonb_build_object('ok',false,'reason','ACCOUNT_ALREADY_ASSIGNED');
  end if;
  if action='accept-invitation' and command ? 'invitationId'
    and jsonb_typeof(command->'invitationId')='string'
    and (select count(*) from jsonb_object_keys(command))=2 then
    select i.token_hash into invitation_hash from public.employee_invitations i
      join public.organizations o on o.id=i.organization_id and o.status='active'
      where i.id=(command->>'invitationId')::uuid
        and i.email=lower(btrim(private.current_identity_email()))
        and i.accepted_at is null and i.revoked_at is null and i.expires_at>now();
    if invitation_hash is null then return jsonb_build_object('ok',false,'reason','INVITATION_UNAVAILABLE');end if;
    perform public.accept_employee_invitation(invitation_hash);
  elsif action='create-business' and command ? 'business'
    and (select count(*) from jsonb_object_keys(command))=2 then
    business:=command->'business';
    if jsonb_typeof(business)<>'object' then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');end if;
    if (select count(*) from jsonb_object_keys(business))<>4
      or not business ?& array['organizationName','businessType','storeName','registerName']
      or jsonb_typeof(business->'organizationName') is distinct from 'string'
      or jsonb_typeof(business->'storeName') is distinct from 'string'
      or jsonb_typeof(business->'registerName') is distinct from 'string'
      or jsonb_typeof(business->'businessType') is distinct from 'string'
      or char_length(btrim(business->>'organizationName')) not between 2 and 160
      or char_length(btrim(business->>'storeName')) not between 2 and 160
      or char_length(btrim(business->>'registerName')) not between 2 and 160 then
      return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
    end if;
    snapshot:=private.account_access_snapshot_v1();
    if snapshot->>'canCreateBusiness' is distinct from 'true' then
      return jsonb_build_object('ok',false,'reason','BUSINESS_SETUP_UNAVAILABLE');
    end if;
    -- Canonical bootstrap owns owner/store/register/features/payment defaults.
    perform public.bootstrap_organization_v2(
      organization_name=>btrim(business->>'organizationName'),store_name=>btrim(business->>'storeName'),
      register_name=>btrim(business->>'registerName'),currency_code=>'PHP',timezone_name=>'Asia/Manila',
      business_type=>business->>'businessType');
  else return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
  end if;
  return private.account_access_snapshot_v1();
exception when invalid_text_representation then return jsonb_build_object('ok',false,'reason','INVALID_REQUEST');
  when unique_violation then return jsonb_build_object('ok',false,'reason','ACCOUNT_ALREADY_ASSIGNED');
  when check_violation or insufficient_privilege or foreign_key_violation or invalid_parameter_value then
    return jsonb_build_object('ok',false,'reason','BUSINESS_SETUP_UNAVAILABLE');
end;
$account$;
revoke all on function public.account_access_v1(text) from public,anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service,tindio_station_api;
grant execute on function public.account_access_v1(text) to tindio_authenticated;
commit;
