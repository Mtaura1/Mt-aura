-- ============================================================================
-- MT AURA — HOTFIX: "null value in column user_id of relation notifications
--             violates not-null constraint" when admin updates a GUEST order
-- ============================================================================
--
-- Symptom: in Admin → Orders → open a guest order → change the status →
--          the update fails with
--          'null value in column "user_id" of relation "notifications"
--           violates not-null constraint'.
--
-- Cause:   the trigger  log_order_status_history()  fires after every order
--          status change and writes an in-app notification to the customer
--          (notifications.user_id = orders.customer_id). A GUEST order has
--          no account, so customer_id is NULL — the notification insert
--          breaks the NOT NULL constraint and rolls the whole UPDATE back.
--
-- Fixed by this file — run it ONCE in Supabase Studio → SQL Editor → Run
-- (safe to re-run, idempotent):
--
-- ① notifications.user_id is now nullable
--    System events that concern an order without an account (guest orders)
--    can no longer crash anything. Member notifications are unchanged.
--
-- ② log_order_status_history() rebuilt with a guard
--    · the status-history row is ALWAYS written (timeline keeps working
--      for guest orders — visible on the /track page);
--    · the in-app customer notification is only written when the order
--      actually belongs to a member account (customer_id is not null).
--      Guest orders simply skip it — there is no account to notify.
--
-- Nothing else changes: statuses, payments, tracking, RLS and grants are
-- exactly as before.
-- ============================================================================


-- ────────────────────────────────────────────────────────────────────────────
-- 1 · notifications.user_id becomes nullable
--     (guest-related events have no profile to attach to)
-- ────────────────────────────────────────────────────────────────────────────
alter table public.notifications alter column user_id drop not null;


-- ────────────────────────────────────────────────────────────────────────────
-- 2 · log_order_status_history — history row always, notification only
--     for member orders
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.log_order_status_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status then
    insert into public.order_status_history (order_id, status, note, changed_by)
    values (
      new.id,
      new.status,
      case new.status
        when 'confirmed'  then 'Order confirmed by the MT Aura team.'
        when 'processing' then 'Your items are being packed.'
        when 'shipped'    then 'Package handed to the carrier — on its way.'
        when 'delivered'  then 'Delivered. Enjoy your order!'
        when 'cancelled'  then 'Order cancelled.'
        else 'Status updated to ' || new.status || '.'
      end,
      auth.uid()
    );

    -- ✅ FIX: guest orders have customer_id = NULL (no account exists), so
    -- there is nobody to notify in-app. Only member orders get a
    -- notification — the guest follows the order on the /track page instead.
    if new.customer_id is not null then
      insert into public.notifications (user_id, title, message, type, link)
      values (
        new.customer_id,
        'Order ' || new.order_number || ' update',
        'Your order ' || new.order_number || ' is now ' || replace(new.status, '_', ' ') || '.',
        'order',
        '/account/orders'
      );
    end if;
  end if;

  if new.status = 'delivered' and new.delivered_at is null then
    new.delivered_at := now();
  end if;

  return new;
end;
$$;

-- Trigger wiring is unchanged — re-create defensively so the new function
-- body is guaranteed to be the one attached.
drop trigger if exists orders_history_log on public.orders;
create trigger orders_history_log
  after update on public.orders
  for each row execute function public.log_order_status_history();
