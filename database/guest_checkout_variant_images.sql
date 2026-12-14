-- ============================================================================
-- MT AURA — GUEST CHECKOUT + BANK TRANSFER PROOFS + VARIANT IMAGES
-- Additive, idempotent migration — safe to re-run.
--
-- What this adds:
--   1. product_variants.image_url  — a photo PER VARIANT. When a customer
--      picks a color the storefront swaps the gallery to that variant's pic.
--      Comes with demo variants (same product, different colors) so you can
--      see the effect immediately.
--   2. Guest orders — customers can place an order WITHOUT an account
--      (COD or bank transfer) through the SECURITY DEFINER RPC
--      place_guest_order(). Prices/stock are re-validated server side, so
--      guests cannot fake totals. Orders get guest_phone so they can be
--      tracked later with order number + phone.
--   3. track_guest_order() — public order tracking with order number + phone.
--   4. payment_proofs table + submit/review RPCs — after paying by bank
--      transfer the buyer uploads a screenshot, the payment date/time and the
--      transaction id; the Super Admin verifies or rejects it from the
--      Payments page. Private storage bucket "payment-proofs" (staff-only
--      read, anyone can upload).
--   5. Platform settings: WhatsApp contact number + bank account details,
--      all editable from Super Admin → Settings (the bank account number can
--      be changed any time without touching code).
--
-- NOTE on the card payment method: it is removed from the checkout UI; old
-- orders paid by card keep displaying correctly (the DB check still accepts
-- the legacy value).
--
-- Run the whole file in Supabase Studio → SQL Editor → Run.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 01 · Per-variant images
-- ────────────────────────────────────────────────────────────────────────────
alter table public.product_variants
  add column if not exists image_url text;

comment on column public.product_variants.image_url is
  'Photo shown on the storefront when THIS variant (e.g. this color) is selected. Falls back to the product gallery when empty.';

-- ────────────────────────────────────────────────────────────────────────────
-- 02 · Guest-ready orders
-- ────────────────────────────────────────────────────────────────────────────
-- customer_id becomes nullable: NULL = guest order.
alter table public.orders alter column customer_id drop not null;

-- Contact phone kept on the order row for guest tracking / proof matching.
alter table public.orders add column if not exists guest_phone text;
alter table public.orders add column if not exists placed_via text
  not null default 'account';                    -- 'account' | 'guest'

create index if not exists orders_guest_phone_idx on public.orders (guest_phone);

-- ────────────────────────────────────────────────────────────────────────────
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

  -- If the orders_assign_number trigger exists (member_order_product_ids.sql)
  -- it replaced the placeholder above with the final PO-MT number — read it
  -- back so the guest confirmation shows a number that actually tracks.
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
-- 04 · track_guest_order — public tracking with order number + phone
--      The phone must match the one on the order (guest or account order).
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
         ) order by oi.id), '[]'::jsonb)  -- order_items has no created_at column; use the pk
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
-- 05 · Payment proofs (bank transfer evidence uploaded by the buyer)
-- ────────────────────────────────────────────────────────────────────────────
create table if not exists public.payment_proofs (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders(id) on delete cascade,
  order_number   text not null,
  payment_method text not null default 'bank_transfer',
  payment_date   text not null default '',        -- when the buyer says they paid
  transaction_id text not null default '',        -- bank reference / txn id
  screenshot_path text not null default '',       -- path inside the payment-proofs bucket
  notes          text not null default '',
  uploaded_phone text not null default '',        -- phone used when submitting (guest-friendly)
  status         text not null default 'pending'
                 check (status in ('pending','verified','rejected')),
  reviewed_by    uuid references public.profiles(id) on delete set null,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);

create index if not exists payment_proofs_order_idx   on public.payment_proofs(order_id);
create index if not exists payment_proofs_status_idx  on public.payment_proofs(status, created_at);

alter table public.payment_proofs enable row level security;

