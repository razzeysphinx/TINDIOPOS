# TSO-3 station cash checkout dependency map

Status: implementation map, **not an enablement gate**. Date: 2026-10-30.
The TSO handover and TSO-1 product contract remain authoritative. This map
records the concrete dependencies found before relaxing employee columns.

## Existing checkout path

`private.checkout_sale_v1` in migration `0002` is the narrowest complete
checkout: it validates cart and payments, locks the idempotency request, quotes
active products, records sale items and stock movements, settles payments, and
issues a receipt. It is about 640 lines and derives `actor_employee_id` from
`private.current_profile_id()`. `private.checkout_advanced_sale` also depends
on that profile and adds discounts, tax, loyalty, tickets, and other options.
A station grant cannot call either function as a shared operator without
falsely claiming an account employee. The station implementation should cover
ordinary anonymous cash sales first; all advanced features stay denied until
their own capability and attribution review.

| Dependency | Current behavior | Required station behavior |
| --- | --- | --- |
| `checkout_requests.actor_employee_id` | Required and used to compare idempotent replays | Keep real employee for individual sessions; allow null only with a scoped operator session and compare that session on replay. |
| `sales.cashier_employee_id` and shift trigger | Employee required; `assign_open_shift_to_sale` selects a shift opened by that cashier | Shared sale has null cashier and session kind `SHARED_LOCATION_OPERATOR`. Lock one open register shift owned by an identifiable manager; record its ID as custody, not as the operator. Individual mode retains its real employee. |
| `sales.operator_session_id`, kind, label | Migration `0027` derives and locks identity | Insert the session in the initial sale write; no later attribution patch. The shared label remains visible on receipts. |
| `inventory_movements.actor_employee_id` | Required; insert trigger rejects null | Sale movements for shared mode need a null employee plus a scoped operator session tied to the source sale. Other movement types must still require a real employee. Composite component movements must inherit that session. |
| Payments and receipts | New rows inherit the sale session through `0027` | Verify their persisted session, totals, and receipt snapshot in both modes; no client-supplied actor. |
| Receipt detail | Legacy `<>` cashier check was unsafe for a null cashier | Migration `0028` uses `IS DISTINCT FROM`. Migration `0031` adds a grant and current-session scoped station read; `0032` returns the issued receipt ID from checkout. |
| Receipt history | Employee equality or store-wide permission controls visibility | Preserve account privacy, and add station-scoped receipt access for the current operator where the product contract permits it. |
| Sales by employee report | Groups by cashier employee ID/name | Keep shared activity separate with explicit kind and null employee ID; never fold it into a manager's employee totals. Verify report/export totals reconcile. |
| Legacy clients and RLS | Account-linked functions and table grants expect employees | Preserve old behavior. The dedicated station DB role gets only EXECUTE on the new transaction RPC, never direct financial-table writes. |

## Transaction boundary

The new public RPC must validate the device secret and signed grant's session
binding through the backend, then **recheck** the station, session, policy,
current permissions (`pos.access`, `sales.create`, `payments.accept`), and open
shift under the checkout transaction. The backend's `station-authorize.ts`
check alone is subject to a change between its read and the SQL write. The
RPC must accept the session ID as a lookup key, never an asserted employee or
permission list. It must require one enabled cash payment, reject customer,
discount, ticket, loyalty, manual price, and electronic payment fields for
this first slice, and preserve checkout idempotency and stock safeguards.

The database migration that relaxes required employee columns must include
replacement constraints, triggers, a fully tested checkout RPC, receipt and
report compatibility, and restricted EXECUTE grants in one transaction. The
SQL probe must cover individual and shared sale, replay, switched session,
wrong device/store/register, stale permission/policy, closed shift, price and
stock change, payment mismatch, component stock, receipt privacy, reporting,
and zero remaining fixtures. The backend route and live API probe follow
before shared mode can be enabled.
