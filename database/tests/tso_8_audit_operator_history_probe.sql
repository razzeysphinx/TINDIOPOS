-- Read-only attribution distribution for retained security and station access
-- audit records. Every source row resolves to exactly one canonical kind.
select attribution ->> 'kind' as attribution_kind,
  attribution ->> 'integrity' as attribution_integrity,
  count(*)::integer as event_count
from (
  select private.resolve_pos_operator_attribution_v1(
    audit.organization_id, audit.operator_session_id,
    audit.actor_employee_id, null, audit.store_id) as attribution
  from public.audit_logs audit
) resolved
group by 1, 2
order by 1, 2;

select attribution ->> 'kind' as attribution_kind,
  attribution ->> 'integrity' as attribution_integrity,
  count(*)::integer as event_count
from (
  select private.resolve_pos_operator_attribution_v1(
    event.organization_id, event.operator_session_id,
    event.actor_employee_id, null, event.store_id) as attribution
  from private.pos_access_events event
) resolved
group by 1, 2
order by 1, 2;
