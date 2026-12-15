-- ============================================================================
-- MT AURA — FLASH SALES PAGE ACCESS + FEATURED PRODUCTS MANAGEMENT
-- ============================================================================
-- Two things in one migration:
--
-- 1) FLASH SALES PERMISSION (Page Access)
--    Adds a dedicated `flash_sales.manage` permission so the Super Admin can
--    grant the Flash Sales page to any administrator from
--    Super Admin → People & Access → Page Access. The admin console shows
--    "Flash Sales" when the admin holds `flash_sales.manage` OR the older
--    `promotions.manage` grant — so both paths keep working.
--
-- 2) FEATURED PRODUCTS MANAGEMENT
--    A curated `featured_products` table backing the new
--    Admin → Catalog → Featured Products page (and the same page in the
--    Super Admin console). Both admins and the Super Admin can:
--      · feature / unfeature any product
--      · upload a CUSTOM picture shown for the product on the storefront
--        featured strip (falls back to the product's own first image)
--      · set sort order + active toggle — everything manageable from there
--    Existing products already marked `featured = true` are seeded in so
--    nothing the store shows today is lost.
--
-- Run ONCE in Supabase Studio → SQL Editor → Run (idempotent).
-- ============================================================================

-- ── 1) flash_sales.manage permission ────────────────────────────────────────
insert into public.permissions (key, label, category)
values ('flash_sales.manage', 'Manage Flash Sale page', 'Marketing')
on conflict (key) do nothing;

-- ── 2) featured_products table ──────────────────────────────────────────────
create table if not exists public.featured_products (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  custom_image text,
  sort_order   integer not null default 0,
  is_active    boolean not null default true,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (product_id)
);

create index if not exists featured_products_active_idx on public.featured_products(is_active, sort_order);

-- keep updated_at fresh on every edit
create or replace function public.touch_featured_product()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists featured_products_touch on public.featured_products;
create trigger featured_products_touch
  before update on public.featured_products
  for each row execute function public.touch_featured_product();

-- Seed with every product the store already flags as featured so the
-- storefront strip stays identical until the team curates it here.
insert into public.featured_products (product_id, sort_order, is_active)
select p.id, row_number() over (order by p.created_at asc) - 1, true
from public.products p
where p.featured = true
  and not exists (select 1 from public.featured_products fp where fp.product_id = p.id);

-- ── RLS ─────────────────────────────────────────────────────────────────────
-- Public: only ACTIVE curated entries are readable (anon + customers).
-- Staff (admin / super_admin): full control from the management page.
alter table public.featured_products enable row level security;

drop policy if exists featured_products_select on public.featured_products;
create policy featured_products_select on public.featured_products
  for select using (is_active = true or public.is_staff());

drop policy if exists featured_products_insert on public.featured_products;
create policy featured_products_insert on public.featured_products
  for insert with check (public.is_staff());

drop policy if exists featured_products_update on public.featured_products;
create policy featured_products_update on public.featured_products
  for update using (public.is_staff()) with check (public.is_staff());

drop policy if exists featured_products_delete on public.featured_products;
create policy featured_products_delete on public.featured_products
  for delete using (public.is_staff());

grant select on public.featured_products to anon, authenticated;
grant insert, update, delete on public.featured_products to authenticated;
