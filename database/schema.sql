-- ============================================================================
--  MT AURA MARKETPLACE — FINAL SUPABASE SCHEMA (v4 · COMPLETE REBUILD)
-- ============================================================================
--  This file matches the MT Aura React app EXACTLY (src/services/*.js) and
--  adds everything requested in the final review:
--
--  1. ORDERS + TRACKING (every section)
--     orders · order_items · order_status_history · payments · refunds
--     tracking_number + carrier on orders, automatic tracking timeline:
--     every status change writes a history row and notifies the customer.
--     Demo orders (pending / processing / shipped / delivered / cancelled)
--     are seeded so every dashboard shows real data.
--
--  2. SUPABASE STORAGE BUCKETS (uploads)
--     product-images · category-images · banners · avatars
--     chat-attachments · return-images  — all public-read buckets with RLS
--     policies. The app uploads product photos, banner images, avatars,
--     chat files and return evidence into these buckets.
--
--  3. WORKING SUPPORT CHAT
--     support_tickets + support_messages (attachment_url, realtime enabled)
--     + RLS for customer ↔ admin conversations + a seeded demo ticket.
--
--  4. SUPER-ADMIN ROLE PROTECTION
--     A database trigger + SECURITY DEFINER RPCs make role/status changes
--     impossible for anyone except a Super Admin (or the SQL backend).
--     The frontend renders those buttons as LOCKED / PROTECTED.
--
--  5. PER-ADMIN PAGE ACCESS
--     admin_permissions grants specific dashboard pages to specific admins
--     (edited from the Super Admin console, merged into the admin's session).
--
--  6. ERROR FIXES CARRIED FORWARD
--     • 42703 provider_name — identity seeding introspects auth.identities
--       at runtime and writes only columns that exist in THIS project.
--     • 42P01 — tables are created BEFORE any policy/function references.
--
--  HOW TO INSTALL
--    Supabase Dashboard → SQL Editor → paste this ENTIRE file → Run.
--    Safe to re-run: the pre-flight cleanup drops MT Aura objects first,
--    auth.users accounts are never deleted (profiles are re-synced).
--
--  DEMO LOGINS (password: MTAura@123)
--    superadmin@mtaura.com  → /super-admin   (Super Admin console)
--    admin@mtaura.com       → /admin         (Administrator console)
--    customer@mtaura.com    → /account       (Customer dashboard)
-- ============================================================================

-- ATOMIC RUN: everything below executes as ONE transaction. If any statement
-- fails, the whole script rolls back and your database stays untouched —
-- no more half-installed states.
begin;

-- ============================================================================
-- 00 · PRE-FLIGHT CLEANUP (drops every MT Aura object from earlier installs)
-- ============================================================================

drop table if exists
  public.subscribers, public.audit_logs, public.admin_permissions, public.role_permissions,
  public.support_coupons, public.product_variants,
  public.permissions, public.roles, public.platform_settings, public.settings,
  public.promotions, public.banners, public.notifications, public.support_messages,
  public.support_tickets, public.order_status_history, public.refunds, public.payments,
  public.return_requests, public.returns, public.reviews, public.order_items,
  public.orders, public.wishlist_items, public.cart_items, public.products,
  public.categories, public.addresses, public.profiles,
  -- table names used by older install scripts (harmless if absent)
  public.brands, public.coupons, public.carts, public.user_addresses, public.product_reviews
cascade;

drop function if exists public.handle_new_user() cascade;
drop function if exists public.protect_profile_columns() cascade;
drop function if exists public.touch_updated_at() cascade;
drop function if exists public.guard_order_updates() cascade;
drop function if exists public.handle_order_item_stock() cascade;
drop function if exists public.refresh_product_rating() cascade;
drop function if exists public.is_super_admin() cascade;
drop function if exists public.is_staff() cascade;
drop function if exists public.is_admin() cascade;
drop function if exists public.get_user_role() cascade;
drop function if exists public.mta_seed_email_identity(uuid, text) cascade;
drop function if exists public.admin_create_user(text, text, text, text, text) cascade;
drop function if exists public.admin_update_user_role(uuid, text) cascade;
drop function if exists public.admin_set_user_status(uuid, text) cascade;
drop function if exists public.admin_delete_user(uuid) cascade;
drop function if exists public.apply_promotion(text) cascade;

drop trigger if exists on_auth_user_created on auth.users;

-- ============================================================================
-- 01 · TABLES  (created FIRST — policies and functions come later)
-- ============================================================================

-- ── Access control ──────────────────────────────────────────────────────────
create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  label       text not null,
  description text default '',
  is_system   boolean not null default false,
  created_at  timestamptz not null default now()
);

create table public.permissions (
  id       uuid primary key default gen_random_uuid(),
  key      text not null unique,
  label    text not null,
  category text not null default 'Platform'
);

create table public.role_permissions (
  role_id       uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

-- ── People ──────────────────────────────────────────────────────────────────
create table public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  email              text not null,
  full_name          text default '',
  phone              text default '',
  avatar_url         text,
  role               text not null default 'customer'
                     check (role in ('customer', 'admin', 'super_admin')),
  role_id            uuid references public.roles(id) on delete set null,
  status             text not null default 'active'
                     check (status in ('active', 'banned')),
  member_no          smallint,
  notification_prefs jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.addresses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  label       text default 'Home',
  full_name   text not null,
  phone       text not null,
  line1       text not null,
  line2       text default '',
  city        text not null,
  state       text default '',
  postal_code text not null,
  country     text default 'United States',
  is_default  boolean not null default false,
  created_at  timestamptz not null default now()
);

-- ── Catalog ─────────────────────────────────────────────────────────────────
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  description text default '',
  image_url   text,
  parent_id   uuid references public.categories(id) on delete set null,
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create table public.products (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  slug                text not null unique,
  description         text default '',
  category_id         uuid references public.categories(id) on delete set null,
  price               numeric(12,2) not null check (price >= 0),
  compare_price       numeric(12,2),
  stock               integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 10,
  sku                 text default '',
  product_code        text,
  images              jsonb not null default '[]'::jsonb,
  status              text not null default 'active'
                      check (status in ('active', 'draft', 'archived')),
  featured            boolean not null default false,
  rating              numeric(3,2) not null default 0,
  review_count        integer not null default 0,
  sold_count          integer not null default 0,
  -- Per-product delivery settings (see product_delivery_settings.sql)
  delivery_fee_mode   text not null default 'default'
                      check (delivery_fee_mode in ('default', 'custom', 'free', 'hidden')),
  delivery_fee        numeric(12,2) check (delivery_fee is null or delivery_fee >= 0),
  delivery_days_min   integer check (delivery_days_min is null or delivery_days_min >= 0),
  delivery_days_max   integer check (delivery_days_max is null or delivery_days_max >= 0),
  delivery_time_note  text not null default '',
  guarantee_note      text not null default '',
  -- Product video (see product_video_bulk_pricing.sql) — public URL, one per product
  video_url           text,
  -- Multi-buy tiers [{min_qty, discount_type: 'percent'|'amount', discount_value}]
  bulk_pricing        jsonb not null default '[]'::jsonb,
  created_by          uuid references public.profiles(id) on delete set null,
  assigned_admin      uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- ── Featured products (see flash_sales_access_featured_products.sql) ───────
-- Admin-curated "Featured products" strip on the storefront. One row per
-- product with an optional custom picture and manual ordering; the row —
-- not products.featured — is the live source once seeded.
create table public.featured_products (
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

-- ── Shopping ────────────────────────────────────────────────────────────────
-- Optional per-product variants (color / size / material). Orders and cart
-- lines reference a variant id and keep a human-readable label snapshot.
create table public.product_variants (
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

create table public.cart_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  quantity   integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now()
);

-- One cart line per product + variant (empty uuid = no variant selected).
create unique index cart_items_user_product_variant_key
  on public.cart_items (user_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table public.wishlist_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

-- ── Orders + tracking ───────────────────────────────────────────────────────
create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  order_number     text not null unique,
  customer_id      uuid not null references public.profiles(id) on delete cascade,
  status           text not null default 'pending'
                   check (status in ('pending','confirmed','processing','shipped','delivered','cancelled')),
  payment_status   text not null default 'pending'
                   check (payment_status in ('pending','paid','failed','refunded')),
  payment_method   text not null default 'cash_on_delivery'
                   check (payment_method in ('cash_on_delivery','bank_transfer','card')),
  shipping_address jsonb not null default '{}'::jsonb,
  subtotal         numeric(12,2) not null default 0,
  shipping_fee     numeric(12,2) not null default 0,
  tax              numeric(12,2) not null default 0,
  discount         numeric(12,2) not null default 0,
  -- How much the customer saved through the products' multi-buy tiers
  bulk_discount    numeric(12,2) not null default 0,
  total            numeric(12,2) not null default 0,
  promo_code       text,
  notes            text,
  tracking_number  text,
  carrier          text,
  delivered_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders(id) on delete cascade,
  product_id    uuid references public.products(id) on delete set null,
  variant_id    uuid references public.product_variants(id) on delete set null,
  variant_label text not null default '',
  product_name  text not null,
  product_sku   text default '',
  unit_price    numeric(12,2) not null,
  quantity      integer not null check (quantity > 0),
  subtotal      numeric(12,2) not null
);

create table public.order_status_history (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders(id) on delete cascade,
  status     text not null,
  note       text default '',
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.payments (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders(id) on delete cascade,
  amount          numeric(12,2) not null default 0,
  method          text not null default 'cash_on_delivery',
  status          text not null default 'pending'
                  check (status in ('pending','paid','failed','refunded')),
  transaction_ref text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (order_id)                     -- one payment row per order (1:1 embed)
);

create table public.return_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  order_id      uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid references public.order_items(id) on delete set null,
  reason        text not null,
  description   text default '',
  refund_amount numeric(12,2) not null default 0,
  admin_note    text,
  handled_by    uuid references public.profiles(id) on delete set null,
  status        text not null default 'pending'
                check (status in ('pending','approved','rejected','completed')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.refunds (
  id                uuid primary key default gen_random_uuid(),
  return_request_id uuid references public.return_requests(id) on delete set null,
  order_id          uuid references public.orders(id) on delete cascade,
  amount            numeric(12,2) not null default 0,
  status            text not null default 'pending'
                    check (status in ('pending','completed','rejected')),
  processed_by      uuid references public.profiles(id) on delete set null,
  processed_at      timestamptz,
  created_at        timestamptz not null default now()
);

-- ── Reviews ─────────────────────────────────────────────────────────────────
create table public.reviews (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  rating     integer not null check (rating between 1 and 5),
  title      text default '',
  comment    text default '',
  status     text not null default 'pending'
             check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, user_id)
);

-- ── Communication (support chat) ────────────────────────────────────────────
create table public.support_tickets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  subject     text not null,
  category    text default 'Other',
  message     text default '',
  priority    text not null default 'normal'
              check (priority in ('low','normal','high','urgent')),
  status      text not null default 'open'
              check (status in ('open','in_progress','resolved','closed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  order_id    uuid references public.orders(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.support_messages (
  id             uuid primary key default gen_random_uuid(),
  ticket_id      uuid not null references public.support_tickets(id) on delete cascade,
  sender_id      uuid not null references public.profiles(id) on delete cascade,
  message        text not null,
  attachment_url text,
  is_staff       boolean not null default false,
  created_at     timestamptz not null default now()
);

-- Single-use goodwill coupons issued by the support team from a ticket.
create table public.support_coupons (
  id             uuid primary key default gen_random_uuid(),
  code           text unique not null,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  order_id       uuid references public.orders(id) on delete set null,
  ticket_id      uuid references public.support_tickets(id) on delete set null,
  discount_type  text not null default 'fixed'
                 check (discount_type in ('fixed', 'percentage')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  min_subtotal   numeric(12,2) not null default 0 check (min_subtotal >= 0),
  expires_at     timestamptz not null default now() + interval '14 days',
  used_at        timestamptz,
  used_order_id  uuid references public.orders(id) on delete set null,
  note           text default '',
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now()
);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  -- nullable: guest orders have no profile, system events for them must not crash
  user_id    uuid references public.profiles(id) on delete cascade,
  title      text not null,
  message    text default '',
  type       text not null default 'system',
  link       text,
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);

-- ── Marketing ───────────────────────────────────────────────────────────────
create table public.banners (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  subtitle   text default '',
  image_url  text,
  link_url   text,
  position   text not null default 'hero' check (position in ('hero','strip','promo')),
  is_active  boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.promotions (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  code           text unique,
  description    text default '',
  discount_type  text not null default 'percentage'
                 check (discount_type in ('percentage','fixed')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  min_order      numeric(12,2) not null default 0,
  starts_at      timestamptz not null default now(),
  ends_at        timestamptz,
  usage_limit    integer,
  used_count     integer not null default 0,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);

-- ── Platform ────────────────────────────────────────────────────────────────
create table public.platform_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- Per-admin dashboard page grants (edited from the Super Admin console).
create table public.admin_permissions (
  id         uuid primary key default gen_random_uuid(),
  admin_id   uuid not null references public.profiles(id) on delete cascade,
  permission text not null,
  created_at timestamptz not null default now(),
  unique (admin_id, permission)
);

create table public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid references public.profiles(id) on delete set null,
  actor_email text,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  details     jsonb,
  created_at  timestamptz not null default now()
);

create table public.subscribers (
  id         uuid primary key default gen_random_uuid(),
  email      text not null unique,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 02 · INDEXES
-- ============================================================================

create index product_variants_product_idx on public.product_variants(product_id);
create index order_items_variant_idx      on public.order_items(variant_id);
create index products_status_idx         on public.products(status);
create index products_category_idx       on public.products(category_id);
create index products_created_by_idx     on public.products(created_by);
create index products_assigned_idx       on public.products(assigned_admin);
create index orders_customer_idx         on public.orders(customer_id);
create index orders_status_idx           on public.orders(status);
create index orders_created_idx          on public.orders(created_at desc);
create index order_items_order_idx       on public.order_items(order_id);
create index order_items_product_idx     on public.order_items(product_id);
create index order_history_order_idx     on public.order_status_history(order_id);
create index payments_order_idx          on public.payments(order_id);
create index refunds_order_idx           on public.refunds(order_id);
create index returns_user_idx            on public.return_requests(user_id);
create index returns_order_idx           on public.return_requests(order_id);
create index reviews_product_idx         on public.reviews(product_id);
create index reviews_user_idx            on public.reviews(user_id);
create index tickets_user_idx            on public.support_tickets(user_id);
create index support_tickets_order_idx    on public.support_tickets(order_id);
create index support_coupons_user_idx     on public.support_coupons(user_id);
create index support_coupons_order_idx    on public.support_coupons(order_id);
create index support_coupons_ticket_idx   on public.support_coupons(ticket_id);
create index ticket_messages_idx         on public.support_messages(ticket_id);
create index notifications_user_idx      on public.notifications(user_id);
create index wishlist_user_idx           on public.wishlist_items(user_id);
create index cart_user_idx               on public.cart_items(user_id);
create index addresses_user_idx          on public.addresses(user_id);
create index audit_entity_idx            on public.audit_logs(entity_type);
create index audit_actor_idx             on public.audit_logs(actor_id);
create index admin_permissions_idx       on public.admin_permissions(admin_id);

-- ============================================================================
-- 03 · HELPER FUNCTIONS (created AFTER tables so SQL bodies validate)
-- ============================================================================

create or replace function public.is_super_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'super_admin' and status = 'active'
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'super_admin') and status = 'active'
  );
$$;

-- Single-use goodwill coupon redemption — atomic, secure, single use.
-- Returns the discount amount in PKR.
create or replace function public.redeem_support_coupon(
  p_code     text,
  p_user_id  uuid,
  p_subtotal numeric
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon   public.support_coupons%rowtype;
  v_discount numeric;
begin
  select *
    into v_coupon
    from public.support_coupons
   where code = upper(btrim(coalesce(p_code, '')))
     and user_id = p_user_id
   limit 1
   for update;

  if not found then
    raise exception 'This coupon code is not valid for your account.';
  end if;

  if v_coupon.used_at is not null then
    raise exception 'This coupon has already been used.';
  end if;

  if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
    raise exception 'This coupon has expired.';
  end if;

  if coalesce(p_subtotal, 0) < v_coupon.min_subtotal then
    raise exception 'This coupon requires a minimum subtotal of Rs %.', v_coupon.min_subtotal;
  end if;

  v_discount :=
    case
      when v_coupon.discount_type = 'percentage'
        then least(round(coalesce(p_subtotal, 0) * v_coupon.discount_value / 100.0, 2), coalesce(p_subtotal, 0))
      else least(v_coupon.discount_value, coalesce(p_subtotal, 0))
    end;

  v_discount := greatest(v_discount, 0);

  update public.support_coupons
     set used_at      = now(),
         used_order_id = null
   where id = v_coupon.id;

  return v_discount;
end;
$$;

grant execute on function public.redeem_support_coupon(text, uuid, numeric) to authenticated;

-- Record which order consumed the coupon (best effort from the app).
create or replace function public.mark_support_coupon_used(p_code text, p_order_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.support_coupons
     set used_order_id = p_order_id
   where code = upper(btrim(p_code))
     and used_at is not null
     and used_order_id is null;
$$;

grant execute on function public.mark_support_coupon_used(text, uuid) to authenticated;

-- Seed an email identity row for a user created directly in SQL.
-- Supabase changed the auth.identities layout over time:
--   current projects:  (user_id, provider_id, identity_data, generated email)
--   older projects:    (provider_name column, uuid id)
-- Inserting a hardcoded column list caused
--   ERROR 42703: column "provider_name" of relation "identities" does not exist
-- so this helper introspects the catalog at runtime and writes only the
-- columns that actually exist in THIS project. Works on both layouts.
create or replace function public.mta_seed_email_identity(p_user_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_col       record;
  v_cols      text;
  v_vals      text;
  v_id_expr   text := null;
  v_has_pname boolean := false;
  v_has_email boolean := false;
begin
  if p_user_id is null then
    return;  -- user could not be created earlier; skip quietly
  end if;

  -- nothing to do if the identity row is already there
  if exists (
    select 1 from auth.identities
    where provider_id = 'email'
      and identity_data ->> 'sub' = p_user_id::text
  ) then
    return;
  end if;

  for v_col in
    select column_name, data_type, column_default, is_generated
    from information_schema.columns
    where table_schema = 'auth'
      and table_name   = 'identities'
  loop
    continue when v_col.is_generated <> 'NEVER';  -- never write generated cols

    if v_col.column_name = 'provider_name' then
      v_has_pname := true;
    elsif v_col.column_name = 'email' then
      v_has_email := true;  -- plain (non-generated) email column
    elsif v_col.column_name = 'id' and v_col.column_default is null then
      v_id_expr := case
        when v_col.data_type = 'uuid' then 'gen_random_uuid()'
        else format('md5(%L)', 'email:' || p_user_id::text)
      end;
    end if;
  end loop;

  v_cols := 'user_id, provider_id, identity_data, last_sign_in_at, created_at, updated_at';
  v_vals := format(
    '%L, ''email'', %L::jsonb, now(), now(), now()',
    p_user_id,
    jsonb_build_object(
      'sub',  p_user_id::text,
      'email', p_email,
      'email_verified', true
    )::text
  );

  if v_id_expr is not null then
    v_cols := 'id, ' || v_cols;
    v_vals := v_id_expr || ', ' || v_vals;
  end if;
  if v_has_pname then
    v_cols := v_cols || ', provider_name';
    v_vals := v_vals || ', ''email''';
  end if;
  if v_has_email then
    v_cols := v_cols || ', email';
    v_vals := v_vals || ', ' || quote_literal(p_email);
  end if;

  execute format('insert into auth.identities (%s) values (%s)', v_cols, v_vals);
end;
$$;

-- ============================================================================
-- 04 · TRIGGERS & AUTOMATIONS
-- ============================================================================

-- a) Auto-create a profile whenever a user signs up — with a unique 4-digit
--    member number (cycles 1 → 9999, skips numbers already taken).
create sequence if not exists public.member_no_seq
  as smallint minvalue 1 maxvalue 9999 cycle;

create sequence if not exists public.order_serial_seq
  as integer minvalue 1001 maxvalue 9999 cycle;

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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- b) SUPER-ADMIN ROLE PROTECTION ────────────────────────────────────────────
-- Nobody can change a profile's role or ban status except:
--   • a signed-in Super Admin (the console's protected buttons), or
--   • the backend (SQL Editor / migrations run as postgres|supabase_admin).
-- Everyone else gets a hard database error — even with direct table access.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if session_user in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;
  if (new.role <> old.role or new.status <> old.status or new.role_id <> old.role_id) then
    if not exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'super_admin' and p.status = 'active'
    ) then
      raise exception 'MT-AURA PROTECTED: only a Super Admin can change user roles or account status (this action is locked for every other account).';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_columns on public.profiles;
create trigger profiles_protect_columns
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- Also protect the role catalogue itself: only Super Admins (or the backend)
-- can create / edit / delete roles, permissions, role-permission mappings and
-- per-admin page grants (admin_permissions).
-- TABLE-AWARE: this trigger is attached to four tables, and ONLY `roles` has
-- an `is_system` column — referencing it on the other tables crashed every
-- DELETE/UPDATE with `record "old" has no field "is_system"`.
create or replace function public.protect_role_catalogue()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- System roles can never be deleted, renamed or un-protected (roles only).
  if tg_table_name = 'roles' then
    if tg_op = 'DELETE' and old.is_system then
      raise exception 'MT-AURA PROTECTED: system roles cannot be deleted.';
    end if;
    if tg_op = 'UPDATE' and old.is_system
       and (new.name is distinct from old.name or new.is_system is distinct from old.is_system) then
      raise exception 'MT-AURA PROTECTED: system roles cannot be renamed or un-protected.';
    end if;
  end if;

  -- The backend (SQL Editor / migrations run as postgres|supabase_admin|service_role) always passes.
  if session_user in ('postgres', 'supabase_admin', 'service_role') then
    return coalesce(new, old);
  end if;

  -- Everyone else must be an active Super Admin.
  if not public.is_super_admin() then
    raise exception 'MT-AURA PROTECTED: roles, permissions and page access are managed by the Super Admin only.';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists roles_protect on public.roles;
create trigger roles_protect
  before insert or update or delete on public.roles
  for each row execute function public.protect_role_catalogue();

drop trigger if exists permissions_protect on public.permissions;
create trigger permissions_protect
  before insert or update or delete on public.permissions
  for each row execute function public.protect_role_catalogue();

drop trigger if exists role_permissions_protect on public.role_permissions;
create trigger role_permissions_protect
  before insert or update or delete on public.role_permissions
  for each row execute function public.protect_role_catalogue();

-- Per-admin page grants are Super-Admin-managed too.
drop trigger if exists admin_permissions_protect on public.admin_permissions;
create trigger admin_permissions_protect
  before insert or update or delete on public.admin_permissions
  for each row execute function public.protect_role_catalogue();

-- c) Keep updated_at fresh.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

-- c2) Public order number — PO-MT-####-###-#### — assigned on every new order
--     (4-digit serial · 3 random digits · last 4 of the buyer's member number,
--     or the guest's phone digits for guest checkouts). Legacy 'MTA-' numbers
--     passed by older clients are replaced automatically.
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
  if new.order_number is not null and new.order_number not like 'MTA-%' then
    return new;
  end if;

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

-- c3) Item code — 9-character letters+numbers, auto-generated when a product
--     is created without one; only a Super Admin can change it afterwards.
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

drop trigger if exists reviews_touch on public.reviews;
create trigger reviews_touch before update on public.reviews
  for each row execute function public.touch_updated_at();

drop trigger if exists returns_touch on public.return_requests;
create trigger returns_touch before update on public.return_requests
  for each row execute function public.touch_updated_at();

drop trigger if exists tickets_touch on public.support_tickets;
create trigger tickets_touch before update on public.support_tickets
  for each row execute function public.touch_updated_at();

drop trigger if exists payments_touch on public.payments;
create trigger payments_touch before update on public.payments
  for each row execute function public.touch_updated_at();

-- d) ORDER PLACEMENT + TRACKING GUARD ───────────────────────────────────────
-- Customers may only: cancel their own early-stage order, or mark their own
-- order's payment as paid (mock checkout). Staff can change anything;
-- the SQL backend (postgres) is unrestricted.
create or replace function public.guard_order_updates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if session_user in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;
  if public.is_staff() then
    return new;
  end if;
  -- cancel own pending/confirmed order (nothing else may change)
  if auth.uid() = old.customer_id
     and old.status in ('pending', 'confirmed')
     and new.status = 'cancelled'
     and new.payment_status = old.payment_status
     and new.payment_method = old.payment_method
     and new.shipping_address = old.shipping_address
     and new.subtotal = old.subtotal
     and new.shipping_fee = old.shipping_fee
     and new.tax = old.tax
     and new.discount = old.discount
     and new.total = old.total
     and coalesce(new.promo_code, '') = coalesce(old.promo_code, '')
     and coalesce(new.notes, '') = coalesce(old.notes, '')
     and coalesce(new.tracking_number, '') = coalesce(old.tracking_number, '')
     and coalesce(new.carrier, '') = coalesce(old.carrier, '')
     and new.created_at = old.created_at then
    return new;
  end if;
  -- mock checkout: customer marks own unpaid order as paid
  if auth.uid() = old.customer_id
     and new.status = old.status
     and old.payment_status = 'pending'
     and new.payment_status = 'paid'
     and new.subtotal = old.subtotal
     and new.total = old.total
     and new.shipping_address = old.shipping_address then
    return new;
  end if;
  raise exception 'MT-AURA PROTECTED: you do not have permission to modify this order.';
end;
$$;

drop trigger if exists orders_guard_updates on public.orders;
create trigger orders_guard_updates
  before update on public.orders
  for each row execute function public.guard_order_updates();

-- e) AUTOMATIC TRACKING TIMELINE ────────────────────────────────────────────
-- Order placed → first history row ("Order placed").
create or replace function public.seed_order_status_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.order_status_history (order_id, status, note, changed_by)
  values (new.id, 'pending', 'Order placed — waiting for confirmation.', new.customer_id);
  return new;
end;
$$;

drop trigger if exists orders_history_seed on public.orders;
create trigger orders_history_seed
  after insert on public.orders
  for each row execute function public.seed_order_status_history();

-- Status changed → history row + customer notification.
create or replace function public.log_order_status_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status then
    insert into public.order_status_history (order_id, status, note, changed_by)
    values (
      new.id,
      new.status,
      case new.status
        when 'confirmed'  then 'Order confirmed by the MT Aura team.'
        when 'processing' then 'Your items are being packed.'
        when 'shipped'    then 'Package handed to the carrier — on its way.'
        when 'delivered'  then 'Delivered. Enjoy your order!'
        when 'cancelled'  then 'Order cancelled.'
        else 'Status updated to ' || new.status || '.'
      end,
      auth.uid()
    );

    -- Guest orders have customer_id = NULL (no account) — there is nobody to
    -- notify in-app. Only member orders get a notification; the guest follows
    -- the order on the /track page instead.
    if new.customer_id is not null then
      insert into public.notifications (user_id, title, message, type, link)
      values (
        new.customer_id,
        'Order ' || new.order_number || ' update',
        'Your order ' || new.order_number || ' is now ' || replace(new.status, '_', ' ') || '.',
        'order',
        '/account/orders'
      );
    end if;
  end if;

  if new.status = 'delivered' and new.delivered_at is null then
    new.delivered_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists orders_history_log on public.orders;
create trigger orders_history_log
  after update on public.orders
  for each row execute function public.log_order_status_history();

-- f) Decrement stock + increment sold count when items are ordered.
create or replace function public.handle_order_item_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.product_id is not null then
    update public.products
    set stock = greatest(0, stock - new.quantity),
        sold_count = sold_count + new.quantity
    where id = new.product_id;
  end if;
  return new;
end;
$$;

drop trigger if exists order_items_stock on public.order_items;
create trigger order_items_stock
  after insert on public.order_items
  for each row execute function public.handle_order_item_stock();

-- g) Recompute product rating aggregates when reviews change.
create or replace function public.refresh_product_rating()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid := coalesce(new.product_id, old.product_id);
begin
  update public.products p set
    rating = coalesce((select round(avg(r.rating)::numeric, 2)
                       from public.reviews r
                       where r.product_id = target and r.status = 'approved'), 0),
    review_count = (select count(*) from public.reviews r
                    where r.product_id = target and r.status = 'approved')
  where p.id = target;
  return coalesce(new, old);
end;
$$;

drop trigger if exists reviews_rating on public.reviews;
create trigger reviews_rating
  after insert or update or delete on public.reviews
  for each row execute function public.refresh_product_rating();

-- ============================================================================
-- 05 · SUPER-ADMIN-ONLY RPCs (used by the Users console — all protected)
-- ============================================================================

-- Lock helper shared by the admin_* RPCs below.
create or replace function public.assert_super_admin()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if session_user in ('postgres', 'supabase_admin', 'service_role') then
    return;
  end if;
  if not public.is_super_admin() then
    raise exception 'MT-AURA PROTECTED: this action is restricted to the Super Admin.';
  end if;
end;
$$;

create or replace function public.admin_create_user(
  p_email text, p_password text, p_full_name text, p_phone text default '', p_role text default 'customer'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.assert_super_admin();
  if p_role not in ('customer', 'admin', 'super_admin') then
    raise exception 'Invalid role.';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated',
    'authenticated', lower(trim(p_email)), crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', p_full_name, 'phone', p_phone, 'target_role', p_role),
    now(), now(), '', '', '', ''
  ) returning id into v_id;

  perform public.mta_seed_email_identity(v_id, lower(trim(p_email)));

  -- the signup trigger created the profile row; link its role_id now
  update public.profiles
    set role = p_role,
        role_id = (select id from public.roles where name = p_role)
    where id = v_id;

  return v_id;
end;
$$;

create or replace function public.admin_update_user_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old_role text;
  v_role_id  uuid;
begin
  perform public.assert_super_admin();
  if p_role not in ('customer', 'admin', 'super_admin') then
    raise exception 'Invalid role.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot change your own role.';
  end if;

  select role into v_old_role from public.profiles where id = p_user_id;
  if v_old_role is null then
    raise exception 'User not found.';
  end if;
  if v_old_role = 'super_admin' and p_role <> 'super_admin' then
    if (select count(*) from public.profiles where role = 'super_admin' and status = 'active') <= 1 then
      raise exception 'MT-AURA PROTECTED: you cannot demote the last Super Admin.';
    end if;
  end if;

  select id into v_role_id from public.roles where name = p_role;
  update public.profiles
    set role = p_role, role_id = v_role_id, status = 'active'
    where id = p_user_id;

  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    (select email from public.profiles where id = auth.uid()),
    'role_changed',
    'profiles',
    p_user_id::text,
    jsonb_build_object('from', v_old_role, 'to', p_role)
  );
end;
$$;

create or replace function public.admin_set_user_status(p_user_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  perform public.assert_super_admin();
  if p_status not in ('active', 'banned') then
    raise exception 'Invalid status.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot change the status of your own account.';
  end if;
  select role into v_role from public.profiles where id = p_user_id;
  if v_role = 'super_admin' and p_status = 'banned' then
    if (select count(*) from public.profiles where role = 'super_admin' and status = 'active') <= 1 then
      raise exception 'MT-AURA PROTECTED: you cannot ban the last Super Admin.';
    end if;
  end if;

  update public.profiles set status = p_status where id = p_user_id;

  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    (select email from public.profiles where id = auth.uid()),
    'status_changed',
    'profiles',
    p_user_id::text,
    jsonb_build_object('status', p_status)
  );
end;
$$;

create or replace function public.admin_delete_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  perform public.assert_super_admin();
  if p_user_id = auth.uid() then
    raise exception 'You cannot delete your own account.';
  end if;
  select role into v_role from public.profiles where id = p_user_id;
  if v_role = 'super_admin' and
     (select count(*) from public.profiles where role = 'super_admin') <= 1 then
    raise exception 'MT-AURA PROTECTED: you cannot delete the last Super Admin.';
  end if;

  delete from auth.users where id = p_user_id;  -- cascades to profiles + data
end;
$$;

create or replace function public.apply_promotion(p_code text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
begin
  update public.promotions
    set used_count = used_count + 1
    where code = upper(trim(p_code)) and is_active
    returning used_count into v_used;
  return coalesce(v_used, 0);
end;
$$;

grant execute on function public.admin_create_user(text, text, text, text, text) to authenticated;
grant execute on function public.admin_update_user_role(uuid, text) to authenticated;
grant execute on function public.admin_set_user_status(uuid, text) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
grant execute on function public.apply_promotion(text) to authenticated;

-- ============================================================================
-- 06 · ROW LEVEL SECURITY — enable + policies on every table
-- ============================================================================

alter table public.roles               enable row level security;
alter table public.permissions         enable row level security;
alter table public.role_permissions    enable row level security;
alter table public.profiles            enable row level security;
alter table public.addresses           enable row level security;
alter table public.categories          enable row level security;
alter table public.products            enable row level security;
alter table public.cart_items          enable row level security;
alter table public.wishlist_items      enable row level security;
alter table public.orders              enable row level security;
alter table public.order_items         enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments            enable row level security;
alter table public.return_requests     enable row level security;
alter table public.refunds             enable row level security;
alter table public.reviews             enable row level security;
alter table public.support_tickets     enable row level security;
alter table public.support_messages    enable row level security;
alter table public.support_coupons     enable row level security;
alter table public.product_variants    enable row level security;
alter table public.notifications       enable row level security;
alter table public.banners             enable row level security;
alter table public.promotions          enable row level security;
alter table public.platform_settings   enable row level security;
alter table public.admin_permissions   enable row level security;
alter table public.audit_logs          enable row level security;
alter table public.subscribers         enable row level security;

-- ── roles / permissions / role_permissions (read for staff; write super) ────
create policy roles_select on public.roles
  for select using (public.is_staff() or true);
create policy roles_write_super on public.roles
  for all using (public.is_super_admin()) with check (public.is_super_admin());

create policy permissions_select on public.permissions
  for select using (true);
create policy permissions_write_super on public.permissions
  for all using (public.is_super_admin()) with check (public.is_super_admin());

create policy role_permissions_select on public.role_permissions
  for select using (true);
create policy role_permissions_write_super on public.role_permissions
  for all using (public.is_super_admin()) with check (public.is_super_admin());

-- ── profiles ────────────────────────────────────────────────────────────────
create policy profiles_select on public.profiles
  for select using (auth.uid() = id or public.is_staff());
create policy profiles_insert_self on public.profiles
  for insert with check (auth.uid() = id);
create policy profiles_update_self_or_staff on public.profiles
  for update using (auth.uid() = id or public.is_staff())
  with check (auth.uid() = id or public.is_staff());
create policy profiles_delete_super on public.profiles
  for delete using (public.is_super_admin());

-- ── addresses ───────────────────────────────────────────────────────────────
create policy addresses_all_self on public.addresses
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── categories ──────────────────────────────────────────────────────────────
create policy categories_select on public.categories
  for select using (is_active or public.is_staff());
create policy categories_write_super on public.categories
  for all using (public.is_super_admin()) with check (public.is_super_admin());

-- ── products ────────────────────────────────────────────────────────────────
create policy products_select on public.products
  for select using (
    status = 'active'
    or public.is_staff()
    or auth.uid() = created_by
    or auth.uid() = assigned_admin
  );
create policy products_insert_staff on public.products
  for insert with check (public.is_staff());
create policy products_update_staff on public.products
  for update using (public.is_staff() or auth.uid() = created_by or auth.uid() = assigned_admin)
  with check (public.is_staff() or auth.uid() = created_by or auth.uid() = assigned_admin);
create policy products_delete_staff on public.products
  for delete using (public.is_staff() or auth.uid() = created_by or auth.uid() = assigned_admin);

-- ── cart & wishlist ─────────────────────────────────────────────────────────
create policy cart_all_self on public.cart_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy wishlist_all_self on public.wishlist_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── orders (ORDER PLACEMENT + TRACKING) ─────────────────────────────────────
create policy orders_select on public.orders
  for select using (customer_id = auth.uid() or public.is_staff());
create policy orders_insert_self on public.orders
  for insert with check (customer_id = auth.uid());
create policy orders_update on public.orders
  for update using (customer_id = auth.uid() or public.is_staff())
  with check (customer_id = auth.uid() or public.is_staff());
create policy orders_delete_super on public.orders
  for delete using (public.is_super_admin());

-- ── order_items ─────────────────────────────────────────────────────────────
create policy order_items_select on public.order_items
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.customer_id = auth.uid() or public.is_staff())
    )
  );
create policy order_items_insert_own_order on public.order_items
  for insert with check (
    exists (
      select 1 from public.orders o
      where o.id = order_id and o.customer_id = auth.uid()
    )
    or public.is_staff()
  );
create policy order_items_update_staff on public.order_items
  for update using (public.is_staff());
create policy order_items_delete_staff on public.order_items
  for delete using (public.is_staff());

-- ── order_status_history (tracking timeline) ────────────────────────────────
create policy order_history_select on public.order_status_history
  for select using (
    public.is_staff()
    or exists (
      select 1 from public.orders o
      where o.id = order_id and o.customer_id = auth.uid()
    )
  );
create policy order_history_insert_staff on public.order_status_history
  for insert with check (public.is_staff());

-- ── payments ────────────────────────────────────────────────────────────────
create policy payments_select on public.payments
  for select using (
    public.is_staff()
    or exists (
      select 1 from public.orders o
      where o.id = order_id and o.customer_id = auth.uid()
    )
  );
create policy payments_insert_self on public.payments
  for insert with check (
    exists (
      select 1 from public.orders o
      where o.id = order_id and o.customer_id = auth.uid()
    )
    or public.is_staff()
  );
create policy payments_update_staff on public.payments
  for update using (public.is_staff() or auth.uid() in (
    select o.customer_id from public.orders o where o.id = order_id
  ))
  with check (public.is_staff() or auth.uid() in (
    select o.customer_id from public.orders o where o.id = order_id
  ));

-- ── return_requests ─────────────────────────────────────────────────────────
create policy returns_select on public.return_requests
  for select using (auth.uid() = user_id or public.is_staff());
create policy returns_insert_self on public.return_requests
  for insert with check (auth.uid() = user_id);
create policy returns_update_staff on public.return_requests
  for update using (public.is_staff() or auth.uid() = user_id)
  with check (public.is_staff() or auth.uid() = user_id);
create policy returns_delete_super on public.return_requests
  for delete using (public.is_super_admin());

-- ── refunds ─────────────────────────────────────────────────────────────────
create policy refunds_select on public.refunds
  for select using (
    public.is_staff()
    or exists (
      select 1 from public.orders o
      where o.id = order_id and o.customer_id = auth.uid()
    )
  );
create policy refunds_insert_staff on public.refunds
  for insert with check (public.is_staff());
create policy refunds_update_staff on public.refunds
  for update using (public.is_staff()) with check (public.is_staff());
create policy refunds_delete_super on public.refunds
  for delete using (public.is_super_admin());

-- ── reviews ─────────────────────────────────────────────────────────────────
create policy reviews_select on public.reviews
  for select using (status = 'approved' or auth.uid() = user_id or public.is_staff());
create policy reviews_insert_self on public.reviews
  for insert with check (auth.uid() = user_id);
create policy reviews_update_own_or_staff on public.reviews
  for update using (auth.uid() = user_id or public.is_staff());
create policy reviews_delete_own_or_staff on public.reviews
  for delete using (auth.uid() = user_id or public.is_staff());

-- ── support chat ────────────────────────────────────────────────────────────
create policy tickets_select on public.support_tickets
  for select using (auth.uid() = user_id or public.is_staff());
create policy tickets_insert_self on public.support_tickets
  for insert with check (auth.uid() = user_id);
create policy tickets_update on public.support_tickets
  for update using (auth.uid() = user_id or public.is_staff())
  with check (auth.uid() = user_id or public.is_staff());
create policy tickets_delete_super on public.support_tickets
  for delete using (public.is_super_admin());

create policy ticket_messages_select on public.support_messages
  for select using (
    public.is_staff()
    or exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and t.user_id = auth.uid()
    )
  );
create policy ticket_messages_insert on public.support_messages
  for insert with check (
    auth.uid() = sender_id
    and (
      public.is_staff()
      or exists (
        select 1 from public.support_tickets t
        where t.id = ticket_id and t.user_id = auth.uid()
      )
    )
  );
create policy ticket_messages_update_staff on public.support_messages
  for update using (public.is_staff() or auth.uid() = sender_id);
create policy ticket_messages_delete_staff on public.support_messages
  for delete using (public.is_staff() or auth.uid() = sender_id);

-- ── notifications ───────────────────────────────────────────────────────────
create policy notifications_select on public.notifications
  for select using (auth.uid() = user_id or public.is_staff());
create policy notifications_insert on public.notifications
  for insert with check (auth.uid() = user_id or public.is_staff());
create policy notifications_update_self on public.notifications
  for update using (auth.uid() = user_id or public.is_staff());
create policy notifications_delete_self on public.notifications
  for delete using (auth.uid() = user_id or public.is_staff());

-- ── marketing ───────────────────────────────────────────────────────────────
create policy banners_select on public.banners
  for select using (is_active or public.is_staff());
create policy banners_write_super on public.banners
  for all using (public.is_super_admin()) with check (public.is_super_admin());

create policy promotions_select on public.promotions
  for select using (is_active or public.is_staff());
create policy promotions_write_super on public.promotions
  for all using (public.is_super_admin()) with check (public.is_super_admin());

-- ── platform settings (public read — checkout needs shipping/tax) ───────────
create policy settings_select_public on public.platform_settings
  for select using (true);
create policy settings_write_super on public.platform_settings
  for all using (public.is_super_admin()) with check (public.is_super_admin());

-- ── admin_permissions (per-admin page access) ───────────────────────────────
create policy admin_permissions_select on public.admin_permissions
  for select using (admin_id = auth.uid() or public.is_super_admin());
create policy admin_permissions_write_super on public.admin_permissions
  for all using (public.is_super_admin()) with check (public.is_super_admin());

-- ── product_variants (variants of published products are public) ────────────
create policy product_variants_select on public.product_variants
  for select using (
    public.is_staff()
    or exists (
      select 1 from public.products p
       where p.id = product_id and p.status = 'active'
    )
  );
create policy product_variants_write_staff on public.product_variants
  for all using (public.is_staff()) with check (public.is_staff());

-- ── support_coupons (customer sees own; staff see all; staff issue) ─────────
create policy support_coupons_select on public.support_coupons
  for select using (
    auth.uid() = user_id
    or public.is_staff()
  );
create policy support_coupons_insert_staff on public.support_coupons
  for insert with check (public.is_staff());
create policy support_coupons_update_staff on public.support_coupons
  for update using (public.is_staff()) with check (public.is_staff());

-- ── audit_logs (staff write; super admin reads) ─────────────────────────────
create policy audit_insert_staff on public.audit_logs
  for insert with check (public.is_staff() or auth.uid() is null);
create policy audit_select_super on public.audit_logs
  for select using (public.is_super_admin());

-- ── subscribers (public newsletter signup; super admin reads) ───────────────
create policy subscribers_insert_public on public.subscribers
  for insert with check (true);
create policy subscribers_select_super on public.subscribers
  for select using (public.is_super_admin());

-- ============================================================================
-- 07 · SEED — roles, permissions, demo accounts  (password: MTAura@123)
-- ============================================================================

insert into public.roles (name, label, description, is_system) values
  ('customer',    'Customer',      'Shops the marketplace, tracks orders and opens support tickets.', true),
  ('admin',       'Administrator', 'Manages assigned products, orders, returns and support chats.', true),
  ('super_admin', 'Super Admin',   'Full platform control. Roles and permissions are locked to this role.', true)
on conflict (name) do nothing;

insert into public.permissions (key, label, category) values
  ('products.view',      'View products',              'Catalog'),
  ('products.create',    'Create products',            'Catalog'),
  ('products.edit',      'Edit products',              'Catalog'),
  ('products.delete',    'Delete products',            'Catalog'),
  ('inventory.manage',   'Manage inventory',           'Catalog'),
  ('categories.manage',  'Manage categories',          'Catalog'),
  ('orders.view',        'View orders',                'Sales'),
  ('orders.update',      'Update orders',              'Sales'),
  ('payments.manage',    'Manage payments',            'Sales'),
  ('refunds.manage',     'Manage refunds',             'Sales'),
  ('returns.handle',     'Handle return requests',     'Sales'),
  ('customers.view',     'View customers',             'People'),
  ('users.manage',       'Manage users & admins',      'People'),
  ('roles.manage',       'Manage roles & permissions', 'People'),
  ('support.handle',     'Handle support tickets',     'Operations'),
  ('promotions.manage',  'Manage promotions',          'Marketing'),
  ('flash_sales.manage', 'Manage Flash Sale page',     'Marketing'),
  ('banners.manage',     'Manage banners',             'Marketing'),
  ('reviews.moderate',   'Moderate reviews',           'Marketing'),
  ('reports.view',       'View reports',               'Insights'),
  ('analytics.view',     'View platform analytics',    'Insights'),
  ('audit.view',         'View audit logs',            'Insights'),
  ('platform.settings',  'Manage platform settings',   'Platform')
on conflict (key) do nothing;

-- The Administrator role gets MT Aura's default admin permission set.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.key in (
  'products.view','products.create','products.edit','products.delete',
  'inventory.manage','orders.view','orders.update','returns.handle',
  'customers.view','support.handle','reports.view','reviews.moderate'
)
where r.name = 'admin'
on conflict (role_id, permission_id) do nothing;

-- Super Admin holds every permission key.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.name = 'super_admin'
on conflict (role_id, permission_id) do nothing;

-- ── Demo accounts ───────────────────────────────────────────────────────────
do $$
declare
  su_id uuid;
  ad_id uuid;
  cu_id uuid;
begin
  select id into su_id from auth.users where email = 'superadmin@mtaura.com';
  if su_id is null then
    begin
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      ) values (
        '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated',
        'authenticated', 'superadmin@mtaura.com',
        crypt('MTAura@123', gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{"full_name":"Aura Super Admin","phone":"+1 800 555 0100","target_role":"super_admin"}'::jsonb,
        now(), now(), '', '', '', ''
      ) returning id into su_id;
    exception when others then
      raise notice 'MT Aura seed: auth user superadmin@mtaura.com was not created (%)', sqlerrm;
      raise notice '  fix: Dashboard → Authentication → Users → Add user, then re-run this file';
    end;
  end if;

  begin
    perform public.mta_seed_email_identity(su_id, 'superadmin@mtaura.com');
  exception when others then
    raise notice 'MT Aura seed: email identity for superadmin@mtaura.com skipped (%)', sqlerrm;
  end;

  select id into ad_id from auth.users where email = 'admin@mtaura.com';
  if ad_id is null then
    begin
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      ) values (
        '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated',
        'authenticated', 'admin@mtaura.com',
        crypt('MTAura@123', gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{"full_name":"Maya Turner","phone":"+1 800 555 0101","target_role":"admin"}'::jsonb,
        now(), now(), '', '', '', ''
      ) returning id into ad_id;
    exception when others then
      raise notice 'MT Aura seed: auth user admin@mtaura.com was not created (%)', sqlerrm;
      raise notice '  fix: Dashboard → Authentication → Users → Add user, then re-run this file';
    end;
  end if;

  begin
    perform public.mta_seed_email_identity(ad_id, 'admin@mtaura.com');
  exception when others then
    raise notice 'MT Aura seed: email identity for admin@mtaura.com skipped (%)', sqlerrm;
  end;

  select id into cu_id from auth.users where email = 'customer@mtaura.com';
  if cu_id is null then
    begin
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      ) values (
        '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated',
        'authenticated', 'customer@mtaura.com',
        crypt('MTAura@123', gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{"full_name":"Chris Morgan","phone":"+1 800 555 0102"}'::jsonb,
        now(), now(), '', '', '', ''
      ) returning id into cu_id;
    exception when others then
      raise notice 'MT Aura seed: auth user customer@mtaura.com was not created (%)', sqlerrm;
      raise notice '  fix: Dashboard → Authentication → Users → Add user, then re-run this file';
    end;
  end if;

  begin
    perform public.mta_seed_email_identity(cu_id, 'customer@mtaura.com');
  exception when others then
    raise notice 'MT Aura seed: email identity for customer@mtaura.com skipped (%)', sqlerrm;
  end;

  -- Backfill: create profile rows for any user that signed up earlier.
  -- MUST run BEFORE the role alignment below: this file drops + recreates all
  -- tables on every run, so `profiles` is EMPTY at this point on a fresh
  -- install and a role UPDATE placed earlier would match 0 rows — the cause
  -- of the "everyone is a customer" bug.
  insert into public.profiles (id, email, full_name, phone, role, status)
  select u.id, coalesce(u.email, ''),
         coalesce(u.raw_user_meta_data->>'full_name', split_part(coalesce(u.email, 'x@y.z'), '@', 1)),
         coalesce(u.raw_user_meta_data->>'phone', ''), 'customer', 'active'
  from auth.users u
  on conflict (id) do nothing;

  -- Align roles + role_id (runs as postgres → the protection trigger allows it)
  update public.profiles p
    set role = case when p.email = 'superadmin@mtaura.com' then 'super_admin'
                    when p.email = 'admin@mtaura.com'      then 'admin'
                    else 'customer' end,
        role_id = (select r.id from public.roles r
                   where r.name = case when p.email = 'superadmin@mtaura.com' then 'super_admin'
                                       when p.email = 'admin@mtaura.com'      then 'admin'
                                       else 'customer' end),
        status = 'active'
    where p.email in ('superadmin@mtaura.com', 'admin@mtaura.com', 'customer@mtaura.com');
end;
$$;

-- ── VERIFICATION: demo roles must be correct or the whole script fails ──────
--    Prevents the silent "everyone is a customer" state where role alignment
--    didn't take effect (e.g. partial or aborted run).
do $verify_demo_roles$
declare
  v_bad int;
begin
  select count(*) into v_bad
  from public.profiles
  where (email = 'superadmin@mtaura.com' and (role is distinct from 'super_admin' or status is distinct from 'active'))
     or (email = 'admin@mtaura.com'      and (role is distinct from 'admin'      or status is distinct from 'active'))
     or (email = 'customer@mtaura.com'   and (role is distinct from 'customer'   or status is distinct from 'active'));
  if v_bad > 0 then
    raise exception 'MT Aura seed verification FAILED: % demo profile(s) have the wrong role. Run database/fix-roles.sql in the SQL Editor, then re-run this file if needed.', v_bad;
  end if;
  raise notice 'MT Aura seed: demo roles verified (superadmin -> super_admin, admin -> admin, customer -> customer).';
end
$verify_demo_roles$;

-- Default page grants for the demo administrator (Super Admin can change
-- these per admin from the console → Page Access).
insert into public.admin_permissions (admin_id, permission)
select p.id, k.permission
from public.profiles p,
     (values
       ('products.view'), ('products.create'), ('products.edit'), ('products.delete'),
       ('inventory.manage'), ('orders.view'), ('orders.update'),
       ('returns.handle'), ('customers.view'), ('support.handle'),
       ('reports.view'), ('reviews.moderate')
     ) as k(permission)
where p.email = 'admin@mtaura.com'
on conflict (admin_id, permission) do nothing;

-- ============================================================================
-- 08 · SEED — catalog, banners, promotions, platform settings
-- ============================================================================

insert into public.categories (name, slug, description, image_url, is_active, sort_order) values
  ('Electronics',            'electronics',            'Audio, cameras, wearables and smart gadgets from trusted brands.', 'https://images.unsplash.com/photo-1498049794561-7780e7231661?w=800&q=80', true, 1),
  ('Mobile & Tablets',       'mobile-tablets',         'Smartphones, laptops, tablets and the accessories that power them.', 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800&q=80', true, 2),
  ('Fashion & Apparel',      'fashion-apparel',        'Everyday essentials and statement pieces for every wardrobe.', 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?w=800&q=80', true, 3),
  ('Watches & Accessories',  'watches-accessories',    'Timepieces, eyewear, bags and finishing touches.', 'https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=800&q=80', true, 4),
  ('Home & Living',          'home-living',            'Cozy, functional and beautiful things for every room.', 'https://images.unsplash.com/photo-1484154218962-a197022b5858?w=800&q=80', true, 5),
  ('Beauty & Personal Care', 'beauty-personal-care',   'Skincare, fragrance and self-care rituals.', 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=800&q=80', true, 6),
  ('Sports & Outdoor',       'sports-outdoor',         'Gear up for training, adventure and everything between.', 'https://images.unsplash.com/photo-1517649763962-0c623066013b?w=800&q=80', true, 7),
  ('Kitchen & Appliances',   'kitchen-appliances',     'Small appliances and cookware that make cooking a joy.', 'https://images.unsplash.com/photo-1556911220-bff31c812dba?w=800&q=80', true, 8)
on conflict (slug) do nothing;

-- 24 demo products (owned by the super admin; 6 reassigned to the demo admin
-- further below so the Admin console shows a real scoped catalog).
do $$
declare
  c_elec  uuid; c_mob uuid; c_fash uuid; c_wat uuid;
  c_home  uuid; c_beau uuid; c_sport uuid; c_kit uuid;
  su_id   uuid;
begin
  select id into c_elec from public.categories where slug = 'electronics';
  select id into c_mob  from public.categories where slug = 'mobile-tablets';
  select id into c_fash from public.categories where slug = 'fashion-apparel';
  select id into c_wat  from public.categories where slug = 'watches-accessories';
  select id into c_home from public.categories where slug = 'home-living';
  select id into c_beau from public.categories where slug = 'beauty-personal-care';
  select id into c_sport from public.categories where slug = 'sports-outdoor';
  select id into c_kit  from public.categories where slug = 'kitchen-appliances';
  select id into su_id from public.profiles where role = 'super_admin' limit 1;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Wireless Noise-Canceling Headphones', 'wireless-noise-canceling-headphones',
    'Immersive over-ear headphones with hybrid active noise cancellation, 40-hour battery life and plush memory-foam earcups. Bluetooth 5.3 multipoint keeps you connected to two devices at once, and the foldable design travels well.',
    89.99, 129.99, 'ELC-HP001', 45, 'active', true, 4.8, 214, 1342,
    '["https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&q=80","https://images.unsplash.com/photo-1583394838336-acd977736f90?w=800&q=80"]'::jsonb,
    c_elec, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Smart Watch Pro Series 5', 'smart-watch-pro-series-5',
    'A 1.9-inch AMOLED smartwatch with GPS, heart-rate and SpO2 tracking, 100+ sport modes and 7-day battery. Water resistant to 5 ATM with interchangeable straps included in the box.',
    129.99, 199.99, 'ELC-SW002', 32, 'active', true, 4.6, 178, 986,
    '["https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=800&q=80"]'::jsonb,
    c_elec, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('4K Ultra HD Action Camera', '4k-ultra-hd-action-camera',
    'Capture every adventure in crisp 4K60 with electronic stabilization, a 170° wide lens and waterproof housing rated to 40m. Includes two batteries, mounting kit and dual charger.',
    79.99, 119.99, 'ELC-AC003', 28, 'active', false, 4.7, 132, 654,
    '["https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=800&q=80"]'::jsonb,
    c_elec, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Portable Bluetooth Speaker', 'portable-bluetooth-speaker',
    'Room-filling 360° sound in a palm-sized, IPX7 waterproof speaker. 20 hours of playtime, USB-C fast charge and stereo pairing support for twice the fun.',
    45.99, 59.99, 'ELC-SP004', 64, 'active', false, 4.5, 96, 2103,
    '["https://images.unsplash.com/photo-1589003077984-894e133dabab?w=800&q=80"]'::jsonb,
    c_elec, su_id)
  on conflict (slug) do nothing;

  -- ── Mobile & Tablets ─────────────────────────────────────────────────────
  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Smartphone X Pro 256GB', 'smartphone-x-pro-256gb',
    'A 6.7-inch 120Hz AMOLED flagship with a triple 108MP camera system, 5000mAh battery and 65W fast charging. Unlocked for all major carriers, with dual SIM support.',
    699.00, 799.00, 'MOB-PH005', 15, 'active', true, 4.9, 342, 512,
    '["https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800&q=80"]'::jsonb,
    c_mob, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Ultra-Thin Laptop 14-inch', 'ultra-thin-laptop-14-inch',
    'Just 1.19kg thin with a 14-inch 2.8K OLED display, 12-core processor, 16GB RAM and a 1TB SSD. All-day 18-hour battery in an all-aluminum body.',
    999.00, 1199.00, 'MOB-LP006', 12, 'active', true, 4.8, 154, 268,
    '["https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&q=80"]'::jsonb,
    c_mob, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('RGB Mechanical Keyboard', 'rgb-mechanical-keyboard',
    'Hot-swappable mechanical keyboard with gasket mount, tactile brown switches and per-key RGB. USB-C, Bluetooth and 2.4GHz tri-mode connectivity.',
    89.99, 109.99, 'MOB-KB007', 40, 'active', false, 4.6, 88, 445,
    '["https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=800&q=80"]'::jsonb,
    c_mob, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Tablet 10-inch 128GB', 'tablet-10-inch-128gb',
    'A 10.4-inch 2K tablet with quad speakers, stylus support and 128GB storage. Perfect for streaming, note-taking and light creative work.',
    329.00, 399.00, 'MOB-TB008', 22, 'active', false, 4.5, 74, 301,
    '["https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=800&q=80"]'::jsonb,
    c_mob, su_id)
  on conflict (slug) do nothing;

  -- ── Fashion & Apparel ────────────────────────────────────────────────────
  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Classic Denim Jacket', 'classic-denim-jacket',
    'A timeless mid-wash denim jacket in heavyweight 12oz cotton. Button-front closure, dual chest pockets and a cut that layers perfectly over hoodies.',
    59.99, 89.99, 'FAS-DJ009', 35, 'active', false, 4.4, 61, 389,
    '["https://images.unsplash.com/photo-1551537482-f2075a1d41f2?w=800&q=80"]'::jsonb,
    c_fash, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Everyday Cotton Crew Tee', 'everyday-cotton-crew-tee',
    'Soft 220gsm combed cotton tee with a relaxed fit and reinforced collar. Pre-shrunk and available in core colors — the one you will reach for every week.',
    19.99, 29.99, 'FAS-TE010', 120, 'active', false, 4.3, 205, 3120,
    '["https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=800&q=80"]'::jsonb,
    c_fash, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Running Sneakers Air Flex', 'running-sneakers-air-flex',
    'Lightweight knitted runners with responsive air-cushion soles and breathable mesh. Grippy rubber outsole rated for 800km of road running.',
    74.99, 99.99, 'FAS-SN011', 50, 'active', true, 4.7, 263, 1876,
    '["https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800&q=80"]'::jsonb,
    c_fash, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Leather Crossbody Bag', 'leather-crossbody-bag',
    'Full-grain leather crossbody with cotton lining, secure zip pockets and an adjustable strap. Ages beautifully — the more you carry it, the better it looks.',
    99.99, 139.99, 'FAS-BG012', 26, 'active', false, 4.6, 47, 233,
    '["https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=800&q=80"]'::jsonb,
    c_fash, su_id)
  on conflict (slug) do nothing;

  -- ── Watches & Accessories ────────────────────────────────────────────────
  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Minimalist Chronograph Watch', 'minimalist-chronograph-watch',
    'A 40mm chronograph with sapphire-coated glass, Japanese quartz movement and genuine leather strap. 5ATM water resistance and a slim 9mm case that slides under any cuff.',
    159.00, 219.00, 'WAT-WT013', 18, 'active', true, 4.8, 189, 720,
    '["https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=800&q=80"]'::jsonb,
    c_wat, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Aviator Polarized Sunglasses', 'aviator-polarized-sunglasses',
    'Classic aviator silhouette with polarized UV400 lenses and a lightweight metal frame. Includes a hard case, pouch and cleaning cloth.',
    49.99, 69.99, 'WAT-SG014', 44, 'active', false, 4.5, 112, 1567,
    '["https://images.unsplash.com/photo-1572635196237-14b3f281503f?w=800&q=80"]'::jsonb,
    c_wat, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Travel Backpack 30L', 'travel-backpack-30l',
    'Carry-on friendly 30L backpack with padded 16-inch laptop sleeve, water-repellent shell, luggage pass-through and 14 smart pockets.',
    64.99, 89.99, 'WAT-BP015', 38, 'active', false, 4.7, 156, 934,
    '["https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=800&q=80"]'::jsonb,
    c_wat, su_id)
  on conflict (slug) do nothing;

  -- ── Home & Living ────────────────────────────────────────────────────────
  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Scented Soy Candle Trio', 'scented-soy-candle-trio',
    'Three hand-poured soy candles — Amber Vanilla, Fresh Linen and Cedar Smoke — in reusable glass jars. Clean 45-hour burn each, cotton wicks, zero soot.',
    29.99, 39.99, 'HOM-CD016', 58, 'active', false, 4.6, 84, 640,
    '["https://images.unsplash.com/photo-1602874801007-bd458bb1b8b6?w=800&q=80"]'::jsonb,
    c_home, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Weighted Blanket 15lb', 'weighted-blanket-15lb',
    'A 15lb cooling-weighted blanket with glass microbeads and a removable machine-washable bamboo cover. Evenly distributed pressure for deeper sleep.',
    59.99, 79.99, 'HOM-WB017', 30, 'active', false, 4.7, 96, 415,
    '["https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?w=800&q=80"]'::jsonb,
    c_home, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Modern Ceramic Vase Set', 'modern-ceramic-vase-set',
    'Sculptural stoneware vases in matte white and warm sand tones. Three complementary shapes that style beautifully together or apart.',
    34.99, 44.99, 'HOM-VS018', 42, 'active', false, 4.4, 52, 288,
    '["https://images.unsplash.com/photo-1578500494198-246f612d3b3d?w=800&q=80"]'::jsonb,
    c_home, su_id)
  on conflict (slug) do nothing;

  -- ── Beauty & Personal Care ───────────────────────────────────────────────
  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Hydrating Vitamin C Face Serum', 'hydrating-vitamin-c-face-serum',
    'A 15% Vitamin C + hyaluronic acid serum that brightens, evens tone and plumps fine lines. Fragrance-free, dermatologist tested and cruelty-free.',
    34.99, 49.99, 'BEA-SR019', 55, 'active', true, 4.6, 231, 2450,
    '["https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=800&q=80"]'::jsonb,
    c_beau, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Eau de Parfum Midnight 50ml', 'eau-de-parfum-midnight-50ml',
    'A magnetic evening scent — black plum, smoked cedar and warm amber in a long-lasting 18% concentration. 50ml in a heavyweight glass flacon.',
    79.99, 99.99, 'BEA-PF020', 30, 'active', false, 4.7, 118, 760,
    '["https://images.unsplash.com/photo-1541643600914-78b084683601?w=800&q=80"]'::jsonb,
    c_beau, su_id)
  on conflict (slug) do nothing;

  -- ── Sports & Outdoor ─────────────────────────────────────────────────────
  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Eco-Friendly Yoga Mat', 'eco-friendly-yoga-mat',
    '6mm natural rubber yoga mat with alignment lines and a non-slip textured top. Free of PVC and toxic plasticizers, with a carry strap included.',
    39.99, 54.99, 'SPO-YM021', 48, 'active', false, 4.5, 89, 530,
    '["https://images.unsplash.com/photo-1592432678016-e910b452f9a2?w=800&q=80"]'::jsonb,
    c_sport, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Insulated Steel Water Bottle 1L', 'insulated-steel-water-bottle-1l',
    'Double-wall vacuum insulated 18/8 steel bottle keeps drinks cold 24h or hot 12h. Leakproof sport cap, powder-coated grip and a lifetime warranty.',
    24.99, 34.99, 'SPO-WB022', 90, 'active', false, 4.8, 264, 4310,
    '["https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=800&q=80"]'::jsonb,
    c_sport, su_id)
  on conflict (slug) do nothing;

  -- ── Kitchen & Appliances ─────────────────────────────────────────────────
  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Compact Espresso Machine', 'compact-espresso-machine',
    'A 20-bar pump espresso machine with milk steam wand, 1.5L water tank and a footprint that fits any counter. Pull café-quality shots from whole beans or ESE pods.',
    249.00, 329.00, 'KIT-EM023', 10, 'active', true, 4.9, 176, 388,
    '["https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?w=800&q=80"]'::jsonb,
    c_kit, su_id)
  on conflict (slug) do nothing;

  insert into public.products (name, slug, description, price, compare_price, sku, stock, status, featured, rating, review_count, sold_count, images, category_id, created_by)
  values ('Nonstick Cookware Set 10-Piece', 'nonstick-cookware-set-10-piece',
    'Granite-coated aluminum pots and pans — 10 pieces including lids — that cook evenly and release effortlessly. Induction ready, oven safe to 260°C, PFOA free.',
    89.99, 129.99, 'KIT-CW024', 34, 'active', false, 4.6, 143, 812,
    '["https://images.unsplash.com/photo-1585515320310-259814833e62?w=800&q=80"]'::jsonb,
    c_kit, su_id)
  on conflict (slug) do nothing;

end;
$$;

-- Give the demo administrator a scoped catalog (Admin console demo data).
update public.products
  set created_by = (select id from public.profiles where email = 'admin@mtaura.com'),
      assigned_admin = (select id from public.profiles where email = 'admin@mtaura.com')
  where slug in (
    'wireless-noise-canceling-headphones', 'smart-watch-pro-series-5',
    '4k-ultra-hd-action-camera', 'portable-bluetooth-speaker',
    'compact-espresso-machine', 'nonstick-cookware-set-10-piece'
  );

-- Demo reviews so product pages show real ratings (trigger recomputes
-- products.rating / review_count automatically).
insert into public.reviews (product_id, user_id, rating, title, comment, status)
select p.id, u.id, v.rating, v.title, v.comment, 'approved'
from (values
  ('wireless-noise-canceling-headphones', 'admin@mtaura.com', 5, 'Outstanding sound', 'The ANC is genuinely effective — it removed the entire plane hum on my last flight. Battery easily lasts the whole week of commutes.'),
  ('wireless-noise-canceling-headphones', 'superadmin@mtaura.com', 5, 'Best in class', 'Multipoint pairing works flawlessly with my laptop and phone. The earcups stay comfortable for hours.'),
  ('smart-watch-pro-series-5', 'admin@mtaura.com', 4, 'Great tracker', 'GPS locks fast and the sleep tracking is detailed. Wish the strap options were wider.'),
  ('smart-watch-pro-series-5', 'superadmin@mtaura.com', 5, 'Impressive battery', 'Seven real days per charge with always-on display. The AMOLED panel is gorgeous outdoors.'),
  ('4k-ultra-hd-action-camera', 'admin@mtaura.com', 5, 'Razor sharp footage', 'The stabilization is gimbal-like. Took it diving to 30m with zero issues.'),
  ('smartphone-x-pro-256gb', 'admin@mtaura.com', 5, 'Flagship done right', 'The 108MP shots are incredibly detailed and 65W charging is a game changer — 15 minutes to 80%.'),
  ('smartphone-x-pro-256gb', 'superadmin@mtaura.com', 5, 'Worth every dollar', 'The 120Hz AMOLED is buttery smooth and the battery comfortably lasts a full day of heavy use.'),
  ('ultra-thin-laptop-14-inch', 'admin@mtaura.com', 5, 'Featherweight champion', 'The OLED panel is stunning and it runs cool and silent under normal load. Build quality rivals the big brands.'),
  ('rgb-mechanical-keyboard', 'admin@mtaura.com', 5, 'Thocky perfection', 'Gasket mount makes every keystroke satisfying. Hot-swap means I can change switches anytime.'),
  ('rgb-mechanical-keyboard', 'superadmin@mtaura.com', 4, 'Solid board', 'Tri-mode connectivity is convenient. Software could be more polished, but the hardware is excellent.'),
  ('classic-denim-jacket', 'admin@mtaura.com', 4, 'Sturdy and stylish', 'Heavyweight denim that actually feels premium. Sizing runs slightly large, which I like for layering.'),
  ('everyday-cotton-crew-tee', 'admin@mtaura.com', 4, 'My new default tee', 'Thick cotton that keeps its shape after a dozen washes. Bought three more.'),
  ('everyday-cotton-crew-tee', 'superadmin@mtaura.com', 5, 'Great value', 'At this price the quality is unbeatable. The collar does not sag like cheaper tees.'),
  ('running-sneakers-air-flex', 'admin@mtaura.com', 5, 'Cloud-like runs', 'The air cushion really absorbs impact on long road runs. Breathable even in summer.'),
  ('leather-crossbody-bag', 'superadmin@mtaura.com', 5, 'Ages beautifully', 'The leather softened within weeks and now molds perfectly. Zip pockets keep everything secure.'),
  ('minimalist-chronograph-watch', 'admin@mtaura.com', 5, 'Elegant and exact', 'Keeps perfect time and the brushed finish looks far above its price. The bracelet is easy to resize.'),
  ('aviator-polarized-sunglasses', 'admin@mtaura.com', 4, 'Great lenses', 'Polarization is legit — driving glare basically gone. Case is a nice touch.'),
  ('travel-backpack-30l', 'superadmin@mtaura.com', 5, 'Trip approved', 'Fit a week of clothes plus a laptop. The luggage passthrough saved me at two airports.'),
  ('scented-soy-candle-trio', 'admin@mtaura.com', 4, 'Cozy scents', 'Burn evenly with no soot. Vanilla cedar is my favorite of the three.'),
  ('weighted-blanket-15lb', 'superadmin@mtaura.com', 5, 'Sleep changed', 'Fell asleep faster from night one. The glass beads do not shift around.'),
  ('hydrating-vitamin-c-face-serum', 'admin@mtaura.com', 5, 'Visible glow', 'Two weeks in and dark spots are visibly lighter. No stickiness at all.'),
  ('eco-friendly-yoga-mat', 'admin@mtaura.com', 4, 'Grippy and thick', 'No slipping in downward dog and knees are happy on hardwood. Slight smell aired out in a day.'),
  ('insulated-steel-water-bottle-1l', 'superadmin@mtaura.com', 5, 'Ice all day', 'Filled at 7am, ice still rattling at 9pm. The handle lid is well designed.'),
  ('compact-espresso-machine', 'admin@mtaura.com', 5, 'Café quality at home', 'Real 9-bar pressure — crema on every shot. Compact footprint fits my tiny kitchen.'),
  ('nonstick-cookware-set-10-piece', 'admin@mtaura.com', 5, 'Nothing sticks, truly', 'Eggs slide out with no oil. Induction works perfectly and the pans clean with a wipe.'),
  ('portable-bluetooth-speaker', 'admin@mtaura.com', 4, 'Punchy little speaker', '360° sound fills a whole room and it survived a poolside splash without a hitch.'),
  ('tablet-10-inch-128gb', 'admin@mtaura.com', 5, 'Great media tablet', 'Quad speakers sound surprisingly rich and the stylus is precise for note-taking.')
) as v(slug, email, rating, title, comment)
join public.products p on p.slug = v.slug
join public.profiles u on u.email = v.email
on conflict (product_id, user_id) do nothing;

-- Recompute product rating aggregates from the seeded reviews
update public.products p set
  rating = coalesce((select round(avg(r.rating)::numeric, 2)
                     from public.reviews r
                     where r.product_id = p.id and r.status = 'approved'), 0),
  review_count = (select count(*) from public.reviews r
                  where r.product_id = p.id and r.status = 'approved');

-- Banners (seed only when empty — no unique key to guard re-runs)
do $$
begin
  if not exists (select 1 from public.banners) then
    insert into public.banners (title, subtitle, image_url, link_url, position, is_active, sort_order) values
      ('Summer Tech Fest', 'Up to 40% off headphones, smartwatches and cameras. This week only.', 'https://images.unsplash.com/photo-1498049794561-7780e7231661?w=1200&q=80', '/category/electronics', 'hero', true, 1),
      ('New Season Fashion', 'Fresh fits, honest prices. Jeans, tees and sneakers from $19.99.', 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?w=1200&q=80', '/category/fashion-apparel', 'hero', true, 2),
      ('Home Upgrade Week', 'Cozy finds for every room — candles, blankets and kitchen upgrades.', 'https://images.unsplash.com/photo-1484154218962-a197022b5858?w=1200&q=80', '/category/home-living', 'strip', true, 3),
      ('Beauty Bestsellers', 'The serums and scents everyone is talking about.', 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=1200&q=80', '/category/beauty-personal-care', 'promo', true, 4);
  end if;
end;
$$;

-- Promotions
insert into public.promotions (title, description, code, discount_type, discount_value, min_order, starts_at, ends_at, usage_limit, is_active) values
  ('Welcome Offer', '10% off your first MT Aura order. Applies at checkout.', 'WELCOME10', 'percentage', 10, 0, now(), now() + interval '90 days', 500, true),
  ('Flash Five', 'Flat Rs 500 off orders over Rs 3,000.', 'SAVE5', 'fixed', 500, 3000, now(), now() + interval '60 days', 200, true)
on conflict (code) do nothing;

-- Platform settings (read by checkout: shipping fee, tax, thresholds)
insert into public.platform_settings (key, value) values
  ('site_name',               '"MT Aura"'::jsonb),
  ('tagline',                 '"Shop Smart · Live Better"'::jsonb),
  ('support_email',           '"mtaurastore@gmail.com"'::jsonb),
  ('support_phone',           '"+92 339 8904344"'::jsonb),
  ('store_address',           '"Lahore, Punjab, Pakistan"'::jsonb),
  ('currency',                '"PKR"'::jsonb),
  ('maintenance_mode',        'false'::jsonb),
  ('shipping_fee',            '250'::jsonb),
  ('express_fee',             '600'::jsonb),
  ('free_shipping_threshold', '5000'::jsonb),
  ('tax_rate',                '5'::jsonb),
  ('return_window_days',      '15'::jsonb),
  ('announcement',            '"Free shipping on orders over Rs 5,000 — MT Aura summer event is live!"'::jsonb)
on conflict (key) do nothing;

-- ============================================================================
-- 09 · SEED — DEMO ORDERS, TRACKING TIMELINES, CHAT, RETURNS, NOTIFICATIONS
-- ============================================================================

do $$
declare
  cu_id uuid;
  ad_id uuid;
  v_prod record;
  v_sub numeric; v_ship numeric; v_tax numeric; v_disc numeric; v_total numeric;
  o1 uuid; o2 uuid; o3 uuid; o4 uuid; o5 uuid;
  item1 uuid;
begin
  select id into cu_id from public.profiles where email = 'customer@mtaura.com';
  select id into ad_id  from public.profiles where email = 'admin@mtaura.com';

  if cu_id is null then
    raise notice 'MT Aura seed: demo customer missing — order seed skipped.';
    return;
  end if;

  -- Demo checkout address
  insert into public.addresses (user_id, label, full_name, phone, line1, line2, city, state, postal_code, country, is_default)
  select cu_id, 'Home', 'Chris Morgan', '+1 800 555 0102', '2847 Maple Grove Avenue', 'Apt 5B',
         'Portland', 'OR', '97201', 'United States', true
  where not exists (select 1 from public.addresses where user_id = cu_id);

  -- ── ORDER 1 · MTA-DEMO-1001 · delivered ────────────────────────────────────
  select id, price, name, sku into v_prod from public.products where slug = 'wireless-noise-canceling-headphones';
  v_sub  := v_prod.price * 1;
  select id, price, name, sku into v_prod from public.products where slug = 'portable-bluetooth-speaker';
  v_sub  := v_sub + v_prod.price * 2;
  v_ship := case when v_sub >= 5000 then 0 else 250 end;
  v_tax  := round(v_sub * 0.05, 2);
  v_total := v_sub + v_ship + v_tax;

  insert into public.orders (order_number, customer_id, status, payment_status, payment_method,
    shipping_address, subtotal, shipping_fee, tax, discount, total, created_at, updated_at, delivered_at)
  values ('MTA-DEMO-1001', cu_id, 'delivered', 'paid', 'card',
    '{"full_name":"Chris Morgan","phone":"+1 800 555 0102","line1":"2847 Maple Grove Avenue","line2":"Apt 5B","city":"Portland","state":"OR","postal_code":"97201","country":"United States"}'::jsonb,
    v_sub, v_ship, v_tax, 0, v_total, now() - interval '12 days', now() - interval '3 days', now() - interval '3 days')
  returning id into o1;

  insert into public.order_items (order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal)
  select o1, id, name, sku, price, 1, price from public.products where slug = 'wireless-noise-canceling-headphones';
  insert into public.order_items (order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal)
  select o1, id, name, sku, price, 2, price * 2 from public.products where slug = 'portable-bluetooth-speaker'
  returning id into item1;

  insert into public.payments (order_id, amount, method, status, transaction_ref)
  values (o1, v_total, 'card', 'paid', 'MOCK-MTA-DEMO-1001');

  -- history: pending row already auto-seeded by trigger; add the rest
  insert into public.order_status_history (order_id, status, note, changed_by, created_at) values
    (o1, 'confirmed',  'Order confirmed by the MT Aura team.', ad_id, now() - interval '11 days'),
    (o1, 'processing', 'Your items are being packed.',         ad_id, now() - interval '9 days'),
    (o1, 'shipped',    'Package handed to the carrier — on its way.', ad_id, now() - interval '7 days'),
    (o1, 'delivered',  'Delivered. Enjoy your order!',         ad_id, now() - interval '3 days');

  -- ── ORDER 2 · MTA-DEMO-1002 · shipped (with tracking number) ───────────────
  select id, price, name, sku into v_prod from public.products where slug = 'smart-watch-pro-series-5';
  v_sub  := v_prod.price * 1;
  v_ship := case when v_sub >= 5000 then 0 else 250 end;
  v_tax  := round(v_sub * 0.05, 2);
  v_total := v_sub + v_ship + v_tax;

  insert into public.orders (order_number, customer_id, status, payment_status, payment_method,
    shipping_address, subtotal, shipping_fee, tax, discount, total,
    tracking_number, carrier, created_at, updated_at)
  values ('MTA-DEMO-1002', cu_id, 'shipped', 'paid', 'cash_on_delivery',
    '{"full_name":"Chris Morgan","phone":"+1 800 555 0102","line1":"2847 Maple Grove Avenue","line2":"Apt 5B","city":"Portland","state":"OR","postal_code":"97201","country":"United States"}'::jsonb,
    v_sub, v_ship, v_tax, 0, v_total,
    'MTA9274011535', 'AuraExpress', now() - interval '5 days', now() - interval '1 day')
  returning id into o2;

  insert into public.order_items (order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal)
  select o2, id, name, sku, price, 1, price from public.products where slug = 'smart-watch-pro-series-5';

  insert into public.payments (order_id, amount, method, status)
  values (o2, v_total, 'cash_on_delivery', 'paid');

  insert into public.order_status_history (order_id, status, note, changed_by, created_at) values
    (o2, 'confirmed',  'Order confirmed by the MT Aura team.', ad_id, now() - interval '4 days'),
    (o2, 'processing', 'Your items are being packed.',         ad_id, now() - interval '3 days'),
    (o2, 'shipped',    'Package handed to AuraExpress — tracking MTA9274011535.', ad_id, now() - interval '1 day');

  -- ── ORDER 3 · MTA-DEMO-1003 · processing ───────────────────────────────────
  select id, price, name, sku into v_prod from public.products where slug = 'classic-denim-jacket';
  v_sub  := v_prod.price * 1;
  select id, price, name, sku into v_prod from public.products where slug = 'everyday-cotton-crew-tee';
  v_sub  := v_sub + v_prod.price * 2;
  v_ship := case when v_sub >= 5000 then 0 else 250 end;
  v_tax  := round(v_sub * 0.05, 2);
  v_total := v_sub + v_ship + v_tax;

  insert into public.orders (order_number, customer_id, status, payment_status, payment_method,
    shipping_address, subtotal, shipping_fee, tax, discount, total, created_at, updated_at)
  values ('MTA-DEMO-1003', cu_id, 'processing', 'pending', 'cash_on_delivery',
    '{"full_name":"Chris Morgan","phone":"+1 800 555 0102","line1":"2847 Maple Grove Avenue","line2":"Apt 5B","city":"Portland","state":"OR","postal_code":"97201","country":"United States"}'::jsonb,
    v_sub, v_ship, v_tax, 0, v_total, now() - interval '2 days', now() - interval '1 day')
  returning id into o3;

  insert into public.order_items (order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal)
  select o3, id, name, sku, price, 1, price from public.products where slug = 'classic-denim-jacket';
  insert into public.order_items (order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal)
  select o3, id, name, sku, price, 2, price * 2 from public.products where slug = 'everyday-cotton-crew-tee';

  insert into public.payments (order_id, amount, method, status)
  values (o3, v_total, 'cash_on_delivery', 'pending');

  insert into public.order_status_history (order_id, status, note, changed_by, created_at) values
    (o3, 'confirmed',  'Order confirmed by the MT Aura team.', ad_id, now() - interval '2 days'),
    (o3, 'processing', 'Your items are being packed.',         ad_id, now() - interval '1 day');

  -- ── ORDER 4 · MTA-DEMO-1004 · pending ──────────────────────────────────────
  select id, price, name, sku into v_prod from public.products where slug = '4k-ultra-hd-action-camera';
  v_sub  := v_prod.price * 1;
  v_ship := case when v_sub >= 5000 then 0 else 250 end;
  v_tax  := round(v_sub * 0.05, 2);
  v_disc := round(v_sub * 0.10, 2);   -- WELCOME10 applied
  v_total := v_sub + v_ship + v_tax - v_disc;

  insert into public.orders (order_number, customer_id, status, payment_status, payment_method,
    shipping_address, subtotal, shipping_fee, tax, discount, promo_code, total, created_at, updated_at)
  values ('MTA-DEMO-1004', cu_id, 'pending', 'pending', 'bank_transfer',
    '{"full_name":"Chris Morgan","phone":"+1 800 555 0102","line1":"2847 Maple Grove Avenue","line2":"Apt 5B","city":"Portland","state":"OR","postal_code":"97201","country":"United States"}'::jsonb,
    v_sub, v_ship, v_tax, v_disc, 'WELCOME10', v_total, now() - interval '8 hours', now() - interval '8 hours')
  returning id into o4;

  insert into public.order_items (order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal)
  select o4, id, name, sku, price, 1, price from public.products where slug = '4k-ultra-hd-action-camera';

  insert into public.payments (order_id, amount, method, status)
  values (o4, v_total, 'bank_transfer', 'pending');

  -- ── ORDER 5 · MTA-DEMO-1005 · cancelled ────────────────────────────────────
  select id, price, name, sku into v_prod from public.products where slug = 'rgb-mechanical-keyboard';
  v_sub  := v_prod.price * 1;
  v_ship := case when v_sub >= 5000 then 0 else 250 end;
  v_tax  := round(v_sub * 0.05, 2);
  v_total := v_sub + v_ship + v_tax;

  insert into public.orders (order_number, customer_id, status, payment_status, payment_method,
    shipping_address, subtotal, shipping_fee, tax, discount, total, created_at, updated_at)
  values ('MTA-DEMO-1005', cu_id, 'cancelled', 'pending', 'cash_on_delivery',
    '{"full_name":"Chris Morgan","phone":"+1 800 555 0102","line1":"2847 Maple Grove Avenue","line2":"Apt 5B","city":"Portland","state":"OR","postal_code":"97201","country":"United States"}'::jsonb,
    v_sub, v_ship, v_tax, 0, v_total, now() - interval '9 days', now() - interval '8 days')
  returning id into o5;

  insert into public.order_items (order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal)
  select o5, id, name, sku, price, 1, price from public.products where slug = 'rgb-mechanical-keyboard';

  insert into public.payments (order_id, amount, method, status)
  values (o5, v_total, 'cash_on_delivery', 'pending');

  insert into public.order_status_history (order_id, status, note, changed_by, created_at) values
    (o5, 'cancelled', 'Order cancelled by the customer.', cu_id, now() - interval '8 days');

  -- Spread the demo timelines out so the tracking UI shows a natural rhythm
  update public.order_status_history h
  set created_at = least(now() - interval '1 minute', o.created_at + ((x.rn - 1) * interval '16 hours'))
  from public.orders o,
       (select id, order_id, row_number() over (partition by order_id order by created_at) as rn
        from public.order_status_history) x
  where x.id = h.id and x.order_id = o.id and o.order_number like 'MTA-DEMO-%';

  -- ── Return request (pending) on the delivered order ────────────────────────
  insert into public.return_requests (user_id, order_id, order_item_id, reason, description, refund_amount, status)
  select cu_id, o1, item1, 'Item arrived damaged',
         'The left driver of one speaker rattles at high volume — sounds like a loose part inside.', 45.99, 'pending'
  where item1 is not null
  on conflict do nothing;

  insert into public.refunds (return_request_id, order_id, amount, status)
  select r.id, r.order_id, r.refund_amount, 'pending'
  from public.return_requests r
  where r.order_id = o1 and r.status = 'pending';

  -- ── Support chat ticket (in progress, assigned to the demo admin) ──────────
  insert into public.support_tickets (user_id, subject, category, message, priority, status, assigned_to)
  select cu_id, 'Tracking number for order MTA-DEMO-1002', 'Shipping & delivery',
         'Hi! My order was marked as shipped yesterday but I have not received a tracking number yet. Could you help?', 'normal', 'in_progress', ad_id
  where not exists (select 1 from public.support_tickets where user_id = cu_id);

  -- messages for the ticket (guard: only when the ticket was just inserted)
  insert into public.support_messages (ticket_id, sender_id, message, is_staff)
  select t.id, t.user_id, 'Hi! My order was marked as shipped yesterday but I have not received a tracking number yet. Could you help?', false
  from public.support_tickets t
  where t.user_id = cu_id and not exists (select 1 from public.support_messages m where m.ticket_id = t.id);

  insert into public.support_messages (ticket_id, sender_id, message, is_staff)
  select t.id, ad_id, 'Hi Chris — apologies for the delay! Your tracking number is MTA9274011535 with AuraExpress. It should reach you within 2 business days.', true
  from public.support_tickets t
  where t.user_id = cu_id
    and not exists (
      select 1 from public.support_messages m where m.ticket_id = t.id and m.is_staff
    );

  -- ── A few notifications for the demo customer ──────────────────────────────
  insert into public.notifications (user_id, title, message, type, link, is_read)
  select cu_id, 'Welcome to MT Aura', 'Your account is ready. Enjoy free shipping on orders over $59!', 'system', '/', true
  where not exists (select 1 from public.notifications where user_id = cu_id and title = 'Welcome to MT Aura');

  insert into public.notifications (user_id, title, message, type, link)
  select cu_id, 'Summer Tech Fest is live', 'Up to 40% off headphones, smartwatches and cameras — this week only.', 'promo', '/category/electronics'
  where not exists (select 1 from public.notifications where user_id = cu_id and type = 'promo');

  insert into public.notifications (user_id, title, message, type, link, is_read)
  select cu_id, 'Your refund request was received', 'We are reviewing your return for order MTA-DEMO-1001.', 'return', '/account/returns', false
  where not exists (select 1 from public.notifications where user_id = cu_id and type = 'return');

  raise notice 'MT Aura seed: demo orders, tracking history, chat, returns and notifications created.';
end;
$$;

-- ============================================================================
-- 10 · STORAGE — six public buckets used by the app uploaders
-- ============================================================================
--   product-images / category-images  → admin + super admin (Product form,
--                                        Categories)
--   banners                           → super admin (Banner manager)
--   avatars/<uid>/…                   → each user uploads their own avatar
--   chat-attachments/<uid>/…          → support chat files
--   return-images/<uid>/…             → return request evidence photos
--
-- All buckets are public-read (the storefront renders the URLs); writes are
-- restricted by policy. Bucket creation is guarded — restricted projects get
-- a NOTICE with manual instructions instead of a failed install.

do $$
begin
  insert into storage.buckets (id, name, public) values
    ('product-images',   'product-images',   true),
    ('category-images',  'category-images',  true),
    ('banners',          'banners',          true),
    ('avatars',          'avatars',          true),
    ('chat-attachments', 'chat-attachments', true),
    ('return-images',    'return-images',    true),
    ('product-videos',   'product-videos',   true)
  on conflict (id) do nothing;
exception when others then
  raise notice 'MT Aura seed: storage bucket creation skipped (%)', sqlerrm;
  raise notice '  fix: create the 7 public buckets under Dashboard → Storage';
end;
$$;

-- One guarded block for all object policies
do $$
begin
  -- everyone can read the shop assets
  drop policy if exists "mtaura_storage_select" on storage.objects;
  create policy "mtaura_storage_select" on storage.objects
    for select using (
      bucket_id in ('product-images','category-images','banners','avatars',
                    'chat-attachments','return-images','product-videos')
    );

  -- staff manage catalog + banner assets
  drop policy if exists "mtaura_storage_shop_insert" on storage.objects;
  create policy "mtaura_storage_shop_insert" on storage.objects
    for insert to authenticated with check (
      bucket_id in ('product-images','category-images','banners','product-videos') and public.is_staff()
    );

  drop policy if exists "mtaura_storage_shop_update" on storage.objects;
  create policy "mtaura_storage_shop_update" on storage.objects
    for update to authenticated using (
      bucket_id in ('product-images','category-images','banners','product-videos') and public.is_staff()
    ) with check (
      bucket_id in ('product-images','category-images','banners','product-videos') and public.is_staff()
    );

  drop policy if exists "mtaura_storage_shop_delete" on storage.objects;
  create policy "mtaura_storage_shop_delete" on storage.objects
    for delete to authenticated using (
      bucket_id in ('product-images','category-images','banners','product-videos') and public.is_staff()
    );

  -- users manage their own avatar / chat / return uploads (folder = their uid)
  drop policy if exists "mtaura_storage_own_insert" on storage.objects;
  create policy "mtaura_storage_own_insert" on storage.objects
    for insert to authenticated with check (
      bucket_id in ('avatars','chat-attachments','return-images')
      and (storage.foldername(name))[1] = auth.uid()::text
    );

  drop policy if exists "mtaura_storage_own_update" on storage.objects;
  create policy "mtaura_storage_own_update" on storage.objects
    for update to authenticated using (
      bucket_id in ('avatars','chat-attachments','return-images')
      and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff())
    ) with check (
      bucket_id in ('avatars','chat-attachments','return-images')
      and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff())
    );

  drop policy if exists "mtaura_storage_own_delete" on storage.objects;
  create policy "mtaura_storage_own_delete" on storage.objects
    for delete to authenticated using (
      bucket_id in ('avatars','chat-attachments','return-images')
      and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff())
    );
exception when others then
  raise notice 'MT Aura seed: storage policies skipped (%)', sqlerrm;
  raise notice '  fix: add policies manually or run this file as the service role';
end;
$$;

-- ============================================================================
-- 11 · REALTIME — enable live chat + notifications + order updates
-- ============================================================================

do $$
begin
  alter publication supabase_realtime add table public.support_messages;
exception when duplicate_object then null;
  when undefined_object then raise notice 'supabase_realtime publication missing — enable realtime in Dashboard → Database → Replication';
  when others then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; when others then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null; when others then null;
end;
$$;

-- ============================================================================
-- 12 · POST-INSTALL CHECK
-- ============================================================================
-- Verify after install:
--   select 'tables' as item, count(*) from pg_tables where schemaname='public'
--   union all select 'policies', count(*) from pg_policies where schemaname='public'
--   union all select 'products', count(*) from public.products
--   union all select 'orders',   count(*) from public.orders
--   union all select 'history',  count(*) from public.order_status_history
--   union all select 'chat msgs',count(*) from public.support_messages
--   union all select 'profiles', count(*) from public.profiles
--   union all select 'buckets',  count(*) from storage.buckets
--   union all select 'storage policies', count(*) from pg_policies
--     where schemaname='storage' and tablename='objects';
--
-- Expected: tables 25 · policies ≥ 60 · products 24 · orders 5 · history ≥ 14
--           chat msgs 2 · profiles 3 · buckets 6 · storage policies 7
--
-- DEMO LOGINS (password: MTAura@123):
--   superadmin@mtaura.com  → /super-admin   ·  admin@mtaura.com → /admin
--   customer@mtaura.com    → /account
-- ============================================================================

do $$
declare
  v_tables int; v_policies int; v_products int; v_orders int; v_history int; v_buckets int;
begin
  select count(*) into v_tables   from pg_tables   where schemaname = 'public';
  select count(*) into v_policies from pg_policies where schemaname = 'public';
  select count(*) into v_products from public.products;
  select count(*) into v_orders   from public.orders;
  select count(*) into v_history  from public.order_status_history;
  select count(*) into v_buckets  from storage.buckets
    where id in ('product-images','category-images','banners','avatars','chat-attachments','return-images');

  raise notice '==================================================';
  raise notice ' MT AURA FINAL SCHEMA (v4) INSTALLED';
  raise notice '   tables % | policies % | products % | orders % | tracking rows % | MT buckets %',
    v_tables, v_policies, v_products, v_orders, v_history, v_buckets;
  raise notice '   ROLE PROTECTION: only Super Admin can change roles (trigger + RPCs)';
  raise notice '   DEMO LOGINS (password: MTAura@123):';
  raise notice '     superadmin@mtaura.com -> /super-admin';
  raise notice '     admin@mtaura.com      -> /admin';
  raise notice '     customer@mtaura.com   -> /account';
  raise notice '   Change demo passwords before going live!';
  raise notice '==================================================';
end;
$$;

commit;