drop policy if exists payment_proofs_staff_all on public.payment_proofs;
create policy payment_proofs_staff_all on public.payment_proofs
  for all using (public.is_staff()) with check (public.is_staff());

-- Customers may read proofs of their own orders (e.g. "my proof is pending").
drop policy if exists payment_proofs_select_own on public.payment_proofs;
create policy payment_proofs_select_own on public.payment_proofs
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and o.customer_id = auth.uid()
    )
  );

-- Buyers submit through submit_payment_proof() (below) — the RPC validates
-- that the phone matches the order, so there is no open anon insert policy.

-- Submit a proof: order number + phone must match the order.
create or replace function public.submit_payment_proof(
  p_order_number  text,
  p_phone         text,
  p_payment_date  text default '',
  p_transaction_id text default '',
  p_screenshot_path text default '',
  p_notes         text default ''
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

  insert into public.payment_proofs (
    order_id, order_number, payment_method, payment_date,
    transaction_id, screenshot_path, notes, uploaded_phone, status
  ) values (
    v_order.id, v_order.order_number, v_order.payment_method,
    trim(coalesce(p_payment_date, '')),
    trim(coalesce(p_transaction_id, '')),
    trim(coalesce(p_screenshot_path, '')),
    trim(coalesce(p_notes, '')),
    trim(coalesce(p_phone, '')),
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

grant execute on function public.submit_payment_proof(text, text, text, text, text, text) to anon, authenticated;

-- Staff decision — verifies/rejects a proof. Verified ⇒ payment + order are
-- marked paid atomically and the timeline gets a note.
create or replace function public.review_payment_proof(
  p_proof_id uuid,
  p_decision text            -- 'verified' | 'rejected'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_proof  record;
  v_actor  uuid := auth.uid();
begin
  if not public.is_staff() then
    raise exception 'Only MT Aura staff can review payment proofs.';
  end if;
  if p_decision not in ('verified', 'rejected') then
    raise exception 'Decision must be verified or rejected.';
  end if;

  select * into v_proof from public.payment_proofs where id = p_proof_id;
  if v_proof.id is null then
    raise exception 'That payment proof no longer exists.';
  end if;

  update public.payment_proofs
     set status = p_decision,
         reviewed_by = v_actor,
         reviewed_at = now()
   where id = p_proof_id;

  if p_decision = 'verified' then
    update public.payments
       set status = 'paid', updated_at = now()
     where order_id = v_proof.order_id;
    update public.orders
       set payment_status = 'paid', updated_at = now()
     where id = v_proof.order_id;
    insert into public.order_status_history (order_id, status, note, changed_by)
    values (v_proof.order_id, 'confirmed',
            'Payment verified via uploaded proof' ||
            case when coalesce(v_proof.transaction_id, '') <> ''
              then ' (Ref: ' || v_proof.transaction_id || ')' else '' end || '.',
            v_actor);
  end if;

  return jsonb_build_object('ok', true, 'proof_id', p_proof_id, 'status', p_decision);
end;
$$;

grant execute on function public.review_payment_proof(uuid, text) to authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 06 · Storage — private "payment-proofs" bucket
--      Anyone may UPLOAD a screenshot; only staff may read/manage them.
-- ────────────────────────────────────────────────────────────────────────────
do $$
begin
  insert into storage.buckets (id, name, public)
  values ('payment-proofs', 'payment-proofs', false)
  on conflict (id) do update set public = false;
exception when others then
  raise notice 'MT Aura seed: payment-proofs bucket skipped (%) — create it manually as a PRIVATE bucket', sqlerrm;
end;
$$;

do $$
begin
  drop policy if exists "mtaura_payment_proofs_upload" on storage.objects;
  create policy "mtaura_payment_proofs_upload" on storage.objects
    for insert to public with check (bucket_id = 'payment-proofs');

  drop policy if exists "mtaura_payment_proofs_read" on storage.objects;
  create policy "mtaura_payment_proofs_read" on storage.objects
    for select to authenticated using (
      bucket_id = 'payment-proofs' and public.is_staff()
    );

  drop policy if exists "mtaura_payment_proofs_manage" on storage.objects;
  create policy "mtaura_payment_proofs_manage" on storage.objects
    for update to authenticated using (
      bucket_id = 'payment-proofs' and public.is_staff()
    ) with check (bucket_id = 'payment-proofs' and public.is_staff());

  drop policy if exists "mtaura_payment_proofs_delete" on storage.objects;
  create policy "mtaura_payment_proofs_delete" on storage.objects
    for delete to authenticated using (
      bucket_id = 'payment-proofs' and public.is_staff()
    );
exception when others then
  raise notice 'MT Aura seed: payment-proof storage policies skipped (%)', sqlerrm;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 07 · Platform settings — WhatsApp number + bank account details
--      on conflict DO NOTHING: edits made in Super Admin → Settings are
--      never overwritten by re-running this migration.
-- ────────────────────────────────────────────────────────────────────────────
insert into public.platform_settings (key, value) values
  ('whatsapp_number',              '"+92 300 1234567"'::jsonb),
  ('bank_transfer_bank_name',      '"Meezan Bank"'::jsonb),
  ('bank_transfer_account_name',   '"MT Aura Trading"'::jsonb),
  ('bank_transfer_account_number', '"0123 0102 4567 8901"'::jsonb),
  ('bank_transfer_iban',           '"PK36 MEZN 0001 2301 0245 6789"'::jsonb),
  ('bank_transfer_instructions',
    '"Send the total amount to the account above, keep the receipt, then upload the screenshot with the payment date/time and transaction ID. We confirm within a few hours."'::jsonb)
on conflict (key) do nothing;

-- ────────────────────────────────────────────────────────────────────────────
-- 08 · DEMO DATA — same product, different colors, each with its own photo
--      Selecting a color on the product page swaps the gallery image.
--      Images are seeded from picsum (always load); replace the URLs with
--      your real product photos any time from Admin → Products → Edit.
-- ────────────────────────────────────────────────────────────────────────────
insert into public.product_variants (product_id, color, size, material, sku, price_delta, stock, sort_order, image_url)
select p.id, v.color, v.size, v.material, v.sku, v.price_delta, v.stock, v.sort_order, v.image_url
from (
  values
    -- Classic Denim Jacket — one photo per color wash
    ('classic-denim-jacket', 'Blue',     '', 'Denim', 'DJ-BLUE-M', 0,    12, 0, 'https://picsum.photos/seed/mt-denim-blue/800/800'),
    ('classic-denim-jacket', 'Black',    '', 'Denim', 'DJ-BLACK-M', 500,  9, 1, 'https://picsum.photos/seed/mt-denim-black/800/800'),
    ('classic-denim-jacket', 'Stone',    '', 'Denim', 'DJ-STONE-M', 300,  7, 2, 'https://picsum.photos/seed/mt-denim-stone/800/800'),
    -- Everyday Cotton Crew Tee — colors × sizes
    ('everyday-cotton-crew-tee', 'White', 'S', 'Cotton', 'T-W-S', 0,    25, 0, 'https://picsum.photos/seed/mt-tee-white/800/800'),
    ('everyday-cotton-crew-tee', 'White', 'M', 'Cotton', 'T-W-M', 0,    30, 1, 'https://picsum.photos/seed/mt-tee-white/800/800'),
    ('everyday-cotton-crew-tee', 'White', 'L', 'Cotton', 'T-W-L', 0,    18, 2, 'https://picsum.photos/seed/mt-tee-white/800/800'),
    ('everyday-cotton-crew-tee', 'Black', 'S', 'Cotton', 'T-B-S', 0,    22, 3, 'https://picsum.photos/seed/mt-tee-black/800/800'),
    ('everyday-cotton-crew-tee', 'Black', 'M', 'Cotton', 'T-B-M', 0,    26, 4, 'https://picsum.photos/seed/mt-tee-black/800/800'),
    ('everyday-cotton-crew-tee', 'Navy',  'M', 'Cotton', 'T-N-M', 100,  15, 5, 'https://picsum.photos/seed/mt-tee-navy/800/800'),
    ('everyday-cotton-crew-tee', 'Navy',  'L', 'Cotton', 'T-N-L', 100,  11, 6, 'https://picsum.photos/seed/mt-tee-navy/800/800'),
    -- Running Sneakers — colors × sizes
    ('running-sneakers-air-flex', 'Black', '40', 'Mesh', 'SN-B-40', 0,   8, 0, 'https://picsum.photos/seed/mt-sneaker-black/800/800'),
    ('running-sneakers-air-flex', 'Black', '42', 'Mesh', 'SN-B-42', 0,  10, 1, 'https://picsum.photos/seed/mt-sneaker-black/800/800'),
    ('running-sneakers-air-flex', 'Black', '44', 'Mesh', 'SN-B-44', 0,   6, 2, 'https://picsum.photos/seed/mt-sneaker-black/800/800'),
    ('running-sneakers-air-flex', 'Red',   '40', 'Mesh', 'SN-R-40', 200, 7, 3, 'https://picsum.photos/seed/mt-sneaker-red/800/800'),
    ('running-sneakers-air-flex', 'Red',   '42', 'Mesh', 'SN-R-42', 200, 9, 4, 'https://picsum.photos/seed/mt-sneaker-red/800/800'),
    ('running-sneakers-air-flex', 'Blue',  '42', 'Mesh', 'SN-BL-42', 200, 5, 5, 'https://picsum.photos/seed/mt-sneaker-blue/800/800'),
    -- Leather Crossbody Bag — one photo per color
    ('leather-crossbody-bag', 'Brown', '', 'Leather', 'BAG-BROWN', 0,    6, 0, 'https://picsum.photos/seed/mt-bag-brown/800/800'),
    ('leather-crossbody-bag', 'Black', '', 'Leather', 'BAG-BLACK', 0,    8, 1, 'https://picsum.photos/seed/mt-bag-black/800/800'),
    ('leather-crossbody-bag', 'Tan',   '', 'Leather', 'BAG-TAN',   400,  4, 2, 'https://picsum.photos/seed/mt-bag-tan/800/800'),
    -- Smart Watch Pro — strap/case colors
    ('smart-watch-pro-series-5', 'Midnight Black', '', 'Aluminium', 'SW-BLK', 0,    14, 0, 'https://picsum.photos/seed/mt-watch-black/800/800'),
    ('smart-watch-pro-series-5', 'Silver',        '', 'Aluminium', 'SW-SLV', 300,  10, 1, 'https://picsum.photos/seed/mt-watch-silver/800/800'),
    ('smart-watch-pro-series-5', 'Rose Gold',     '', 'Aluminium', 'SW-RSG', 800,   6, 2, 'https://picsum.photos/seed/mt-watch-rose/800/800')
) as v(slug, color, size, material, sku, price_delta, stock, sort_order, image_url)
join public.products p on p.slug = v.slug
on conflict (product_id, color, size, material) do update
  set image_url   = excluded.image_url,
      price_delta = excluded.price_delta,
      stock       = excluded.stock,
      sku         = excluded.sku,
      is_active   = true;

-- ────────────────────────────────────────────────────────────────────────────
-- Verify (run these separately if you want to see the results):
--   select count(*) from public.product_variants where image_url is not null;
--   select key, value from public.platform_settings
--    where key like 'bank_transfer%' or key = 'whatsapp_number';
--   select count(*) from public.payment_proofs;
--   select routine_name from information_schema.routines
--    where routine_schema = 'public'
--      and routine_name in ('place_guest_order','track_guest_order',
--                           'submit_payment_proof','review_payment_proof');
-- ============================================================================
