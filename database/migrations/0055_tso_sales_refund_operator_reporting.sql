-- TSO-8: enrich the authorized reporting snapshot with canonical sales and
-- refund operator attribution while preserving all existing financial totals.
begin;

alter function private.get_reporting_snapshot(uuid, date, date, uuid, text)
  rename to get_reporting_snapshot_pre_tso8_v1;
revoke all on function private.get_reporting_snapshot_pre_tso8_v1(
  uuid, date, date, uuid, text)
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;

create function private.get_reporting_snapshot(
  target_organization_id uuid,
  target_start_date date,
  target_end_date date,
  target_store_id uuid,
  target_required_permission text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  snapshot jsonb;
  organization_timezone text;
  period_start timestamptz;
  period_end timestamptz;
  sales_rows jsonb;
  refund_rows jsonb;
begin
  -- The original function remains the authorization, scope, date, and
  -- financial-calculation boundary. Enrichment runs only after it succeeds.
  snapshot := private.get_reporting_snapshot_pre_tso8_v1(
    target_organization_id, target_start_date, target_end_date,
    target_store_id, target_required_permission);
  organization_timezone := snapshot #>> '{period,timezone}';
  period_start := target_start_date::timestamp at time zone organization_timezone;
  period_end := (target_end_date + 1)::timestamp at time zone organization_timezone;

  with attributed as materialized (
    select sale.store_id, sale.total_minor,
      private.resolve_sale_operator_attribution_v1(
        sale.organization_id, sale.id) as attribution
    from public.sales sale
    where sale.organization_id = target_organization_id
      and sale.completed_at >= period_start
      and sale.completed_at < period_end
      and (target_store_id is null or sale.store_id = target_store_id)
  ), grouped as (
    select attribution ->> 'kind' as attribution_kind,
      attribution ->> 'integrity' as attribution_integrity,
      (attribution ->> 'employeeId')::uuid as employee_id,
      case when attribution ->> 'kind' = 'SHARED_LOCATION_OPERATOR'
        then store_id else null end as attribution_store_id,
      attribution ->> 'label' as operator_name,
      count(*)::integer as transaction_count,
      count(distinct attribution ->> 'operatorSessionId')::integer
        as operator_session_count,
      sum(total_minor)::bigint as sales_minor
    from attributed
    group by 1, 2, 3, 4, 5
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'employee_id', grouped.employee_id,
    'attribution_kind', grouped.attribution_kind,
    'attribution_integrity', grouped.attribution_integrity,
    'store_id', grouped.attribution_store_id,
    'name', grouped.operator_name,
    'operator_session_count', grouped.operator_session_count,
    'transaction_count', grouped.transaction_count,
    'sales_minor', grouped.sales_minor
  ) order by grouped.sales_minor desc, grouped.operator_name), '[]'::jsonb)
  into sales_rows from grouped;

  with attributed as materialized (
    select refund.store_id, refund.total_minor,
      private.resolve_pos_operator_attribution_v1(
        refund.organization_id, refund.operator_session_id,
        refund.refunded_by_employee_id, null, refund.store_id) as attribution
    from public.refunds refund
    where refund.organization_id = target_organization_id
      and refund.completed_at >= period_start
      and refund.completed_at < period_end
      and (target_store_id is null or refund.store_id = target_store_id)
  ), grouped as (
    select attribution ->> 'kind' as attribution_kind,
      attribution ->> 'integrity' as attribution_integrity,
      (attribution ->> 'employeeId')::uuid as employee_id,
      case when attribution ->> 'kind' = 'SHARED_LOCATION_OPERATOR'
        then store_id else null end as attribution_store_id,
      attribution ->> 'label' as operator_name,
      count(*)::integer as refund_count,
      count(distinct attribution ->> 'operatorSessionId')::integer
        as operator_session_count,
      sum(total_minor)::bigint as refunds_minor
    from attributed
    group by 1, 2, 3, 4, 5
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'employee_id', grouped.employee_id,
    'attribution_kind', grouped.attribution_kind,
    'attribution_integrity', grouped.attribution_integrity,
    'store_id', grouped.attribution_store_id,
    'name', grouped.operator_name,
    'operator_session_count', grouped.operator_session_count,
    'refund_count', grouped.refund_count,
    'refunds_minor', grouped.refunds_minor
  ) order by grouped.refunds_minor desc, grouped.operator_name), '[]'::jsonb)
  into refund_rows from grouped;

  snapshot := jsonb_set(snapshot, '{sales_by_employee}', sales_rows, true);
  return jsonb_set(snapshot, '{refunds_by_operator}', refund_rows, true);
end;
$$;

revoke all on function private.get_reporting_snapshot(
  uuid, date, date, uuid, text)
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;

comment on function private.get_reporting_snapshot(uuid, date, date, uuid, text)
is 'Authorized TSO-8 report snapshot with canonical sales/refund operator attribution and unchanged financial totals.';

commit;
