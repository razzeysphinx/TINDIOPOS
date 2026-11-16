-- TSO-5: a manager may close an absent station checkout key only after the
-- checkout path and reconciliation path serialize on the same key. The fence
-- prevents a late retry from turning a reviewed UNKNOWN into a new charge.
begin;

create table private.pos_station_checkout_fences (
  organization_id uuid not null references public.organizations(id) on delete restrict,
  idempotency_key uuid not null,
  original_session_id uuid not null,
  device_id uuid not null,
  store_id uuid not null,
  register_id uuid not null,
  reconciled_by_employee_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 10 and 500),
  reconciled_at timestamptz not null default now(),
  primary key (organization_id, idempotency_key),
  foreign key (original_session_id, organization_id)
    references public.pos_operator_sessions(id, organization_id) on delete restrict,
  foreign key (reconciled_by_employee_id, organization_id)
    references public.employees(id, organization_id) on delete restrict
);
revoke all on private.pos_station_checkout_fences from public, anon,
  authenticated, service_role, tindio_anon, tindio_authenticated,
  tindio_service, tindio_station_api;

create function private.reject_fenced_station_checkout_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.operator_session_id is null then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    new.organization_id::text || ':' || new.idempotency_key::text, 0));
  if exists (select 1 from private.pos_station_checkout_fences fence
    where fence.organization_id = new.organization_id
      and fence.idempotency_key = new.idempotency_key) then
    raise exception 'This station checkout key was reconciled and closed.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_fenced_station_checkout_v1()
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;
create trigger reject_fenced_station_checkout_v1
  before insert on public.checkout_requests
  for each row execute function private.reject_fenced_station_checkout_v1();

create function public.reconcile_pos_station_cash_checkout_v1(
  target_organization_id uuid, target_original_session_id uuid,
  target_idempotency_key uuid, target_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  manager_id uuid;
  original public.pos_operator_sessions%rowtype;
  checkout public.checkout_requests%rowtype;
  prior private.pos_station_checkout_fences%rowtype;
begin
  if target_organization_id is null or target_original_session_id is null
    or target_idempotency_key is null
    or char_length(btrim(coalesce(target_reason, ''))) not between 10 and 500 then
    return jsonb_build_object('ok', false, 'reason', 'INVALID_REQUEST');
  end if;
  manager_id := private.current_employee_id(target_organization_id);
  if manager_id is null or not private.employee_has_permission(
    target_organization_id, manager_id, 'approvals.authorize') then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;
  select session.* into original from public.pos_operator_sessions session
  where session.id = target_original_session_id
    and session.organization_id = target_organization_id;
  if original.id is null or not exists (
    select 1 from public.employees employee
    join public.employee_stores assignment
      on assignment.organization_id = employee.organization_id
      and assignment.employee_id = employee.id
    where employee.id = manager_id
      and employee.organization_id = target_organization_id
      and employee.status = 'active'
      and assignment.store_id = original.store_id
  ) then
    return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    target_organization_id::text || ':' || target_idempotency_key::text, 0));
  select fence.* into prior from private.pos_station_checkout_fences fence
  where fence.organization_id = target_organization_id
    and fence.idempotency_key = target_idempotency_key;
  if prior.idempotency_key is not null then
    if prior.original_session_id <> target_original_session_id then
      return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
    end if;
    return jsonb_build_object('ok', true, 'status', 'CANCELLED',
      'idempotencyKey', target_idempotency_key,
      'originalOperatorSessionId', target_original_session_id,
      'reconciledAt', prior.reconciled_at);
  end if;
  select request.* into checkout from public.checkout_requests request
  where request.organization_id = target_organization_id
    and request.idempotency_key = target_idempotency_key;
  if checkout.id is not null then
    if checkout.operator_session_id is distinct from target_original_session_id then
      return jsonb_build_object('ok', false, 'reason', 'OPERATOR_UNAUTHORIZED');
    end if;
    if checkout.state = 'completed' and checkout.sale_id is not null then
      return jsonb_build_object('ok', true, 'status', 'COMPLETED',
        'idempotencyKey', target_idempotency_key,
        'originalOperatorSessionId', target_original_session_id,
        'saleId', checkout.sale_id);
    end if;
    return jsonb_build_object('ok', true, 'status', 'UNKNOWN',
      'idempotencyKey', target_idempotency_key,
      'originalOperatorSessionId', target_original_session_id);
  end if;
  insert into private.pos_station_checkout_fences
    (organization_id, idempotency_key, original_session_id, device_id,
     store_id, register_id, reconciled_by_employee_id, reason)
  values (target_organization_id, target_idempotency_key,
    target_original_session_id, original.device_id, original.store_id,
    original.register_id, manager_id, btrim(target_reason));
  return jsonb_build_object('ok', true, 'status', 'CANCELLED',
    'idempotencyKey', target_idempotency_key,
    'originalOperatorSessionId', target_original_session_id,
    'reconciledAt', now());
end;
$$;
revoke all on function public.reconcile_pos_station_cash_checkout_v1(
  uuid, uuid, uuid, text) from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service, tindio_station_api;
grant execute on function public.reconcile_pos_station_cash_checkout_v1(
  uuid, uuid, uuid, text) to tindio_authenticated;

commit;
