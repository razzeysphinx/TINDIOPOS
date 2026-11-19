-- TSO-8: retain the operator identity graph in owner/admin organization
-- exports. Secret PIN credentials and offline grants are deliberately absent.
begin;

create or replace function public.get_organization_export_page(
  target_export_session_id uuid,
  target_section text,
  target_after_id uuid default null::uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  export_session public.organization_export_sessions%rowtype;
  normalized_section text := lower(btrim(coalesce(target_section, '')));
  source_table text;
  source_predicate text;
  export_rows jsonb;
  next_after_id uuid;
  current_profile_id uuid := private.current_profile_id();
begin
  select session.*
  into export_session
  from public.organization_export_sessions session
  where session.id = target_export_session_id
    and session.profile_id = current_profile_id
    and session.expires_at > now();

  if not found then
    raise exception 'The organization export session is missing or has expired.' using errcode = '42501';
  end if;

  if not private.has_organization_export_access(export_session.organization_id) then
    raise exception 'You do not have permission to export this organization.' using errcode = '42501';
  end if;

  case normalized_section
    when 'organization' then source_table := 'public.organizations'; source_predicate := 'id = $1';
    when 'stores' then source_table := 'public.stores'; source_predicate := 'organization_id = $1';
    when 'registers' then source_table := 'public.registers'; source_predicate := 'organization_id = $1';
    when 'employees' then source_table := 'public.employees'; source_predicate := 'organization_id = $1';
    when 'roles' then source_table := 'public.roles'; source_predicate := 'organization_id = $1';
    when 'categories' then source_table := 'public.categories'; source_predicate := 'organization_id = $1';
    when 'products' then source_table := 'public.products'; source_predicate := 'organization_id = $1';
    when 'product_variants' then source_table := 'public.product_variants'; source_predicate := 'organization_id = $1';
    when 'customers' then source_table := 'public.customers'; source_predicate := 'organization_id = $1';
    when 'payment_methods' then source_table := 'public.payment_methods'; source_predicate := 'organization_id = $1';
    when 'sales' then source_table := 'public.sales'; source_predicate := 'organization_id = $1';
    when 'sale_items' then source_table := 'public.sale_items'; source_predicate := 'organization_id = $1';
    when 'payments' then source_table := 'public.payments'; source_predicate := 'organization_id = $1';
    when 'receipts' then source_table := 'public.receipts'; source_predicate := 'organization_id = $1';
    when 'refunds' then source_table := 'public.refunds'; source_predicate := 'organization_id = $1';
    when 'inventory_movements' then source_table := 'public.inventory_movements'; source_predicate := 'organization_id = $1';
    when 'purchase_orders' then source_table := 'public.purchase_orders'; source_predicate := 'organization_id = $1';
    when 'stock_transfers' then source_table := 'public.stock_transfers'; source_predicate := 'organization_id = $1';
    when 'offline_sync_events' then source_table := 'public.offline_sync_events'; source_predicate := 'organization_id = $1';
    -- TSO attribution dependencies. Public policy/profile rows contain no PIN
    -- hash. Private access events are immutable evidence, not credentials.
    when 'pos_devices' then source_table := 'public.pos_devices'; source_predicate := 'organization_id = $1';
    when 'pos_access_policies' then source_table := 'public.pos_access_policies'; source_predicate := 'organization_id = $1';
    when 'pos_shared_permission_profiles' then source_table := 'public.pos_shared_permission_profiles'; source_predicate := 'organization_id = $1';
    when 'pos_operator_sessions' then source_table := 'public.pos_operator_sessions'; source_predicate := 'organization_id = $1';
    when 'pos_access_events' then source_table := 'private.pos_access_events'; source_predicate := 'organization_id = $1';
    when 'shifts' then source_table := 'public.shifts'; source_predicate := 'organization_id = $1';
    when 'cash_movements' then source_table := 'public.cash_movements'; source_predicate := 'organization_id = $1';
    when 'audit_logs' then source_table := 'public.audit_logs'; source_predicate := 'organization_id = $1';
    else
      raise exception 'Unsupported organization export section.' using errcode = '22023';
  end case;

  execute format(
    'select coalesce(jsonb_agg(to_jsonb(export_row)), ''[]''::jsonb)
       from (
         select *
         from %s
         where %s
           and ($2::uuid is null or id > $2::uuid)
         order by id
         limit 250
       ) export_row',
    source_table,
    source_predicate
  )
  into export_rows
  using export_session.organization_id, target_after_id;

  if jsonb_array_length(export_rows) = 250 then
    next_after_id := (export_rows -> 249 ->> 'id')::uuid;
  end if;

  return jsonb_build_object(
    'records', export_rows,
    'next_after_id', next_after_id
  );
end;
$$;

revoke all on function public.get_organization_export_page(uuid, text, uuid)
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_service, tindio_station_api;
grant execute on function public.get_organization_export_page(uuid, text, uuid)
  to tindio_authenticated;

comment on function public.get_organization_export_page(uuid, text, uuid)
is 'Streams a bounded, owner/admin-authorized organization export including non-secret TSO operator attribution evidence.';

commit;
