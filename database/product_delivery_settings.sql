-- ============================================================================
-- MT Aura — Per-product delivery fees, delivery estimates & order guarantees
-- ============================================================================
-- Run this ONCE in the Supabase SQL Editor (Dashboard → SQL Editor → New query).
-- It is idempotent: safe to re-run at any time, it never duplicates data.
--
-- What it adds
-- ------------
-- 01 · Six new columns on public.products:
--       delivery_fee_mode   'default' | 'custom' | 'free' | 'hidden'
--                           · default → the website-wide shipping fee from
--                             Settings (platform_settings.shipping_fee) is used,
--                             including the free-shipping threshold.
--                           · custom  → this product charges its own
--                             delivery_fee amount (added per cart line).
--                           · free    → free delivery for this product.
--                           · hidden  → no delivery fee is shown on the product
--                             page and nothing is charged at checkout.
--       delivery_fee        the custom amount (only used when mode = custom)
--       delivery_days_min / delivery_days_max   estimated delivery window in
--                           days. Both empty → NO estimate is shown to buyers.
--       delivery_time_note  free text, e.g. "Between 9:00 AM and 6:00 PM".
--                           Empty → not shown.
--       guarantee_note      per-product order guarantee text. Empty → the
--                           platform's standard buyer-protection text is shown.
-- 02 · Demo values on the seed products so every mode can be seen live.
-- 03 · place_guest_order() re-priced to apply the exact same per-product
--      delivery rules server-side (guest totals cannot be tampered with).
--
-- The storefront, cart and both checkout paths (account + guest) read these
-- columns automatically after the app is redeployed.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 01 · Columns on products
-- ────────────────────────────────────────────────────────────────────────────
alter table public.products
  add column if not exists delivery_fee_mode text not null default 'default'
    check (delivery_fee_mode in ('default', 'custom', 'free', 'hidden')),
  add column if not exists delivery_fee numeric(12,2)
    check (delivery_fee is null or delivery_fee >= 0),
  add column if not exists delivery_days_min integer
    check (delivery_days_min is null or delivery_days_min >= 0),
  add column if not exists delivery_days_max integer
    check (delivery_days_max is null or delivery_days_max >= 0),
  add column if not exists delivery_time_note text not null default '',
  add column if not exists guarantee_note     text not null default '';

comment on column public.products.delivery_fee_mode  is 'default = website shipping fee, custom = this product''s delivery_fee, free = free delivery, hidden = do not show/charge delivery';
comment on column public.products.delivery_fee       is 'Custom delivery fee charged once per cart line when delivery_fee_mode = custom';
comment on column public.products.delivery_days_min  is 'Estimated delivery window start (days). Null = hide the estimate.';
comment on column public.products.delivery_days_max  is 'Estimated delivery window end (days). Null = hide the estimate.';
comment on column public.products.delivery_time_note is 'Optional delivery time text, e.g. "Between 9:00 AM and 6:00 PM"';
comment on column public.products.guarantee_note     is 'Per-product order guarantee shown on the product page. Empty = platform default text.';

-- Keep existing rows sane: a product in custom mode must have an amount.
update public.products
   set delivery_fee_mode = 'default'
 where delivery_fee_mode = 'custom'
   and (delivery_fee is null or delivery_fee < 0);

-- ────────────────────────────────────────────────────────────────────────────
-- 02 · Demo values on the seed products (every mode, one example each)
--      Safe to re-run — pure updates keyed on slug.
-- ────────────────────────────────────────────────────────────────────────────
-- Custom fee + fast window + time note + guarantee
update public.products set
  delivery_fee_mode = 'custom',
  delivery_fee      = 150,
  delivery_days_min = 2,
  delivery_days_max = 4,
  delivery_time_note = 'Between 9:00 AM and 9:00 PM',
  guarantee_note    = '100% original stock, quality-checked before dispatch. 6-month warranty on the sole and stitching — we replace or refund, no questions asked.'
where slug = 'running-sneakers-air-flex';

