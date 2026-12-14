-- ============================================================================
-- MT AURA — Product videos + multi-buy (bulk) pricing
-- ============================================================================
-- Run ONCE in Supabase Studio → SQL Editor → Run (idempotent, safe to re-run).
--
-- ① Product video — admins can attach one video per product
--    · products.video_url (public URL — uploaded to the new "product-videos"
--      bucket or any external CDN link)
--    · new public storage bucket "product-videos" (mp4/webm/mov/mkv, ≤ 50 MB)
--      with the same staff-only write rules as product-images
--
-- ② Multi-buy pricing — admins can set per-product discount tiers so buying
--    more costs less ("pack of two / plus one" deals), either a percentage or
--    a flat amount off:
--        [{ "min_qty": 2, "discount_type": "percent", "discount_value": 10 },
--         { "min_qty": 3, "discount_type": "amount",  "discount_value": 150 }]
--    · products.bulk_pricing (jsonb, shape-validated by a check constraint)
--    · orders.bulk_discount — how much the customer saved through tiers
--    · public.bulk_line_total(unit, qty, tiers) — ONE shared pricing rule used
--      by the guest-order RPC; the JS storefront mirrors it exactly
--    · place_guest_order() rebuilt to apply tiers server-side, and to also
--      restore the per-product delivery fee rules (custom / free / hidden /
--      default) that earlier hotfix versions had dropped, keeping the
--      PO-MT-####-###-#### number read-back fix
-- ============================================================================


-- ────────────────────────────────────────────────────────────────────────────
-- 1 · New columns
-- ────────────────────────────────────────────────────────────────────────────
alter table public.products
  add column if not exists video_url text;

alter table public.products
  add column if not exists bulk_pricing jsonb not null default '[]'::jsonb;

alter table public.orders
  add column if not exists bulk_discount numeric(12,2) not null default 0;

-- Shape guard: an array of tier objects
--   min_qty:        whole number ≥ 2
--   discount_type:  'percent' | 'amount'
--   discount_value: number > 0 (percent ≤ 100)
create or replace function public.valid_bulk_pricing(p jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(coalesce(p, '[]'::jsonb)) = 'array'
     and not exists (
       select 1
       from jsonb_array_elements(coalesce(p, '[]'::jsonb)) t
       where jsonb_typeof(t) <> 'object'
          or case
               when coalesce(t->>'min_qty', '') ~ '^\d+$'
                 then (t->>'min_qty')::int < 2
               else true
             end
          or coalesce(t->>'discount_type', '') not in ('percent', 'amount')
          or case t->>'discount_type'
               when 'percent' then
                 case
                   when coalesce(t->>'discount_value', '') ~ '^\d+(\.\d+)?$'
                     then (t->>'discount_value')::numeric > 100
                   else true
                 end
               when 'amount' then
                 case
                   when coalesce(t->>'discount_value', '') ~ '^\d+(\.\d+)?$'
                     then (t->>'discount_value')::numeric <= 0
                   else true
                 end
               else true
             end
     );
$$;

-- Attach the guard, tolerating projects where the function cannot be used
do $$
begin
  alter table public.products
    drop constraint if exists products_bulk_pricing_shape;
  alter table public.products
    add constraint products_bulk_pricing_shape
    check (public.valid_bulk_pricing(bulk_pricing));
exception when others then
  raise notice 'MT Aura: bulk pricing check constraint skipped (%)', sqlerrm;
  raise notice '  (the product form still validates tiers client-side)';
end;
$$;


-- ────────────────────────────────────────────────────────────────────────────
-- 2 · Storage — public "product-videos" bucket (≤ 50 MB, video files)
-- ────────────────────────────────────────────────────────────────────────────
do $$
begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'product-videos', 'product-videos', true, 52428800,
    array['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska']
  )
  on conflict (id) do update
    set public            = true,
        file_size_limit   = 52428800,
        allowed_mime_types = excluded.allowed_mime_types;
