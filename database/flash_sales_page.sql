-- ============================================================================
-- MT AURA — FLASH SALE PAGE
-- ============================================================================
-- A dedicated, admin-curated Flash Sale page (/flash-sale on the storefront).
--
-- What it enables
--   · Admins create flash sale entries in Admin → Platform → Flash Sales:
--       - upload a promo VIDEO (stored in the same "product-videos" bucket,
--         folder flash-sales/, mp4/webm/mov up to 50 MB)
--       - LINK one product to the video — customers who click the video
--         land directly on that product's page
--       - add their own title + subtitle details shown next to the video
--       - optional "ends at" time — the page renders a live countdown
--       - active toggle + sort order, all fully customizable
--   · The public page autoplays every entry's video (muted, looping, no
--     buttons) and shows the LINKED product's live details — price,
--     discount, rating, stock — so whatever the product detail shows is
--     reflected here. Only relevant, admin-chosen entries appear.
--
-- Run ONCE in Supabase Studio → SQL Editor → Run (idempotent).
-- ============================================================================

create table if not exists public.flash_sales (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  subtitle    text default '',
  video_url   text not null,
  product_id  uuid references public.products(id) on delete set null,
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  ends_at     timestamptz,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists flash_sales_active_idx  on public.flash_sales(is_active, sort_order);
create index if not exists flash_sales_product_idx on public.flash_sales(product_id);

-- keep updated_at fresh on every edit
create or replace function public.touch_flash_sale()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists flash_sales_touch on public.flash_sales;
create trigger flash_sales_touch
  before update on public.flash_sales
  for each row execute function public.touch_flash_sale();

-- ── RLS ─────────────────────────────────────────────────────────────────────
-- Public: only ACTIVE entries are readable (anon + customers).
-- Staff (admin / super_admin): full control.
alter table public.flash_sales enable row level security;

drop policy if exists flash_sales_select on public.flash_sales;
create policy flash_sales_select on public.flash_sales
  for select using (is_active = true or public.is_staff());

drop policy if exists flash_sales_insert on public.flash_sales;
create policy flash_sales_insert on public.flash_sales
  for insert with check (public.is_staff());

drop policy if exists flash_sales_update on public.flash_sales;
create policy flash_sales_update on public.flash_sales
  for update using (public.is_staff()) with check (public.is_staff());

drop policy if exists flash_sales_delete on public.flash_sales;
create policy flash_sales_delete on public.flash_sales
  for delete using (public.is_staff());

-- The joined product is read through the products SELECT policy (active or
-- staff), so a flash sale pointing at a paused product shows without price
-- details for guests — never an error.
grant select on public.flash_sales to anon, authenticated;
grant insert, update, delete on public.flash_sales to authenticated;
