-- ============================================================================
-- MT AURA — HOTFIX: guest order flow (tracking crash + untrackable order number)
-- ============================================================================
--
-- Two problems fixed by this file — run it ONCE in
-- Supabase Studio → SQL Editor → Run (safe to re-run, idempotent).
--
-- ① Track Order page crashed for every lookup
--    Symptom: /track returned the raw database error
--             "column oi.created_at does not exist"
--    Cause:   track_guest_order() aggregated items with ORDER BY oi.created_at,
--             but order_items has no created_at column. Fixed → ORDER BY oi.id
--             (the primary key — keeps the original insertion order).
--
-- ② Guest confirmation showed an order number that could not be tracked
--    Symptom: after placing a guest order the confirmation screen showed
--             "MTA-…", while the order is actually stored as "PO-MT-…" (the
--             orders_assign_number trigger assigns the final PO-MT-####-###-####
--             number on insert). Tracking with the MTA- number failed with
--             "We could not find an order…".
--    Cause:   the current place_guest_order() returned the pre-trigger
--             placeholder number instead of re-reading the final one after the
--             insert. Fixed → read back the stored number and return it, so
--             the confirmation screen, WhatsApp message and payment-proof form
--             all use the real, trackable PO-MT number.
--
-- Nothing else changes: prices, stock checks, items, payments, timeline and
-- grants are exactly as before. Both functions keep their current signatures.
-- ============================================================================


-- ────────────────────────────────────────────────────────────────────────────
-- 1 · track_guest_order — public tracking with order number + phone
--     FIX: order by oi.id (order_items has no created_at column)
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
    'items',  v_items,
    'history', v_hist
  );
end;
$$;

