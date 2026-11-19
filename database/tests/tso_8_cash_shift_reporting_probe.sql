-- Read-only reconciliation proof for retained shift/cash data.
select
  count(*) filter (where status = 'closed')::integer as closed_shifts,
  coalesce(sum(expected_cash_minor) filter (where status = 'closed'), 0)::bigint
    as expected_cash_minor,
  coalesce(sum(counted_cash_minor) filter (where status = 'closed'), 0)::bigint
    as counted_cash_minor,
  coalesce(sum(difference_minor) filter (where status = 'closed'), 0)::bigint
    as difference_minor
from public.shifts;

select
  count(*)::integer as cash_movement_count,
  coalesce(sum(case when movement_type = 'PAY_IN' then amount_minor
    else -amount_minor end), 0)::bigint as signed_cash_movement_minor
from public.cash_movements;
