-- ═══════════════════════════════════════════════════════════════════════════
-- MT Aura — Member numbers, PO-MT order IDs and 9-char item codes
-- ───────────────────────────────────────────────────────────────────────────
-- Run this ONCE in the Supabase SQL Editor. It is idempotent — safe to re-run.
--
-- What it adds:
--   1. profiles.member_no      — unique 4-digit account number, assigned the
--                                 moment a user joins (and backfilled for the
--                                 existing accounts). Displayed as 0001..9999.
--   2. orders.order_number     — new format, assigned by a trigger for every
--                                 new order:
--                                    PO-MT-<4-digit serial>-<3 random digits>-<member last 4>
--                                 e.g.  PO-MT-1001-482-0007
--                                 Guest orders (no account) use the last 4
--                                 digits of the phone given at checkout.
--   3. products.product_code   — 9-character random code (letters+numbers,
--                                 e.g. K7M2XQ94RD). Auto-generated when a
--                                 product is created without one, editable in
--                                 the product form at upload time. AFTER
--                                 creation only a Super Admin can change it —
--                                 admins get an error if they try.
--
-- The storefront shows the item code on the product page and the PO-MT
-- order number everywhere orders are listed or tracked.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- 1 · Member number on profiles
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.profiles add column if not exists member_no smallint;

create unique index if not exists profiles_member_no_uidx
  on public.profiles (member_no);

-- Cycles 1 → 9999 forever, so new signups always get a free 4-digit number.
create sequence if not exists public.member_no_seq
  as smallint minvalue 1 maxvalue 9999 cycle;

-- Backfill every existing account (oldest account gets the lowest number).
do $$
declare
  v_rec record;
  v_n    smallint;
begin
  for v_rec in select id from public.profiles where member_no is null order by created_at, id loop
    loop
      v_n := nextval('public.member_no_seq');
      exit when not exists (select 1 from public.profiles p where p.member_no = v_n);
    end loop;
    update public.profiles set member_no = v_n where id = v_rec.id;
  end loop;
end $$;

-- Re-create the signup trigger so every NEW account gets its number at join.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member_no smallint;
begin
  loop
    v_member_no := nextval('public.member_no_seq');
    exit when not exists (select 1 from public.profiles p where p.member_no = v_member_no);
  end loop;

  insert into public.profiles (id, email, full_name, phone, role, status, member_no)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, 'x@y.z'), '@', 1)),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    case
      when new.raw_user_meta_data->>'target_role' in ('admin', 'super_admin')
        then new.raw_user_meta_data->>'target_role'
      else 'customer'
    end,
    'active',
    v_member_no
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- (the trigger on_auth_user_created already points at this function name)

-- ─────────────────────────────────────────────────────────────────────────────
-- 2 · Item code on products (9 characters, letters + numbers)
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.products add column if not exists product_code text;

create unique index if not exists products_product_code_uidx
  on public.products (product_code);

-- Random 9-character code from an unambiguous alphabet (no 0/O, 1/I/L).
create or replace function public.gen_product_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code     text;
  i          int;
begin
  loop
    v_code := '';
    for i in 1 .. 9 loop
      v_code := v_code || substr(v_alphabet, floor(random() * length(v_alphabet))::int + 1, 1);
    end loop;
    exit when not exists (select 1 from public.products p where p.product_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Backfill existing products.
do $$
begin
  update public.products
     set product_code = public.gen_product_code()
   where product_code is null;
end $$;

-- Fill in a code automatically when a product is created without one, and
-- normalise (uppercase, letters/numbers only) the code the admin typed.
create or replace function public.ensure_product_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.product_code, '') = '' then
    new.product_code := public.gen_product_code();
  else
    new.product_code := upper(regexp_replace(new.product_code, '[^A-Za-z0-9]', '', 'g'));
    if char_length(new.product_code) <> 9 then
      raise exception 'Item code must be exactly 9 letters and/or numbers (got "%").',
        new.product_code;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists products_ensure_code on public.products;
create trigger products_ensure_code
  before insert on public.products
  for each row execute function public.ensure_product_code();

-- After creation, ONLY the Super Admin may change the item code.
create or replace function public.protect_product_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.product_code is distinct from old.product_code
     and not public.is_super_admin() then
    raise exception 'Only the Super Admin can change an item code after the product is created.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists products_protect_code on public.products;
create trigger products_protect_code
  before update on public.products
  for each row execute function public.protect_product_code();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3 · Public order number  PO-MT-####-###-####
-- ─────────────────────────────────────────────────────────────────────────────

-- 4-digit serial (1001 → 9999, then wraps) — the "item id" block.
create sequence if not exists public.order_serial_seq
  as integer minvalue 1001 maxvalue 9999 cycle;

create or replace function public.assign_order_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tail      text;
  v_serial    integer;
  v_rand      text;
  v_candidate text;
  v_tries     integer := 0;
begin
  -- Keep any explicit non-legacy number (backwards compatibility).
  if new.order_number is not null and new.order_number not like 'MTA-%' then
    return new;
  end if;

  -- Last 4 digits of the buyer: the account member number for signed-in
  -- customers, otherwise the digits of the guest's phone, otherwise 0000.
  if new.customer_id is not null then
    select lpad(p.member_no::text, 4, '0') into v_tail
      from public.profiles p where p.id = new.customer_id;
  end if;

  if coalesce(v_tail, '') = '' then
    v_tail := regexp_replace(
      coalesce(to_jsonb(new) ->> 'guest_phone', coalesce(new.shipping_address ->> 'phone', '')),
      '\D', '', 'g');
    v_tail := right(v_tail, 4);
    if char_length(v_tail) < 4 then v_tail := '0000'; end if;
  end if;

  loop
    v_tries    := v_tries + 1;
    v_serial   := nextval('public.order_serial_seq');
    v_rand     := lpad(floor(random() * 1000)::int::text, 3, '0');
    v_candidate := 'PO-MT-' || v_serial::text || '-' || v_rand || '-' || v_tail;
    exit when not exists (select 1 from public.orders o where o.order_number = v_candidate)
           or v_tries >= 8;
  end loop;

  new.order_number := v_candidate;
  return new;
end;
$$;

drop trigger if exists orders_assign_number on public.orders;
create trigger orders_assign_number
  before insert on public.orders
  for each row execute function public.assign_order_number();

-- ─────────────────────────────────────────────────────────────────────────────
-- 4 · place_guest_order — refresh the order number AFTER the trigger runs
--     (re-created verbatim from guest_checkout_variant_images.sql, with the
--     final PO-MT number read back so the guest sees the real ID)
-- ─────────────────────────────────────────────────────────────────────────────

drop function if exists public.place_guest_order(jsonb, jsonb, text, text);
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
  -- order_number is left as a legacy-style placeholder; the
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

  -- Read back the FINAL number assigned by the trigger.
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 5 · Grant execute (idempotent safety net)
-- ─────────────────────────────────────────────────────────────────────────────

grant execute on function public.place_guest_order(jsonb, jsonb, text, text) to anon, authenticated;
grant execute on function public.gen_product_code() to authenticated;

-- Done. New accounts get a member number, new orders get PO-MT-####-###-####,
-- and products carry a 9-character item code that only the Super Admin can
-- change after creation.
