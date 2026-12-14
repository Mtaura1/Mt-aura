-- ═══════════════════════════════════════════════════════════════════════════════
-- MT AURA — SUPPORT CHAT POWER PACK
-- Adds three things to the customer-support chat:
--   1. support_scripts        — editable canned-response scripts (templates) that
--                               agents pick / auto-suggest inside the conversation
--   2. issue_support_refund() — issue a refund right from a chat (goes into the
--                               refunds queue + notifies the customer instantly)
--   3. bump_support_script_usage() — usage counter for script analytics
-- Also: multi-format chat attachments (PDF, Word, Excel, TXT, ZIP…) need NO SQL —
-- the public "chat-attachments" bucket already accepts any file type.
--
-- ▶ Run this whole file in: Supabase Dashboard → SQL Editor → New query → Run
--   (idempotent — safe to run more than once)
-- ═══════════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────────
-- 1. SUPPORT SCRIPTS (canned responses / templates)
-- ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.support_scripts (
  id               uuid primary key default gen_random_uuid(),
  title            text not null,
  category         text not null default 'General'
                   check (category in (
                     'Greeting', 'Order & shipping', 'Refund & returns', 'Coupon',
                     'Payment', 'Apology', 'Closing', 'General'
                   )),
  body             text not null,
  trigger_keywords text[] not null default '{}',
  icon             text not null default 'message'
                   check (icon in (
                     'message', 'gift', 'banknote', 'truck', 'package',
                     'heart', 'alert', 'search', 'check', 'zap'
                   )),
  is_active        boolean not null default true,
  sort_order       integer not null default 0,
  usage_count      integer not null default 0,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

alter table public.support_scripts enable row level security;

drop policy if exists "scripts_staff_read" on public.support_scripts;
create policy "scripts_staff_read" on public.support_scripts
  for select to authenticated using (public.is_staff());

drop policy if exists "scripts_staff_insert" on public.support_scripts;
create policy "scripts_staff_insert" on public.support_scripts
  for insert to authenticated with check (public.is_staff());

drop policy if exists "scripts_staff_update" on public.support_scripts;
create policy "scripts_staff_update" on public.support_scripts
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "scripts_super_delete" on public.support_scripts;
create policy "scripts_super_delete" on public.support_scripts
  for delete to authenticated using (public.is_super_admin());

create index if not exists support_scripts_active_idx
  on public.support_scripts (is_active, sort_order);

-- Starter script library — inserted only when the table is still empty
insert into public.support_scripts (title, category, body, trigger_keywords, icon, sort_order)
select * from (values
  (
    'Warm welcome',
    'Greeting',
    $body$Hi {customer_name},

Thank you for reaching out to MT Aura! I am your support agent today. Could you share a few more details about what you need help with, so I can sort it out right away?$body$,
    array['hello','hi','hey','good morning','good evening','help'],
    'heart', 1
  ),
  (
    'Looking into your order',
    'Order & shipping',
    $body$Thank you, {customer_name}. I have located order {order_number} and I am checking its current status right now. I will update you here within the next few minutes.$body$,
    array['order','status','where is','track','shipment','dispatch'],
    'package', 2
  ),
  (
    'Shipping delay + apology',
    'Apology',
    $body$Hi {customer_name},

I am really sorry — order {order_number} is running later than promised. It is on its way and I am personally tracking it with the courier. You will see tracking updates here as soon as it moves. Thank you for your patience.$body$,
    array['late','delay','delayed','still waiting','not arrived','long time','when will'],
    'truck', 3
  ),
  (
    'Refund initiated',
    'Refund & returns',
    $body$Good news, {customer_name} — I have initiated a refund of {amount} for order {order_number}.

It is now with our refunds team and you will receive a confirmation as soon as it is completed. Thank you for your patience, and sorry again for the trouble.$body$,
    array['refund','money back','my money','cancel and refund','give me my'],
    'banknote', 4
  ),
  (
    'Return instructions',
    'Refund & returns',
    $body$No problem at all, {customer_name}. I have noted your return request for order {order_number}.

Please pack the item securely in its original packaging with all tags and accessories, then attach the courier receipt here. Once it reaches our warehouse and passes a quick inspection, we will start your refund right away.$body$,
    array['return','send back','exchange','wrong item','wrong size','replace'],
    'package', 5
  ),
  (
    'Goodwill coupon sent',
    'Coupon',
    $body$We are truly sorry about the experience, {customer_name}.

As a goodwill gesture I have issued you a personal, single-use coupon: {coupon_code}. Apply it at checkout on your next order — it is linked to your account and cannot be used by anyone else.$body$,
    array['coupon','discount','voucher','compensation','promo code'],
    'gift', 6
  ),
  (
    'Payment proof request',
    'Payment',
    $body$Thanks for confirming, {customer_name}. To verify your payment for order {order_number}, please attach the transaction receipt or a screenshot here — PDF or image is fine. I will confirm it and update your order right away.$body$,
    array['payment','paid','receipt','proof','transferred','bank','easypaisa','jazzcash'],
    'search', 7
  ),
  (
    'Damaged item — need photos',
    'Refund & returns',
    $body$I am so sorry the item arrived damaged, {customer_name}.

Could you attach a few photos of the product and the packaging here? As soon as I can see the condition, I will arrange a replacement or a full refund for order {order_number} immediately.$body$,
    array['damaged','broken','defective','torn','faulty','cracked','missing'],
    'alert', 8
  ),
  (
    'Resolved — happy to help',
    'Closing',
    $body$Wonderful — I am glad we could sort this out for you, {customer_name}!

If anything else comes up, just reply here or open a new ticket anytime. Happy shopping with MT Aura!$body$,
    array['thank','thanks','thank you','resolved','fixed','works now','perfect'],
    'check', 9
  ),
  (
    'Polite close-out',
    'Closing',
    $body$I will mark this conversation as resolved for now, {customer_name}. If the issue ever comes back, replying here reopens it instantly.

Thank you for shopping with MT Aura!$body$,
    array['close','done','bye','nothing else','all good'],
    'message', 10
  )
) as seed(title, category, body, trigger_keywords, icon, sort_order)
where not exists (select 1 from public.support_scripts);

-- ───────────────────────────────────────────────────────────────────────────────
-- 2. ISSUE A REFUND FROM A SUPPORT CHAT
--    Staff-only. Validates the order, records a refund (status: pending — it
--    lands in the refunds queue for a super admin to complete), notifies the
--    customer in-app and touches the ticket.
-- ───────────────────────────────────────────────────────────────────────────────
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

  insert into public.refunds (order_id, amount, status, processed_by)
  values (p_order_id, round(p_amount, 2), 'pending', coalesce(p_staff_id, auth.uid()))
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

-- ───────────────────────────────────────────────────────────────────────────────
-- 3. SCRIPT USAGE COUNTER (staff-only, atomic increment)
-- ───────────────────────────────────────────────────────────────────────────────
create or replace function public.bump_support_script_usage(p_script_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.support_scripts
     set usage_count = usage_count + 1
   where id = p_script_id
     and public.is_staff();
$$;

grant execute on function public.bump_support_script_usage(uuid) to authenticated;

-- Done. Refresh of the schema cache happens automatically.
