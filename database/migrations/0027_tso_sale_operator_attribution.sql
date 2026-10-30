-- TSO-3: bind the financial record to the issued operator identity. The
-- account-linked checkout remains on its legacy employee path until a station
-- checkout RPC is ready; this migration does not relax its NOT NULL columns.
begin;

alter table public.sales
  add column operator_kind text,
  add column operator_label_snapshot text,
  add constraint sales_operator_identity_complete check (
    (operator_session_id is null and operator_kind is null and operator_label_snapshot is null)
    or (operator_session_id is not null
      and operator_kind in ('INDIVIDUAL_OPERATOR', 'SHARED_LOCATION_OPERATOR')
      and operator_label_snapshot is not null
      and char_length(operator_label_snapshot) between 1 and 320)
  );

create function private.bind_sale_operator_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  issued_session public.pos_operator_sessions%rowtype;
  issued_name text;
begin
  if tg_op = 'UPDATE' then
    if (new.operator_session_id, new.operator_kind, new.operator_label_snapshot,
        new.cashier_employee_id, new.organization_id, new.store_id, new.register_id)
      is distinct from
       (old.operator_session_id, old.operator_kind, old.operator_label_snapshot,
        old.cashier_employee_id, old.organization_id, old.store_id, old.register_id) then
      raise exception 'Sale operator identity is immutable.' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.operator_session_id is null then
    if new.operator_kind is not null or new.operator_label_snapshot is not null then
      raise exception 'Sale operator session is required for operator attribution.'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select session.* into issued_session
  from public.pos_operator_sessions session
  where session.id = new.operator_session_id
    and session.organization_id = new.organization_id
    and session.store_id = new.store_id
    and session.register_id = new.register_id
  for key share;
  if issued_session.id is null then
    raise exception 'Sale operator session scope mismatch.' using errcode = '23514';
  end if;
  if issued_session.operator_kind = 'INDIVIDUAL_OPERATOR' then
    if new.cashier_employee_id is distinct from issued_session.employee_id then
      raise exception 'Sale cashier does not match its operator session.'
        using errcode = '23514';
    end if;
    select coalesce(nullif(profile.full_name, ''), profile.email, employee.employee_number)
      into issued_name
    from public.employees employee
    join public.profiles profile on profile.id = employee.profile_id
    where employee.id = issued_session.employee_id
      and employee.organization_id = issued_session.organization_id;
  else
    if new.cashier_employee_id is not null then
      raise exception 'A shared sale cannot claim an employee cashier.'
        using errcode = '23514';
    end if;
    issued_name := 'Shared location';
  end if;
  if issued_name is null or char_length(issued_name) > 320 then
    raise exception 'Sale operator display name is unavailable.' using errcode = '23514';
  end if;
  new.operator_kind := issued_session.operator_kind;
  new.operator_label_snapshot := issued_name;
  new.cashier_name_snapshot := issued_name;
  return new;
end;
$$;
revoke all on function private.bind_sale_operator_identity()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
create trigger bind_sale_operator_identity
  before insert or update on public.sales
  for each row execute function private.bind_sale_operator_identity();

-- The sale is the authoritative financial actor. A new payment or receipt
-- inherits its session from the sale, including for retry-safe legacy RPCs.
create function private.bind_sale_financial_child_operator()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  sale_session_id uuid;
begin
  select sale.operator_session_id into sale_session_id
  from public.sales sale
  where sale.id = new.sale_id and sale.organization_id = new.organization_id;
  if not found then
    raise exception 'Financial child sale is unavailable.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.operator_session_id is distinct from new.operator_session_id then
    raise exception 'Financial operator attribution is immutable.' using errcode = '23514';
  end if;
  if new.operator_session_id is not null
    and new.operator_session_id is distinct from sale_session_id then
    raise exception 'Financial child operator does not match its sale.'
      using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.sale_id is distinct from new.sale_id then
    raise exception 'Financial child sale is immutable.' using errcode = '23514';
  end if;
  new.operator_session_id := sale_session_id;
  return new;
end;
$$;
revoke all on function private.bind_sale_financial_child_operator()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;
create trigger bind_payment_operator_from_sale
  before insert or update on public.payments
  for each row execute function private.bind_sale_financial_child_operator();
create trigger bind_receipt_operator_from_sale
  before insert or update on public.receipts
  for each row execute function private.bind_sale_financial_child_operator();

notify pgrst, 'reload schema';
commit;
