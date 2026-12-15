-- ============================================================================
-- MT AURA — HERO (mobile creative) + ADVANCE PAYMENT (proof after ordering)
-- ============================================================================
-- Two features in one migration — run ONCE in Supabase Studio → SQL Editor
-- → Run (idempotent).
--
-- ① HERO CAROUSEL — separate mobile creative
--    banners.mobile_image_url: a second, mobile-only photo per hero slide.
--    The storefront shows it ONLY on phones (full-bleed background) while
--    desktop keeps the wide creative — so each view gets art sized exactly
--    for it: no stretching, no cropped text.
--
-- ② ADVANCE PAYMENT — per-product toggle, proof submitted AFTER ordering
--    · products.advance_payment: admin toggles "advance payment" on a
--      product (e.g. delivery-fee advance / pay-before-dispatch).
--    · payment_proofs.amount: the amount the buyer says they transferred.
--    · submit_payment_proof(...) accepts p_amount (guest-friendly — the RPC
--      still verifies order number + phone; no login needed).
--    · track_guest_order(...) now returns needs_advance_payment — true when
--      ANY product in the order has the toggle ON. The confirmation screen
--      and the /track page show the payment panel for such orders — COD or
--      bank transfer alike — while payment is not yet confirmed.
-- ============================================================================


-- ────────────────────────────────────────────────────────────────────────────
-- 1 · Hero slides get a mobile-only creative
-- ────────────────────────────────────────────────────────────────────────────
alter table public.banners add column if not exists mobile_image_url text;


-- ────────────────────────────────────────────────────────────────────────────
-- 2 · Per-product "advance payment" toggle
-- ────────────────────────────────────────────────────────────────────────────
alter table public.products add column if not exists advance_payment boolean not null default false;


-- ────────────────────────────────────────────────────────────────────────────
-- 3 · Payment proofs carry the transferred amount
-- ────────────────────────────────────────────────────────────────────────────
alter table public.payment_proofs add column if not exists amount numeric;

-- Rebuild the submit RPC with the amount parameter (guest-friendly, the
-- order number + phone must still match the order).
drop function if exists public.submit_payment_proof(text, text, text, text, text, text);
create or replace function public.submit_payment_proof(
  p_order_number    text,
  p_phone           text,
  p_payment_date    text default '',
  p_transaction_id  text default '',
  p_screenshot_path text default '',
  p_notes           text default '',
  p_amount          numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_norm  text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_order record;
  v_proof uuid;
  v_amount numeric;
begin
  select id, order_number, payment_method into v_order
  from public.orders
  where upper(order_number) = upper(trim(coalesce(p_order_number, '')))
    and (
      regexp_replace(coalesce(guest_phone, ''), '\D', '', 'g') = v_norm
      or regexp_replace(coalesce(shipping_address->>'phone', ''), '\D', '', 'g') = v_norm
    )
  limit 1;

  if v_order.id is null then
    raise exception 'We could not match that order number and phone. Check them and try again.';
  end if;
  if nullif(trim(coalesce(p_payment_date, '')), '') is null
     and nullif(trim(coalesce(p_transaction_id, '')), '') is null then
    raise exception 'Add at least the payment date/time or the transaction ID.';
  end if;

  -- keep only sane positive amounts
  v_amount := nullif(p_amount, 0);
  if v_amount is not null and v_amount < 0 then
    v_amount := null;
  end if;

  insert into public.payment_proofs (
    order_id, order_number, payment_method, payment_date,
    transaction_id, screenshot_path, notes, uploaded_phone, amount, status
  ) values (
    v_order.id, v_order.order_number, v_order.payment_method,
    trim(coalesce(p_payment_date, '')),
    trim(coalesce(p_transaction_id, '')),
    trim(coalesce(p_screenshot_path, '')),
    trim(coalesce(p_notes, '')),
    trim(coalesce(p_phone, '')),
    v_amount,
    'pending'
  )
  returning id into v_proof;

  -- Carry the transaction id onto the payment row so it shows in Payments.
  if coalesce(trim(p_transaction_id), '') <> '' then
    update public.payments
       set transaction_ref = trim(p_transaction_id),
           updated_at      = now()
     where order_id = v_order.id;
  end if;

  return jsonb_build_object('ok', true, 'proof_id', v_proof, 'order_number', v_order.order_number);
end;
$$;

grant execute on function public.submit_payment_proof(text, text, text, text, text, text, numeric)
  to anon, authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 4 · Public tracking reports whether the order needs an advance payment
--    (any product in the order with the toggle ON). Everything else in the
--    function — matching, items, history — is unchanged.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.track_guest_order(
  p_order_number text,
  p_phone        text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_norm   text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_order  public.orders%rowtype;
  v_items  jsonb;
  v_hist   jsonb;
  v_needs_advance boolean := false;
begin
  if nullif(trim(coalesce(p_order_number, '')), '') is null or length(v_norm) < 7 then
    raise exception 'Enter your order number and the phone number used for the order.';
  end if;

  select * into v_order
  from public.orders o
  where upper(o.order_number) = upper(trim(p_order_number))
    and (
      regexp_replace(coalesce(o.guest_phone, ''), '\D', '', 'g') = v_norm
      or regexp_replace(coalesce(o.shipping_address->>'phone', ''), '\D', '', 'g') = v_norm
    )
  limit 1;

  if v_order.id is null then
    raise exception 'We could not find an order with those details. Check the order number and phone (try without spaces).';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'product_name', oi.product_name,
           'variant_label', oi.variant_label,
           'unit_price', oi.unit_price,
           'quantity', oi.quantity,
           'subtotal', oi.subtotal
         ) order by oi.id), '[]'::jsonb)
    into v_items
  from public.order_items oi
  where oi.order_id = v_order.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'status', h.status, 'note', h.note, 'created_at', h.created_at
         ) order by h.created_at), '[]'::jsonb)
    into v_hist
  from public.order_status_history h
  where h.order_id = v_order.id;

  -- ✅ advance payment: ON when any product in the order has the toggle set
  select exists (
    select 1
    from public.order_items oi
    join public.products p on p.id = oi.product_id
    where oi.order_id = v_order.id
      and p.advance_payment = true
  ) into v_needs_advance;

  return jsonb_build_object(
    'order_number',   v_order.order_number,
    'status',         v_order.status,
    'payment_status', v_order.payment_status,
    'payment_method', v_order.payment_method,
    'total',          v_order.total,
    'subtotal',       v_order.subtotal,
    'shipping_fee',   v_order.shipping_fee,
    'tax',            v_order.tax,
    'discount',       v_order.discount,
    'created_at',     v_order.created_at,
    'shipping_address', v_order.shipping_address,
    'tracking_number', v_order.tracking_number,
    'carrier',         v_order.carrier,
    'needs_advance_payment', v_needs_advance,
    'items',  v_items,
    'history', v_hist
  );
end;
$$;

grant execute on function public.track_guest_order(text, text) to anon, authenticated;
