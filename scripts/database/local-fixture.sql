-- Test-only fixtures for preserved SQL tests; no hosted Auth service.
do $$ declare role_name text; begin
foreach role_name in array array['anon','authenticated','service_role','tindio_anon','tindio_authenticated','tindio_service'] loop
if not exists(select 1 from pg_roles where rolname=role_name) then execute format('create role %I nologin',role_name); end if;
end loop; end; $$;
create schema if not exists auth;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb not null default '{}'::jsonb);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb; $$;
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),auth.jwt()->>'sub')::uuid; $$;
grant usage on schema auth to anon,authenticated,service_role,tindio_anon,tindio_authenticated,tindio_service;
