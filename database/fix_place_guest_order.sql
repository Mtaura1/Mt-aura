-- ═══════════════════════════════════════════════════════════════════════════════
-- MT AURA — HOTFIX: place_guest_order() crashes with
--   "operator does not exist: record --> unknown"
--   (shown as a red toast when a guest tries to place an order)
--
-- Root cause: the loop variable inside the function was declared RECORD and the
-- code used `v_line ->> 'quantity'` on it. `->>` only works on jsonb, not on a
-- plpgsql record. This file replaces the function with the corrected version
-- (loop variable is now jsonb). Nothing else changes — orders, items, payments
-- and the timeline are created exactly as before.
--
-- Run this whole file in: Supabase Dashboard → SQL Editor → New query → Run
-- (safe to run any number of times — it only replaces the one function)
-- ═══════════════════════════════════════════════════════════════════════════════

-- 03 · place_guest_order — the ONLY door for guest checkouts
--      Re-prices every line from the database, checks stock, inserts the
--      order + items + payment row in one shot. Payment methods are limited
--      to COD and bank transfer (card is gone).
--      p_items format: [{"product_id":"uuid","variant_id":"uuid"|null,"quantity":2}]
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
        raise exception '"%" (option %) only has % unit(s) left.', v_prod.name, v_variant.color, coalesce(v_variant.stock, v_prod.stock);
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

  -- Read back the FINAL number assigned by the orders_assign_number trigger
  -- (PO-MT-####-###-####) so the guest sees a number that actually tracks.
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

-- ────────────────────────────────────────────────────────────────────────────