grant execute on function public.track_guest_order(text, text) to anon, authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 2 · place_guest_order — the only door for guest checkouts
--     FIX: after the INSERT, re-read the FINAL order number that the
--          orders_assign_number trigger stored (PO-MT-####-###-####) and
--          return it, so guests see a number that actually tracks.
--     (Everything else is byte-for-byte the current behaviour.)
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.place_guest_order(
  p_address        jsonb,
  p_items          jsonb,
  p_payment_method text,
  p_notes          text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id      uuid;
  v_order_number  text;
  v_name          text;
  v_phone         text;
  v_subtotal      numeric := 0;
  v_ship_fee      numeric;
  v_free_thr      numeric;
  v_tax_rate      numeric;
  v_tax           numeric;
  v_total         numeric;
  v_prod          record;
  v_variant       record;
  v_line          jsonb;   -- jsonb (NOT record) — record ->> text raises "operator does not exist"
  v_qty           integer;
  v_unit          numeric;
  v_line_total    numeric;
begin
  -- ── Validate payment method — card is no longer offered ────────────────
  if p_payment_method not in ('cash_on_delivery', 'bank_transfer') then
    raise exception 'This payment method is not available. Please choose Cash on Delivery or Bank Transfer.';
  end if;

  -- ── Validate the delivery address ───────────────────────────────────────
  v_name  := nullif(trim(coalesce(p_address->>'full_name', '')), '');
  v_phone := nullif(trim(coalesce(p_address->>'phone', '')), '');
  if v_name is null or v_name ilike '%XXX%' then
    raise exception 'Please enter the full name for delivery.';
  end if;
  if v_phone is null or length(regexp_replace(v_phone, '\D', '', 'g')) < 7 then
    raise exception 'Please enter a valid phone number — we use it to contact you about the order.';
  end if;
  if nullif(trim(coalesce(p_address->>'line1', '')), '') is null
     or nullif(trim(coalesce(p_address->>'city', '')), '') is null
     or nullif(trim(coalesce(p_address->>'postal_code', '')), '') is null
     or nullif(trim(coalesce(p_address->>'country', '')), '') is null then
    raise exception 'Please complete the delivery address (street, city, postal code and country).';
  end if;

  -- ── Validate items ──────────────────────────────────────────────────────
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;

  -- select the element AS jsonb into the jsonb variable (select * would
  -- wrap it in a record, and record ->> text is not a valid operator)
  for v_line in select jsonb_array_elements(p_items) loop
    v_qty := greatest(1, floor(coalesce((v_line->>'quantity')::numeric, 1)));
    if v_line->>'product_id' is null then
      raise exception 'A cart line is missing its product.';
    end if;

    select id, name, price, stock into v_prod
    from public.products
    where id = (v_line->>'product_id')::uuid and status = 'active';
    if v_prod.id is null then
      raise exception 'A product in your cart is no longer available.';
    end if;

    v_unit := v_prod.price;
    if v_line->>'variant_id' is not null and (v_line->>'variant_id')::text <> 'null' then
      select * into v_variant from public.product_variants
      where id = (v_line->>'variant_id')::uuid
        and product_id = v_prod.id
        and is_active;
      if v_variant.id is null then
        raise exception '"%" is no longer available in the selected option.', v_prod.name;
      end if;
      v_unit := v_unit + coalesce(v_variant.price_delta, 0);
      if coalesce(v_variant.stock, v_prod.stock) < v_qty then
        raise exception '"%" (option %) only has % unit(s) left.', v_prod.name, coalesce(v_variant.color, 'selected'), coalesce(v_variant.stock, v_prod.stock);
      end if;
    else
      if v_prod.stock < v_qty then
        raise exception '"%" only has % unit(s) left.', v_prod.name, v_prod.stock;
      end if;
    end if;

    v_line_total := v_unit * v_qty;
    v_subtotal   := v_subtotal + v_line_total;
  end loop;
  v_subtotal := round(v_subtotal, 2);

  -- ── Shipping / tax from platform settings (same rules as the storefront) ─
  select coalesce(nullif(value #>> '{}', '')::numeric, 250)
    into v_ship_fee from public.platform_settings where key = 'shipping_fee';
  select coalesce(nullif(value #>> '{}', '')::numeric, 5000)
    into v_free_thr from public.platform_settings where key = 'free_shipping_threshold';
  select coalesce(nullif(value #>> '{}', '')::numeric, 0)
    into v_tax_rate from public.platform_settings where key = 'tax_rate';

  if v_free_thr > 0 and v_subtotal >= v_free_thr then
    v_ship_fee := 0;
  end if;
  v_tax   := round(v_subtotal * v_tax_rate / 100, 2);
  v_total := greatest(0, round(v_subtotal + v_ship_fee + v_tax, 2));

  -- ── Insert the guest order ──────────────────────────────────────────────
  -- order_number starts as a legacy-style placeholder; the
  -- orders_assign_number trigger replaces it with PO-MT-####-###-####.
  v_order_number := 'MTA-' || upper(to_char(now() at time zone 'utc', 'YYMMDDHH24MI'))
                    || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));

  insert into public.orders (
    order_number, customer_id, status, payment_status, payment_method,
    shipping_address, subtotal, shipping_fee, tax, discount, total,
    notes, guest_phone, placed_via
  ) values (
    v_order_number, null, 'pending', 'pending', p_payment_method,
    jsonb_build_object(
      'full_name', v_name,
      'phone', v_phone,
      'email', coalesce(nullif(trim(coalesce(p_address->>'email', '')), ''), ''),
      'line1', coalesce(p_address->>'line1', ''),
      'line2', coalesce(p_address->>'line2', ''),
      'city', coalesce(p_address->>'city', ''),
      'state', coalesce(p_address->>'state', ''),
      'postal_code', coalesce(p_address->>'postal_code', ''),
      'country', coalesce(p_address->>'country', '')
    ),
    v_subtotal, v_ship_fee, v_tax, 0, v_total,
    nullif(p_notes, ''), v_phone, 'guest'
  )
  returning id into v_order_id;

  -- ✅ FIX: read back the FINAL number assigned by the trigger.
  select o.order_number into v_order_number
    from public.orders o where o.id = v_order_id;

  -- ── Order items (snapshots, same shape as account checkouts) ────────────
  insert into public.order_items (order_id, product_id, variant_id, variant_label,
                                  product_name, product_sku, unit_price, quantity, subtotal)
  select
    v_order_id,
    p.id,
    case when pv.id is not null and pv.product_id = p.id then pv.id end,
    trim(concat_ws(' · ',
      case when pv.product_id = p.id and coalesce(pv.color, '')    <> '' then 'Color: '    || pv.color    end,
      case when pv.product_id = p.id and coalesce(pv.size, '')     <> '' then 'Size: '     || pv.size     end,
      case when pv.product_id = p.id and coalesce(pv.material, '') <> '' then 'Material: ' || pv.material end
    )),
    p.name,
    coalesce(case when pv.product_id = p.id then nullif(pv.sku, '') end, p.sku, ''),
    case when pv.id is not null and pv.product_id = p.id
         then p.price + coalesce(pv.price_delta, 0) else p.price end,
    src.qty,
    round(case when pv.id is not null and pv.product_id = p.id
                then p.price + coalesce(pv.price_delta, 0) else p.price end * src.qty, 2)
  from jsonb_array_elements(p_items) el
  cross join lateral (select
    (el->>'product_id')::uuid                          as pid,
    nullif(el->>'variant_id', 'null')::uuid            as vid,
    greatest(1, floor(coalesce((el->>'quantity')::numeric, 1))) as qty
  ) src
  join public.products p on p.id = src.pid
  left join public.product_variants pv on pv.id = src.vid;

  -- ── Payment row ─────────────────────────────────────────────────────────
  insert into public.payments (order_id, amount, method, status)
  values (v_order_id, v_total, p_payment_method, 'pending');

  -- ── Tracking timeline seed ──────────────────────────────────────────────
  insert into public.order_status_history (order_id, status, note)
  values (v_order_id, 'pending',
          case when p_payment_method = 'cash_on_delivery'
            then 'Guest order placed — pay cash on delivery.'
            else 'Guest order placed — awaiting bank transfer proof.' end);

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total', v_total,
    'payment_method', p_payment_method,
    'payment_status', 'pending',
    'status', 'pending'
  );
end;
$$;

grant execute on function public.place_guest_order(jsonb, jsonb, text, text) to anon, authenticated;
