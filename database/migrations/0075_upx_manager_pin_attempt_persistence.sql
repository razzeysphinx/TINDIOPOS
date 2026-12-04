begin;
CREATE OR REPLACE FUNCTION "private"."approve_manager_approval"("target_organization_id" "uuid", "target_approval_request_id" "uuid", "target_approver_employee_number" "text", "target_pin" "text") RETURNS TABLE("approval_request_id" "uuid", "approved_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  requester_employee_id uuid;
  request public.approval_requests%rowtype;
  approver public.employees%rowtype;
  credential private.employee_pin_credentials%rowtype;
  required_permission text;
  next_failed_attempts integer;
begin
  requester_employee_id := private.current_employee_id(target_organization_id);
  if requester_employee_id is null then
    raise exception 'An active employee is required.' using errcode = '42501';
  end if;

  select * into request
  from public.approval_requests approval_request
  where approval_request.id = target_approval_request_id
    and approval_request.organization_id = target_organization_id
  for update;

  if request.id is null then
    raise exception 'The approval request was not found.' using errcode = 'P0002';
  end if;

  if request.requested_by_employee_id is distinct from requester_employee_id then
    raise exception 'Only the requesting employee can present this approval.' using errcode = '42501';
  end if;

  if request.operation_code='discounts.apply' and request.request_payload ? 'checkoutKey' then
    raise exception 'Present this action through the original station approval flow.' using errcode='42501';
  end if;
  if request.status <> 'PENDING' or request.expires_at <= now() then
    if request.status = 'PENDING' then
      update public.approval_requests
      set status = 'EXPIRED', updated_at = now()
      where id = request.id and organization_id = request.organization_id;
    end if;
    raise exception 'This approval request is no longer pending.' using errcode = '23514';
  end if;

  select * into approver
  from public.employees employee
  where employee.organization_id = target_organization_id
    and employee.employee_number = upper(trim(coalesce(target_approver_employee_number, '')))
    and employee.status = 'active'
  for key share;

  required_permission := private.approval_operation_permission(request.operation_code);
  if approver.id is null
    or approver.id = requester_employee_id
    or not private.employee_has_permission(target_organization_id, approver.id, 'approvals.authorize')
    or not private.employee_has_permission(target_organization_id, approver.id, required_permission)
    or not exists (
      select 1
      from public.employee_stores employee_store
      where employee_store.organization_id = target_organization_id
        and employee_store.employee_id = approver.id
        and employee_store.store_id = request.store_id
    ) then
    raise exception 'A qualified manager assigned to this store must approve the request.' using errcode = '42501';
  end if;

  select * into credential
  from private.employee_pin_credentials pin_credential
  where pin_credential.employee_id = approver.id
  for update;

  if credential.employee_id is null then
    raise exception 'Manager PIN approval is unavailable. Set a secure manager PIN first.' using errcode = '42501';
  end if;

  if credential.locked_until is not null and credential.locked_until > now() then
    raise exception 'This manager PIN is temporarily locked. Try again later.' using errcode = '42501';
  end if;

  if coalesce(target_pin, '') !~ '^[0-9]{6,12}$'
    or credential.pin_hash <> extensions.crypt(target_pin, credential.pin_hash) then
    next_failed_attempts := case
      when credential.failed_window_started_at is null
        or credential.failed_window_started_at < now() - interval '15 minutes' then 1
      else credential.failed_attempts + 1
    end;

    update private.employee_pin_credentials
    set
      failed_attempts = least(next_failed_attempts, 5),
      failed_window_started_at = case
        when credential.failed_window_started_at is null
          or credential.failed_window_started_at < now() - interval '15 minutes' then now()
        else credential.failed_window_started_at
      end,
      locked_until = case when next_failed_attempts >= 5 then now() + interval '15 minutes' else null end,
      updated_at = now()
    where employee_id = approver.id;

    if next_failed_attempts >= 5 then
      perform private.write_audit_log(
        target_organization_id,
        'MANAGER_PIN_LOCKED',
        request.operation_code,
        approver.id,
        approver.id,
        request.store_id,
        request.register_id,
        request.id,
        request.requested_amount_minor,
        null,
        jsonb_build_object('lock_minutes', 15)
      );
    end if;

    -- Returning no row preserves the failed-attempt update in the caller transaction.
    return;
  end if;

  update private.employee_pin_credentials
  set failed_attempts = 0, failed_window_started_at = null, locked_until = null, updated_at = now()
  where employee_id = approver.id;

  update public.approval_requests
  set
    status = 'APPROVED',
    approved_by_employee_id = approver.id,
    decided_at = now(),
    updated_at = now()
  where id = request.id and organization_id = request.organization_id;

  perform private.write_audit_log(
    target_organization_id,
    'APPROVAL_APPROVED',
    request.operation_code,
    approver.id,
    requester_employee_id,
    request.store_id,
    request.register_id,
    request.id,
    request.requested_amount_minor,
    request.reason,
    jsonb_build_object('expires_at', request.expires_at)
  );

  return query select request.id, now();
end;
$_$;

commit;
