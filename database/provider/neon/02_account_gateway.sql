-- Optional native account gateway preparation, not an application cutover.
-- Apply only to the selected shared main. Login password is provisioned separately.
begin;

do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'tindio_account_api') then
    create role tindio_account_api nologin noinherit nosuperuser nocreatedb
      nocreaterole noreplication nobypassrls connection limit 4;
  end if;
  if exists (
    select 1 from pg_catalog.pg_roles where rolname = 'tindio_account_api'
      and (rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls or rolinherit)
  ) then
    raise exception 'The native account login has unexpected elevated privileges.';
  end if;
end;
$$;

grant connect on database tindio_r6_recovery to tindio_account_api;
grant usage on schema public to tindio_account_api;
grant tindio_authenticated to tindio_account_api with inherit false, set true;

-- The SQL-standard body binds auth.user_id() at definition time. Its invoker
-- needs no USAGE on Neon's protected auth schema and acquires no definer rights.
create or replace function public.native_account_identity_is_clear_v1()
returns boolean language sql stable security invoker set search_path = ''
return auth.user_id() is null;

revoke all on function public.native_account_identity_is_clear_v1()
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.native_account_identity_is_clear_v1() to tindio_account_api;

alter role tindio_account_api in database tindio_r6_recovery set statement_timeout = '10s';
alter role tindio_account_api in database tindio_r6_recovery set lock_timeout = '2s';
alter role tindio_account_api in database tindio_r6_recovery set idle_in_transaction_session_timeout = '15s';

commit;