exception when others then
  raise notice 'MT Aura: product-videos bucket skipped (%)', sqlerrm;
  raise notice '  fix: create a public bucket "product-videos" under Dashboard → Storage';
end;
$$;

-- Extend the shared storage policies to cover the new bucket.
-- (Same policy names as schema.sql — recreated with the wider bucket list.)
do $$
begin
  drop policy if exists "mtaura_storage_select" on storage.objects;
  create policy "mtaura_storage_select" on storage.objects
    for select using (
      bucket_id in ('product-images','category-images','banners','avatars',
                    'chat-attachments','return-images','product-videos')
    );

  drop policy if exists "mtaura_storage_shop_insert" on storage.objects;
  create policy "mtaura_storage_shop_insert" on storage.objects
    for insert to authenticated with check (
      bucket_id in ('product-images','category-images','banners','product-videos')
      and public.is_staff()
    );

  drop policy if exists "mtaura_storage_shop_update" on storage.objects;
  create policy "mtaura_storage_shop_update" on storage.objects
    for update to authenticated using (
      bucket_id in ('product-images','category-images','banners','product-videos')
      and public.is_staff()
    ) with check (
      bucket_id in ('product-images','category-images','banners','product-videos')
      and public.is_staff()
    );

  drop policy if exists "mtaura_storage_shop_delete" on storage.objects;
  create policy "mtaura_storage_shop_delete" on storage.objects
    for delete to authenticated using (
      bucket_id in ('product-images','category-images','banners','product-videos')
      and public.is_staff()
    );
exception when others then
  raise notice 'MT Aura: storage policy update skipped (%)', sqlerrm;
  raise notice '  fix: allow staff writes on the "product-videos" bucket';
end;
$$;


-- ────────────────────────────────────────────────────────────────────────────
-- 3 · public.bulk_line_total — the ONE pricing rule for multi-buy tiers
--     Highest qualifying tier wins (largest min_qty ≤ qty).
--       percent → that % off the line total
--       amount  → flat amount off the line total (never below 0)
--     Returns the line total AFTER the discount, rounded to 2 decimals.
--     The storefront JS (utils/format.js · bulkLineTotal) mirrors this exactly.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.bulk_line_total(
  p_unit  numeric,
  p_qty   integer,
  p_tiers jsonb
)
returns numeric
language plpgsql
immutable
set search_path = public
as $$
declare
  v_best     jsonb;
  v_gross    numeric;
  v_discount numeric;
begin
  v_gross := coalesce(p_unit, 0) * coalesce(p_qty, 0);

  if p_tiers is null or jsonb_typeof(p_tiers) <> 'array' or v_gross <= 0 then
    return round(v_gross, 2);
  end if;

  select t into v_best
  from jsonb_array_elements(p_tiers) t
  where jsonb_typeof(t) = 'object'
    and coalesce(t->>'discount_type', '') in ('percent', 'amount')
    and coalesce(t->>'discount_value', '') ~ '^\d+(\.\d+)?$'
    and (t->>'discount_value')::numeric > 0
    and coalesce(t->>'min_qty', '') ~ '^\d+$'
    and (t->>'min_qty')::int >= 2
    and (t->>'min_qty')::int <= coalesce(p_qty, 0)
  order by (t->>'min_qty')::int desc
  limit 1;

  if v_best is null then
    return round(v_gross, 2);
  end if;

  if v_best->>'discount_type' = 'percent' then
    v_discount := v_gross * least((v_best->>'discount_value')::numeric, 100) / 100;
  else
    v_discount := least((v_best->>'discount_value')::numeric, v_gross);
  end if;

  return round(greatest(v_gross - v_discount, 0), 2);
end;
$$;


