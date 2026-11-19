-- Read-only reconciliation proof. Grouped attribution must preserve the exact
-- source transaction/refund counts and minor-unit totals.
with attributed_sales as (
  select sale.total_minor,
    private.resolve_sale_operator_attribution_v1(
      sale.organization_id, sale.id) as attribution
  from public.sales sale
), sales_reconciliation as (
  select count(*)::bigint as grouped_count,
    coalesce(sum(total_minor), 0)::bigint as grouped_minor
  from attributed_sales
), attributed_refunds as (
  select refund.total_minor,
    private.resolve_pos_operator_attribution_v1(
      refund.organization_id, refund.operator_session_id,
      refund.refunded_by_employee_id, null, refund.store_id) as attribution
  from public.refunds refund
), refund_reconciliation as (
  select count(*)::bigint as grouped_count,
    coalesce(sum(total_minor), 0)::bigint as grouped_minor
  from attributed_refunds
)
select
  sales_reconciliation.grouped_count = (select count(*) from public.sales)
    as sales_count_matches,
  sales_reconciliation.grouped_minor =
    (select coalesce(sum(total_minor), 0) from public.sales)
    as sales_minor_matches,
  refund_reconciliation.grouped_count = (select count(*) from public.refunds)
    as refund_count_matches,
  refund_reconciliation.grouped_minor =
    (select coalesce(sum(total_minor), 0) from public.refunds)
    as refund_minor_matches
from sales_reconciliation cross join refund_reconciliation;
