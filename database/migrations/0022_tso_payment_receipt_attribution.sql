-- TSO-2: stage first-class attribution on financial child rows. Legacy rows
-- and RPCs keep their nullable compatibility path until TSO-3 owns writes.
begin;

alter table public.payments add column operator_session_id uuid;
alter table public.payments add constraint payments_operator_session_fk
  foreign key (operator_session_id, organization_id)
  references public.pos_operator_sessions (id, organization_id) on delete restrict;

alter table public.receipts add column operator_session_id uuid;
alter table public.receipts add constraint receipts_operator_session_fk
  foreign key (operator_session_id, organization_id)
  references public.pos_operator_sessions (id, organization_id) on delete restrict;

alter table public.refund_payments add column operator_session_id uuid;
alter table public.refund_payments add constraint refund_payments_operator_session_fk
  foreign key (operator_session_id, organization_id)
  references public.pos_operator_sessions (id, organization_id) on delete restrict;

create function private.check_pos_financial_child_operator_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  parent_store_id uuid;
  parent_register_id uuid;
begin
  if tg_op = 'UPDATE' and old.operator_session_id is not null
    and new.operator_session_id is distinct from old.operator_session_id then
    raise exception 'Financial operator attribution is immutable.' using errcode = '23514';
  end if;
  if new.operator_session_id is null then return new; end if;

  if tg_table_name in ('payments', 'receipts') then
    select sale.store_id, sale.register_id into parent_store_id, parent_register_id
    from public.sales sale
    where sale.id = new.sale_id and sale.organization_id = new.organization_id;
  elsif tg_table_name = 'refund_payments' then
    select refund.store_id, refund.register_id into parent_store_id, parent_register_id
    from public.refunds refund
    where refund.id = new.refund_id and refund.organization_id = new.organization_id;
  else
    raise exception 'Unexpected financial operator scope trigger.' using errcode = '23514';
  end if;

  if parent_store_id is null or not exists (
    select 1 from public.pos_operator_sessions session_row
    where session_row.id = new.operator_session_id
      and session_row.organization_id = new.organization_id
      and session_row.store_id = parent_store_id
      and session_row.register_id = parent_register_id
  ) then
    raise exception 'Financial operator session scope mismatch.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.check_pos_financial_child_operator_scope()
  from public, anon, authenticated, service_role,
  tindio_anon, tindio_authenticated, tindio_service;

create trigger check_payments_operator_scope
  before insert or update on public.payments
  for each row execute function private.check_pos_financial_child_operator_scope();
create trigger check_receipts_operator_scope
  before insert or update on public.receipts
  for each row execute function private.check_pos_financial_child_operator_scope();
create trigger check_refund_payments_operator_scope
  before insert or update on public.refund_payments
  for each row execute function private.check_pos_financial_child_operator_scope();

notify pgrst, 'reload schema';
commit;