-- ────────────────────────────────────────────────────────────────────────────
-- 4 · place_guest_order — the only door for guest checkouts
--     Rebuilt from the proven versions to do ALL of:
--       a) per-product delivery fees  (custom / free / hidden / default —
--          restored from product_delivery_settings.sql, which the later
--          hotfix copies had dropped)
--       b) multi-buy tiers priced server-side (bulk_line_total)
--       c) PO-MT-####-###-#### number read-back after insert
--          (orders_assign_number trigger) so guests can track their order
--       d) jsonb loop variable (record ->> text is not a valid operator)
--     p_items: [{"product_id":"uuid","variant_id":"uuid"|null,"quantity":2}]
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
  v_order_id       uuid;
  v_order_number   text;
  v_name           text;
  v_phone          text;
  v_subtotal       numeric := 0;
  v_ship_fee       numeric;
  v_free_thr       numeric;
  v_tax_rate       numeric;
  v_tax            numeric;
  v_total          numeric;
  v_bulk_discount  numeric := 0;
  v_prod           record;
  v_variant        record;
  v_line           jsonb;   -- jsonb (NOT record) — record ->> text raises "operator does not exist"
  v_qty            integer;
  v_unit           numeric;
  v_gross          numeric;
  v_line_total     numeric;
  v_custom_ship    numeric := 0;
  v_has_default    boolean := false;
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

    select id, name, price, stock, delivery_fee_mode, delivery_fee, bulk_pricing
      into v_prod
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

    -- ── Multi-buy pricing (same rule as the storefront / bulk_line_total) ─
    v_gross      := v_unit * v_qty;
    v_line_total := public.bulk_line_total(v_unit, v_qty, v_prod.bulk_pricing);
    v_bulk_discount := v_bulk_discount + (v_gross - v_line_total);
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
  v_bulk_discount := round(v_bulk_discount, 2);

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
  -- order_number starts as a legacy-style placeholder; the
  -- orders_assign_number trigger replaces it with PO-MT-####-###-####.
  v_order_number := 'MTA-' || upper(to_char(now() at time zone 'utc', 'YYMMDDHH24MI'))
                    || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));

  insert into public.orders (
    order_number, customer_id, status, payment_status, payment_method,
    shipping_address, subtotal, shipping_fee, tax, discount, total,
    bulk_discount, notes, guest_phone, placed_via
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
    v_bulk_discount, nullif(p_notes, ''), v_phone, 'guest'
  )
  returning id into v_order_id;

  -- ✅ Read back the FINAL number assigned by the trigger.
  select o.order_number into v_order_number
    from public.orders o where o.id = v_order_id;

  -- ── Order items (snapshots with the SAME multi-buy pricing) ─────────────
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
    u.eff_unit,
    src.qty,
    eff.eff_line
  from jsonb_array_elements(p_items) el
  cross join lateral (select
    (el->>'product_id')::uuid                          as pid,
    nullif(el->>'variant_id', 'null')::uuid            as vid,
    -- floor() returns numeric — cast to integer so bulk_line_total(integer) matches
    greatest(1, floor(coalesce((el->>'quantity')::numeric, 1)))::integer as qty
  ) src
  join public.products p on p.id = src.pid
  left join public.product_variants pv on pv.id = src.vid
  cross join lateral (select
    p.price + coalesce(case when pv.id is not null and pv.product_id = p.id then pv.price_delta end, 0)
      as base_unit,
    public.bulk_line_total(
      p.price + coalesce(case when pv.id is not null and pv.product_id = p.id then pv.price_delta end, 0),
      src.qty,
      p.bulk_pricing
    ) as eff_line
  ) eff
  cross join lateral (select round(eff.eff_line / src.qty, 2) as eff_unit) u;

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
    'subtotal', v_subtotal,
    'total', v_total,
    'shipping_fee', v_ship_fee,
    'bulk_discount', v_bulk_discount,
    'payment_method', p_payment_method,
    'payment_status', 'pending',
    'status', 'pending'
  );
end;
$$;

grant execute on function public.place_guest_order(jsonb, jsonb, text, text) to anon, authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- Done. Admins can now attach a product video and set "buy more, save more"
-- tiers; both checkouts (guest + member) price them identically server- and
-- client-side, and the savings are stored on the order for the admin panel.
-- ────────────────────────────────────────────────────────────────────────────
