-- ============================================================================
-- email_access_refund_note.sql
-- Three fixes in one migration:
--
-- 1. EMAIL CENTER ACCESS — the admin role loads its permissions from the
--    role_permissions table, so the new `email.manage` permission must be
--    granted there (not only in the frontend defaults). Granted to the
--    built-in admin role and to any custom role that already handles support.
--
-- 2. SUPER ADMIN SUPPORT CHAT — no DB change needed (is_staff() already covers
--    super_admin); the console nav entry is added by the site deploy.
--
-- 3. REFUND NOTE — public.refunds had no note column, so the note typed in the
--    support-chat refund dialog was never stored on the refund record and
--    could not be shown in the Refunds queue. This adds the column (plus the
--    linked ticket) and rewrites issue_support_refund to persist the note.
--
-- Run once in Supabase SQL Editor. Safe to re-run.
-- ============================================================================

-- ── 1 · Grant email.manage to staff roles ───────────────────────────────────
insert into public.permissions (key, label, category)
values ('email.manage', 'Send & manage email center', 'Operations')
on conflict (key) do nothing;

-- Built-in admin role
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.name = 'admin' and p.key = 'email.manage'
on conflict (role_id, permission_id) do nothing;

-- Any custom role that already handles support gets email parity
insert into public.role_permissions (role_id, permission_id)
select rp.role_id, p.id
from public.role_permissions rp
join public.permissions sp on sp.id = rp.permission_id and sp.key = 'support.handle'
cross join public.permissions p
where p.key = 'email.manage'
on conflict (role_id, permission_id) do nothing;

-- ── 3 · Refund note column + linked ticket ──────────────────────────────────
alter table public.refunds
  add column if not exists note      text not null default '',
  add column if not exists ticket_id uuid references public.support_tickets(id) on delete set null;

-- ── 3b · issue_support_refund now persists the note on the refund row ──────
create or replace function public.issue_support_refund(
  p_order_id  uuid,
  p_amount    numeric,
  p_ticket_id uuid default null,
  p_note      text default '',
  p_staff_id  uuid default null
)
returns public.refunds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order  public.orders%rowtype;
  v_refund public.refunds%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Only support staff can issue refunds.';
  end if;

  if p_order_id is null then
    raise exception 'An order is required — link an order to this conversation first.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Refund amount must be greater than zero.';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if v_order.id is null then
    raise exception 'Order not found.';
  end if;

  insert into public.refunds (order_id, amount, status, processed_by, note, ticket_id)
  values (
    p_order_id,
    round(p_amount, 2),
    'pending',
    coalesce(p_staff_id, auth.uid()),
    coalesce(p_note, ''),
    p_ticket_id
  )
  returning * into v_refund;

  insert into public.notifications (user_id, title, message, type, link)
  values (
    v_order.customer_id,
    'Refund initiated for ' || v_order.order_number,
    'A refund of Rs ' || to_char(v_refund.amount, 'FM999999990.00')
      || ' for order ' || v_order.order_number
      || ' has been initiated by our support team. You will receive a confirmation as soon as it is completed.'
      || case when coalesce(p_note, '') = '' then '' else ' Note from support: ' || p_note end,
    'refund',
    '/account/orders'
  );

  if p_ticket_id is not null then
    update public.support_tickets set updated_at = now() where id = p_ticket_id;
  end if;

  return v_refund;
end;
$$;

grant execute on function public.issue_support_refund(uuid, numeric, uuid, text, uuid) to authenticated;

-- Verify:
-- select r.name, p.key from public.role_permissions rp
--   join public.roles r on r.id = rp.role_id
--   join public.permissions p on p.id = rp.permission_id
--  where p.key = 'email.manage';
-- select column_name from information_schema.columns
--  where table_name = 'refunds' and column_name in ('note','ticket_id');
