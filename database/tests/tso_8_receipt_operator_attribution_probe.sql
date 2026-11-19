-- Read-only proof for a migrated branch with historical receipts.
with latest_receipt as (
  select organization_id, id from public.receipts order by issued_at desc limit 1
), detail as (
  select public.get_receipt_detail_bundle_v1(
    organization_id, id, false, false) as bundle
  from latest_receipt
)
select
  bundle #>> '{sales,0,operator_attribution,kind}' as attribution_kind,
  bundle #>> '{sales,0,operator_attribution,integrity}' as attribution_integrity,
  bundle #>> '{sales,0,operator_attribution,label}' as attribution_label,
  bundle #>> '{sales,0,cashier_name_snapshot}' as historical_cashier
from detail;
