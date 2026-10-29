-- TSO-2: complete operator-session scope checks for attribution records
-- whose legacy store/register columns are nullable or absent.
begin;

alter table public.approval_requests
  add constraint approval_requests_operator_scope_present check
    (requesting_operator_session_id is null or (store_id is not null and register_id is not null)),
  add constraint approval_requests_operator_scope_fk
    foreign key (requesting_operator_session_id, organization_id, store_id, register_id)
    references public.pos_operator_sessions (id, organization_id, store_id, register_id)
    on delete restrict;

alter table public.audit_logs
  add constraint audit_logs_operator_scope_present check
    (operator_session_id is null or (store_id is not null and register_id is not null)),
  add constraint audit_logs_operator_scope_fk
    foreign key (operator_session_id, organization_id, store_id, register_id)
    references public.pos_operator_sessions (id, organization_id, store_id, register_id)
    on delete restrict;

-- Refund idempotency rows previously had no explicit location. Existing rows
-- keep null scope; new operator-attributed rows must carry the exact location.
alter table public.refund_requests
  add column store_id uuid,
  add column register_id uuid,
  add constraint refund_requests_operator_scope_present check
    (operator_session_id is null or (store_id is not null and register_id is not null)),
  add constraint refund_requests_store_scope_fk
    foreign key (store_id, organization_id)
    references public.stores (id, organization_id) on delete restrict,
  add constraint refund_requests_register_scope_fk
    foreign key (register_id, organization_id)
    references public.registers (id, organization_id) on delete restrict,
  add constraint refund_requests_operator_scope_fk
    foreign key (operator_session_id, organization_id, store_id, register_id)
    references public.pos_operator_sessions (id, organization_id, store_id, register_id)
    on delete restrict;

alter table public.pos_operator_sessions
  add constraint pos_operator_sessions_event_scope_unique
  unique (id, organization_id, store_id, device_id);

alter table private.pos_access_events
  add constraint pos_access_events_session_scope_present check
    (operator_session_id is null or (store_id is not null and device_id is not null)),
  add constraint pos_access_events_session_scope_fk
    foreign key (operator_session_id, organization_id, store_id, device_id)
    references public.pos_operator_sessions (id, organization_id, store_id, device_id)
    on delete restrict;

-- Session identity is historical evidence. TSO-3 may advance activity and
-- lock/revoke timestamps but cannot rewrite the issued actor or station scope.
create function private.check_pos_operator_session_identity_immutable()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.id, new.organization_id, new.device_id, new.store_id,
      new.register_id, new.operator_kind, new.employee_id,
      new.access_policy_id, new.access_policy_version, new.permission_version,
      new.verification_method, new.opened_at, new.expires_at,
      new.offline_grant_id)
    is distinct from
     (old.id, old.organization_id, old.device_id, old.store_id,
      old.register_id, old.operator_kind, old.employee_id,
      old.access_policy_id, old.access_policy_version, old.permission_version,
      old.verification_method, old.opened_at, old.expires_at,
      old.offline_grant_id) then
    raise exception 'Operator session identity is immutable.' using errcode = '23514';
  end if;
  if new.last_seen_at < old.last_seen_at
    or (old.locked_at is not null and new.locked_at is distinct from old.locked_at)
    or (old.revoked_at is not null and (new.revoked_at is distinct from old.revoked_at
      or new.revoke_reason is distinct from old.revoke_reason)) then
    raise exception 'Operator session lifecycle cannot be reversed.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.check_pos_operator_session_identity_immutable()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
create trigger check_pos_operator_session_identity_immutable
  before update on public.pos_operator_sessions
  for each row execute function private.check_pos_operator_session_identity_immutable();

notify pgrst, 'reload schema';
commit;