-- Free delivery + estimate
update public.products set
  delivery_fee_mode = 'free',
  delivery_fee      = null,
  delivery_days_min = 3,
  delivery_days_max = 5,
  delivery_time_note = 'Delivered before 6:00 PM',
  guarantee_note    = 'Genuine leather guaranteed. If the bag arrives damaged or is not as described, we replace it or refund you in full.'
where slug = 'leather-crossbody-bag';

-- Website default fee + express window + manufacturer warranty
update public.products set
  delivery_fee_mode = 'default',
  delivery_fee      = null,
  delivery_days_min = 1,
  delivery_days_max = 3,
  delivery_time_note = '',
  guarantee_note    = 'Includes the official 1-year manufacturer warranty. MT Aura buyer protection covers every order end to end.'
where slug = 'smart-watch-pro-series-5';

-- Delivery info fully hidden for this product (no fee shown, nothing charged)
update public.products set
  delivery_fee_mode = 'hidden',
  delivery_fee      = null,
  delivery_days_min = null,
  delivery_days_max = null,
  delivery_time_note = '',
  guarantee_note    = '14-day easy returns. If the fit is not right, exchange it free of charge.'
where slug = 'everyday-cotton-crew-tee';

-- Plain default: uses the website shipping fee, no estimate, default guarantee
update public.products set
  delivery_fee_mode = 'default',
  delivery_fee      = null,
  delivery_days_min = null,
  delivery_days_max = null,
  delivery_time_note = '',
  guarantee_note    = ''
where slug = 'classic-denim-jacket';

-- ────────────────────────────────────────────────────────────────────────────
-- 03 · place_guest_order — re-priced to honour per-product delivery fees
--      Same rules the storefront applies:
--        · lines in 'custom' mode add their delivery_fee once per line
--        · 'free' / 'hidden' lines add nothing
--        · if ANY line is 'default', the platform shipping fee (with the
--          free-shipping threshold on the subtotal) is charged once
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
  v_custom_ship   numeric := 0;
  v_has_default   boolean := false;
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

    select id, name, price, stock, delivery_fee_mode, delivery_fee into v_prod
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

    -- ── Per-product delivery fee rules (mirrors the storefront) ──────────
    case coalesce(v_prod.delivery_fee_mode, 'default')
      when 'custom' then
        v_custom_ship := v_custom_ship + coalesce(v_prod.delivery_fee, 0);
      when 'default' then
        v_has_default := true;
      -- 'free' and 'hidden' add nothing
      else null;
    end case;
  end loop;
  v_subtotal := round(v_subtotal, 2);

  -- ── Shipping / tax from platform settings + per-product fees ────────────
  select coalesce(nullif(value #>> '{}', '')::numeric, 250)
    into v_ship_fee from public.platform_settings where key = 'shipping_fee';
  select coalesce(nullif(value #>> '{}', '')::numeric, 5000)
    into v_free_thr from public.platform_settings where key = 'free_shipping_threshold';
  select coalesce(nullif(value #>> '{}', '')::numeric, 0)
    into v_tax_rate from public.platform_settings where key = 'tax_rate';

  -- The website-wide fee applies only when at least one line uses 'default'
  if v_has_default then
    if v_free_thr > 0 and v_subtotal >= v_free_thr then
      v_ship_fee := 0;
    end if;
  else
    v_ship_fee := 0;
  end if;

  v_ship_fee := round(coalesce(v_ship_fee, 0) + v_custom_ship, 2);
  v_tax      := round(v_subtotal * v_tax_rate / 100, 2);
  v_total    := greatest(0, round(v_subtotal + v_ship_fee + v_tax, 2));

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
    'shipping_fee', v_ship_fee,
    'payment_method', p_payment_method,
    'payment_status', 'pending',
    'status', 'pending'
  );
end;
$$;

grant execute on function public.place_guest_order(jsonb, jsonb, text, text) to anon, authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- Done. Buyers now see per-product delivery fees, estimates and guarantees,
-- and both checkouts charge them correctly. The website-wide default amount
-- stays editable in Super Admin → Settings → "Shipping fee (PKR)".
-- ────────────────────────────────────────────────────────────────────────────
