-- TSO-8: enrich the guarded shift audit report with opening, closing, and
-- cash-movement operator evidence without changing drawer calculations.
begin;

alter function public.get_shift_audit_report_internal(uuid, uuid)
  rename to get_shift_audit_report_internal_pre_tso8_v1;
revoke all on function public.get_shift_audit_report_internal_pre_tso8_v1(uuid, uuid)
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;

create function public.get_shift_audit_report_internal(
  target_organization_id uuid,
  target_shift_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  report jsonb;
  shift_row public.shifts%rowtype;
  opening_attribution jsonb;
  closing_attribution jsonb;
  movement_rows jsonb;
begin
  -- Preserve the established authentication, permission, store-scope, audit,
  -- and financial logic. The wrapper only attaches attribution evidence.
  report := public.get_shift_audit_report_internal_pre_tso8_v1(
    target_organization_id, target_shift_id);

  select candidate.* into shift_row
  from public.shifts candidate
  where candidate.organization_id = target_organization_id
    and candidate.id = target_shift_id;

  opening_attribution := private.resolve_pos_operator_attribution_v1(
    target_organization_id, shift_row.opening_operator_session_id,
    shift_row.opened_by_employee_id, report #>> '{shift,openedBy}',
    shift_row.store_id);
  closing_attribution := private.resolve_pos_operator_attribution_v1(
    target_organization_id, shift_row.closing_operator_session_id,
    shift_row.closed_by_employee_id, report #>> '{shift,closedBy}',
    shift_row.store_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', movement.id,
    'type', movement.movement_type,
    'amountMinor', movement.amount_minor,
    'reason', movement.reason,
    'createdAt', movement.created_at,
    'employee', coalesce(profile.full_name, profile.email, 'Employee'),
    'operator', private.resolve_pos_operator_attribution_v1(
      movement.organization_id, movement.operator_session_id,
      movement.employee_id, coalesce(profile.full_name, profile.email),
      movement.store_id)
  ) order by movement.created_at desc, movement.id desc), '[]'::jsonb)
  into movement_rows
  from public.cash_movements movement
  left join public.employees employee
    on employee.id = movement.employee_id
   and employee.organization_id = movement.organization_id
  left join public.profiles profile on profile.id = employee.profile_id
  where movement.organization_id = target_organization_id
    and movement.shift_id = target_shift_id;

  report := jsonb_set(report, '{shift,openingOperator}', opening_attribution, true);
  report := jsonb_set(report, '{shift,closingOperator}', closing_attribution, true);
  report := jsonb_set(report, '{cashMovements}', movement_rows, true);
  report := jsonb_set(report, '{audit,lifecycle,0,operator}', opening_attribution, true);
  return jsonb_set(report, '{audit,lifecycle,1,operator}', closing_attribution, true);
end;
$$;

revoke all on function public.get_shift_audit_report_internal(uuid, uuid)
  from public, anon, authenticated, service_role, tindio_anon,
    tindio_authenticated, tindio_service, tindio_station_api;

comment on function public.get_shift_audit_report_internal(uuid, uuid)
is 'Guarded TSO-8 shift report enrichment; callable only through the authorized public shift report boundary.';

commit;
