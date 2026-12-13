-- ============================================================================
-- MT AURA — PRODUCT VARIANTS (COLOR / SIZE / MATERIAL) + WORKING ADMIN PAGES
-- Additive, idempotent migration — safe to re-run.
--
-- What this adds:
--   1. product_variants             — color / size / material / sku / price
--                                     delta / per-variant stock per product
--   2. cart_items.variant_id        — a cart line is one product + one variant
--   3. order_items.variant_id       — snapshot of the exact variant ordered
--      order_items.variant_label      human-readable ("Color: Black · Size: L")
--   4. Staff write policies for categories / banners / promotions — the Super
--      Admin can now grant these pages to an admin (Page Access console) and
--      the admin can actually manage them, not just look at them.
--
-- Run the whole file in Supabase Studio → SQL Editor → Run.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 01 · Product variants
--      stock = NULL means "inherit the product's stock counter".
--      price_delta is ADDED to the product price (e.g. +500 for a larger size).
-- ────────────────────────────────────────────────────────────────────────────
create table if not exists public.product_variants (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products(id) on delete cascade,
  color       text not null default '',
  size        text not null default '',
  material    text not null default '',
  sku         text not null default '',
  price_delta numeric(12,2) not null default 0,
  stock       integer check (stock is null or stock >= 0),
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  unique (product_id, color, size, material)
);

create index if not exists product_variants_product_idx
  on public.product_variants(product_id);

comment on table public.product_variants is
  'Optional per-product variants (color / size / material). Orders and cart lines reference a variant id and keep a human-readable variant_label snapshot.';

alter table public.product_variants enable row level security;

-- Everyone can read variants of published products; staff can read everything.
drop policy if exists product_variants_select on public.product_variants;
create policy product_variants_select on public.product_variants
  for select using (
    public.is_staff()
    or exists (
      select 1 from public.products p
       where p.id = product_id and p.status = 'active'
    )
  );

-- Staff (admins with products permissions + super admin) manage variants.
drop policy if exists product_variants_write_staff on public.product_variants;
create policy product_variants_write_staff on public.product_variants
  for all using (public.is_staff()) with check (public.is_staff());

-- ────────────────────────────────────────────────────────────────────────────
-- 02 · Cart lines become product + variant
-- ────────────────────────────────────────────────────────────────────────────
alter table public.cart_items
  add column if not exists variant_id uuid references public.product_variants(id) on delete cascade;

-- The old "one cart line per product" rule must allow one line PER VARIANT.
alter table public.cart_items
  drop constraint if exists cart_items_user_id_product_id_key;

create unique index if not exists cart_items_user_product_variant_key
  on public.cart_items (user_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ────────────────────────────────────────────────────────────────────────────
-- 03 · Order items keep the exact variant that was bought
-- ────────────────────────────────────────────────────────────────────────────
alter table public.order_items
  add column if not exists variant_id uuid references public.product_variants(id) on delete set null;
alter table public.order_items
  add column if not exists variant_label text not null default '';

create index if not exists order_items_variant_idx
  on public.order_items(variant_id);

-- ────────────────────────────────────────────────────────────────────────────
-- 04 · Admins granted a page can manage its data (Page Access fix)
--      Previously categories / banners / promotions were super-admin-only for
--      writes, so an admin who was granted the page got an empty read-only
--      screen. Staff may now manage them; the Super Admin still sees and can
--      do everything, and RLS still blocks customers.
-- ────────────────────────────────────────────────────────────────────────────
drop policy if exists categories_write_super on public.categories;
drop policy if exists categories_write_staff on public.categories;
create policy categories_write_staff on public.categories
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists banners_write_super on public.banners;
drop policy if exists banners_write_staff on public.banners;
create policy banners_write_staff on public.banners
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists promotions_write_super on public.promotions;
drop policy if exists promotions_write_staff on public.promotions;
create policy promotions_write_staff on public.promotions
  for all using (public.is_staff()) with check (public.is_staff());

-- ────────────────────────────────────────────────────────────────────────────
-- Verify (run these separately if you want to see the results):
--   select count(*) from public.product_variants;
--   select column_name from information_schema.columns
--    where table_name = 'order_items' and column_name like 'variant%';
--   select policy_name, cmd from pg_policies
--    where tablename in ('categories','banners','promotions','product_variants');
-- ============================================================================
