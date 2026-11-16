-- Resolve a verified Neon Auth subject through its own identity link.
-- Supabase subjects retain their existing mapping until a separate cutover.
begin;

create or replace function private.current_profile_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select link.profile_id
  from private.identity_links link
  where link.provider = case
    when coalesce(auth.jwt() ->> 'iss', '') ~
      '^https://[a-z0-9-]+[.]neonauth([.][a-z0-9-]+)*[.]neon[.]tech$'
      then 'neon'
    else 'supabase'
  end
    and link.provider_subject = private.current_identity_subject();
$$;

revoke all on function private.current_profile_id() from public, anon,
  authenticated, service_role, tindio_anon, tindio_authenticated,
  tindio_service, tindio_station_api;

commit;
