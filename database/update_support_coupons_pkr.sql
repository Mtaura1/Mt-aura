-- ============================================================================
-- MT AURA — SUPPORT TICKET ⇄ ORDER LINKS, GOODWILL COUPONS & PKR CURRENCY
-- Additive, idempotent migration — safe to re-run.
--
-- What this adds:
--   1. support_tickets.order_id        — link a customer ticket to an order
--   2. support_coupons                 — single-use goodwill coupons issued by
--                                        support from a ticket (personal codes)
--   3. redeem_support_coupon() RPC     — atomic checkout redemption (ownership,
--                                        expiry, minimum subtotal, single use)
--   4. Platform settings → PKR         — currency, shipping fee, thresholds,
--                                        announcement bar text
--
-- Run the whole file in Supabase Studio → SQL Editor → Run.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 01 · Link tickets to orders
-- ────────────────────────────────────────────────────────────────────────────
alter table public.support_tickets
  add column if not exists order_id uuid references public.orders(id) on delete set null;

create index if not exists support_tickets_order_idx
  on public.support_tickets(order_id);

comment on column public.support_tickets.order_id is
  'Order the ticket is about (chosen by the customer, or linked by support).';

-- RLS: the existing policies on support_tickets already allow the customer to
-- insert their own row (with order_id) and staff to update it — nothing to add.

-- ────────────────────────────────────────────────────────────────────────────
-- 02 · Goodwill coupons issued by support
-- ────────────────────────────────────────────────────────────────────────────
create table if not exists public.support_coupons (
  id             uuid primary key default gen_random_uuid(),
  code           text unique not null,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  order_id       uuid references public.orders(id) on delete set null,
  ticket_id      uuid references public.support_tickets(id) on delete set null,
  discount_type  text not null default 'fixed'
                 check (discount_type in ('fixed', 'percentage')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  min_subtotal   numeric(12,2) not null default 0 check (min_subtotal >= 0),
  expires_at     timestamptz not null default now() + interval '14 days',
  used_at        timestamptz,
  used_order_id  uuid references public.orders(id) on delete set null,
  note           text default '',
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now()
);

create index if not exists support_coupons_user_idx    on public.support_coupons(user_id);
create index if not exists support_coupons_order_idx   on public.support_coupons(order_id);
create index if not exists support_coupons_ticket_idx  on public.support_coupons(ticket_id);

alter table public.support_coupons enable row level security;

-- Customers can see their own coupons; staff can see everything.
drop policy if exists support_coupons_select on public.support_coupons;
create policy support_coupons_select on public.support_coupons
  for select using (
    auth.uid() = user_id
    or public.is_staff()
  );

-- Only staff may issue (insert) coupons.
drop policy if exists support_coupons_insert_staff on public.support_coupons;
create policy support_coupons_insert_staff on public.support_coupons
  for insert with check (public.is_staff());

-- Only staff may edit coupon rows directly; the customer-side redemption
-- happens through the security-definer RPC below.
drop policy if exists support_coupons_update_staff on public.support_coupons;
create policy support_coupons_update_staff on public.support_coupons
  for update using (public.is_staff()) with check (public.is_staff());

-- No delete policy: nobody deletes coupons (audit trail preserved).

-- ────────────────────────────────────────────────────────────────────────────
-- 03 · Checkout redemption RPC — atomic, secure, single use
--      Returns the discount amount in PKR.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.redeem_support_coupon(
  p_code     text,
  p_user_id  uuid,
  p_subtotal numeric
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon   public.support_coupons%rowtype;
  v_discount numeric;
begin
  select *
    into v_coupon
    from public.support_coupons
   where code = upper(btrim(coalesce(p_code, '')))
     and user_id = p_user_id
   limit 1
   for update;

  if not found then
    raise exception 'This coupon code is not valid for your account.';
  end if;

  if v_coupon.used_at is not null then
    raise exception 'This coupon has already been used.';
  end if;

  if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
    raise exception 'This coupon has expired.';
  end if;

  if coalesce(p_subtotal, 0) < v_coupon.min_subtotal then
    raise exception 'This coupon requires a minimum subtotal of Rs %.', v_coupon.min_subtotal;
  end if;

  v_discount :=
    case
      when v_coupon.discount_type = 'percentage'
        then least(round(coalesce(p_subtotal, 0) * v_coupon.discount_value / 100.0, 2), coalesce(p_subtotal, 0))
      else least(v_coupon.discount_value, coalesce(p_subtotal, 0))
    end;

  v_discount := greatest(v_discount, 0);

  update public.support_coupons
     set used_at      = now(),
         used_order_id = null   -- linked from the app if needed
   where id = v_coupon.id;

  return v_discount;
end;
$$;

grant execute on function public.redeem_support_coupon(text, uuid, numeric) to authenticated;

-- Optional: record which order actually consumed the coupon (best effort from
-- the app after the order insert — ignored if it fails).
create or replace function public.mark_support_coupon_used(p_code text, p_order_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.support_coupons
     set used_order_id = p_order_id
   where code = upper(btrim(p_code))
     and used_at is not null
     and used_order_id is null;
$$;

grant execute on function public.mark_support_coupon_used(text, uuid) to authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 04 · Currency → PKR (Pakistani Rupees)
-- ────────────────────────────────────────────────────────────────────────────
insert into public.platform_settings (key, value) values
  ('currency',                '"PKR"'::jsonb),
  ('shipping_fee',            '250'::jsonb),
  ('express_fee',             '600'::jsonb),
  ('free_shipping_threshold', '5000'::jsonb),
  ('announcement',            '"Free shipping on orders over Rs 5,000 — MT Aura summer event is live!"'::jsonb)
on conflict (key) do update
  set value = excluded.value;

-- ────────────────────────────────────────────────────────────────────────────
-- 05 · OPTIONAL — convert product prices from USD to PKR (~ ×280).
--      ⚠ DESTRUCTIVE to the current catalogue numbers. Uncomment ONLY if your
--      products were entered as dollar values and you want them in rupees.
--      Existing orders keep their historical totals (they are snapshots).
--
-- update public.products
--    set price         = round(price * 280, 0),
--        compare_price = case when compare_price is not null
--                             then round(compare_price * 280, 0) end;
-- ────────────────────────────────────────────────────────────────────────────

-- Verify (run these separately if you want to see the results):
--   select key, value from public.platform_settings
--    where key in ('currency','shipping_fee','free_shipping_threshold','announcement');
--   select * from public.support_coupons limit 5;
