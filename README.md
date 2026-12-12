# MT Aura — E-Commerce Marketplace

A complete, production-ready marketplace platform built with **React + Vite + Tailwind CSS + Supabase**, styled after Temu / Alibaba / Daraz. Store name: **MT Aura**.

## Live demo

A fully deployed test build is available — ask your assistant for the current test link.

## What's inside

| Area | Pages |
| --- | --- |
| Public storefront (13) | Home, Products, Product detail, Category, Search, About, Contact, FAQ, Login, Register, Forgot password, Terms, Privacy |
| Customer dashboard (12) | Overview, Profile, Orders, Order detail, Cart/Checkout, Wishlist, Addresses, Reviews, Returns, Notifications, Support, Account settings |
| Admin dashboard (12) | Overview, Products, Product form, Inventory, Orders, Order detail, Customers, Returns, Support, Reports, Profile, Preferences |
| Super Admin console (18) | Overview, Users, Admins, Roles, Permissions, **Page Access**, Products, Categories, Orders, Payments, Refunds, Inventory, Promotions, Banners, Analytics, Reports, Audit logs, Platform settings |

Each role gets its own layout, navigation and visual identity (orange storefront, teal customer, indigo admin, violet super admin).

## Quick start (local)

```bash
npm install
cp .env.example .env      # fill in your Supabase URL + anon key
npm run dev               # http://localhost:3000
```

## Database setup (required)

1. Open your Supabase project → **SQL Editor**
2. Copy the entire contents of [`database/schema.sql`](database/schema.sql) and click **Run**
3. This creates in one pass:
   - 25 tables with full **Row Level Security** (role-based access for customer / admin / super admin)
   - **Orders + tracking**: orders, order_items, order_status_history, payments, refunds — every status change writes a tracking timeline row and notifies the customer automatically
   - **6 storage buckets**: `product-images`, `category-images`, `banners`, `avatars`, `chat-attachments`, `return-images` (product photos, banner images, avatars, chat files and return evidence upload here)
   - **Working support chat**: support_tickets + support_messages with attachments + realtime + 4s polling on both sides
   - **Role protection**: a DB trigger + SECURITY DEFINER RPCs lock role/status changes to Super Admins only (the last Super Admin can never be demoted/deleted); role buttons render as LOCKED in the UI
   - **Per-admin page access**: admin_permissions grants specific dashboard pages to specific admins (edit from Super Admin → Page Access)
   - Secure RPCs used by the Super Admin console (`admin_create_user`, `admin_update_user_role`, `admin_set_user_status`, `admin_delete_user`, `apply_promotion`)
   - Seed data: roles, 22 permissions, 8 categories, 24 products with reviews, banners, 2 promo codes, platform settings, **5 demo orders (pending → delivered) with tracking timelines, a return request and a live support ticket**

### Demo accounts (password: `MTAura@123`)

| Email | Role |
| --- | --- |
| superadmin@mtaura.com | Super Admin — full platform control |
| admin@mtaura.com | Administrator — assigned products & operations |
| customer@mtaura.com | Customer — shopping experience |

> Change these passwords before going live.

> **Roles all showing "customer" / Super Admin dashboard blocked?** The seed's role
> step can be skipped by a partial or aborted script run. Fix it in one step:
> Supabase Dashboard → SQL Editor → paste **`database/fix-roles.sql`** → Run.
> It is idempotent and fails loudly if anything is still wrong. Then log out and
> back in so the app picks up the fresh role.

## Deploy to Vercel

The repo ships with `vercel.json` (Vite framework preset + SPA rewrites).

### Option A — Git import (recommended)

1. Push this project to a GitHub repository (do **not** commit `.env`)
2. On [vercel.com](https://vercel.com) → **Add New… → Project** → import the repo
3. Vercel auto-detects Vite. Add the **Environment Variables** (Production + Preview):

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://vuucftbkkrcufkqhipfs.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | (your anon key) |

4. Click **Deploy** — done in ~2 minutes.

### Option B — Vercel CLI

```bash
npm i -g vercel
vercel login
vercel            # link the project (accept the detected Vite settings)
vercel env add VITE_SUPABASE_URL production
vercel env add VITE_SUPABASE_ANON_KEY production
vercel --prod     # deploy to production
```

After the first deploy, remember to re-run `vercel --prod` (or trigger a redeploy) so the env vars are baked into the build.

## Troubleshooting — "Network error — check your internet connection or Supabase project status"

This message almost always means the two environment variables were **missing or invalid when the app was built** — Vite reads `VITE_*` variables at build time, not runtime. The app now shows a **"Supabase configuration required"** screen naming the exact problem.

Variables to set (Supabase Dashboard → **Settings → API**):

```
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-full-anon-public-key>
```

Checklist:

1. **Vercel:** Settings → Environment Variables → add **both** variables for Production *and* Preview → **Deployments → Redeploy**. Adding variables without redeploying changes nothing.
2. **No quotes, no spaces**: the value must be exactly `https://….supabase.co` — not `"https://…"` or ` https://…`.
3. **Full key**: paste the complete `anon` `public` key (a long JWT starting with `eyJ…`), not the service-role key.
4. **Paused project**: free-tier Supabase projects pause after ~1 week of inactivity — restore it from the Supabase dashboard (the auth health endpoint then returns 200 again).
5. **Database not migrated**: run `database/schema.sql` in the Supabase SQL Editor once.

## Tech stack

React 18 · Vite 5 · Tailwind CSS 3 · Supabase JS v2 (auth, database, RLS) · React Router 6 · Lucide icons · Vercel-ready.

## Security notes

- The anon key is public by design — all data access is enforced by **Row Level Security** in the schema file.
- Role/status changes are blocked by a database trigger unless performed by a Super Admin through secure RPCs.
- Customer order edits are restricted to cancellation of early-stage orders via trigger guards.
- Sensitive actions (product/order/user changes) are captured automatically in `audit_logs`.

## Project structure

```
├── database/schema.sql        # complete Supabase schema (run this first)
├── src/
│   ├── components/ui/         # design system (buttons, tables, modals, badges…)
│   ├── components/market/     # product cards, browsing engine, logo, nav icons
│   ├── context/               # Auth (RBAC), Cart, Wishlist, Toast providers
│   ├── layouts/               # Market / Auth / Customer / Admin / SuperAdmin shells
│   ├── pages/public/          # 13 storefront pages
│   ├── pages/customer/        # 12 customer dashboard pages
│   ├── pages/admin/           # 12 admin dashboard pages
│   ├── pages/superadmin/      # 17 super admin pages
│   ├── routes/                # role + permission protected routes
│   ├── services/              # all Supabase data access (auth, market, shop, admin, platform)
│   └── lib/supabase.js        # Supabase client (reads VITE_ env vars)
├── vercel.json                # Vercel deploy config
└── .env.example               # environment variable template
```
