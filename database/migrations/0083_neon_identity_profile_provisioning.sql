begin;

create or replace function public.ensure_current_identity_profile(
  target_email text,
  target_full_name text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject text := private.current_identity_subject();
  claims jsonb := auth.jwt();
  verified_email text := private.current_identity_email();
  resolved_profile_id uuid;
begin
  if subject is null or btrim(subject) = ''
    or coalesce(claims ->> 'iss', '') !~
      '^https://[a-z0-9-]+[.]neonauth([.][a-z0-9-]+)*[.]neon[.]tech$'
    or coalesce(claims ->> 'role', '') <> 'authenticated'
  then
    raise exception 'A verified Neon identity is required.' using errcode = '42501';
  end if;

  if verified_email is null or verified_email <> lower(btrim(coalesce(target_email, ''))) then
    raise exception 'The profile email must match the authenticated identity.' using errcode = '42501';
  end if;

  -- Serialize first-time provisioning so retries cannot leave orphan profiles.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('neon-profile:' || subject, 0));

  select link.profile_id into resolved_profile_id
  from private.identity_links link
  where link.provider = 'neon' and link.provider_subject = subject;

  if resolved_profile_id is null then
    resolved_profile_id := gen_random_uuid();
    insert into public.profiles(id, full_name, email)
    values(resolved_profile_id, left(coalesce(target_full_name, ''), 160), verified_email);

    insert into private.identity_links(provider, provider_subject, profile_id)
    values('neon', subject, resolved_profile_id);
  else
    update public.profiles profile
    set full_name = case when btrim(coalesce(target_full_name, '')) = ''
          then profile.full_name else left(target_full_name, 160) end,
        email = verified_email,
        updated_at = now()
    where profile.id = resolved_profile_id;
  end if;

  return resolved_profile_id;
end;
$$;

revoke all on function public.ensure_current_identity_profile(text, text) from public;
grant execute on function public.ensure_current_identity_profile(text, text) to tindio_authenticated;

commit;
