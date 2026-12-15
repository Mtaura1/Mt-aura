-- ============================================================================
-- update_store_contact.sql
-- One-stop store contact info → real MT Aura details:
--   · Support email  → mtaurastore@gmail.com
--   · Store address  → Lahore, Punjab, Pakistan
--   · Support phone  → +92 339 8904344
--   · WhatsApp       → +92 339 8904344
--
-- WHY: platform_settings seeds use ON CONFLICT DO NOTHING, so on an existing
-- database the old placeholder values stay put. This migration overrides them.
-- (Supersedes update_support_phone.sql — if you already ran that one, running
--  this is still safe, it just re-asserts the same phone numbers.)
--
-- Affects (storefront):
--   · Footer contact card (address, phone, email) + topbar email
--   · Contact page (email, phone, head-office card)
--   · WhatsApp bubble + checkout / track-order WhatsApp buttons
--   · Print receipts · Terms & Privacy mail links
--   · Super Admin / Admin → Settings console values
--
-- Run once in Supabase SQL Editor. Safe to re-run (idempotent upsert).
-- ============================================================================

insert into public.platform_settings (key, value) values
  ('support_email',   '"mtaurastore@gmail.com"'::jsonb),
  ('store_address',   '"Lahore, Punjab, Pakistan"'::jsonb),
  ('support_phone',   '"+92 339 8904344"'::jsonb),
  ('whatsapp_number', '"+92 339 8904344"'::jsonb)
on conflict (key) do update
  set value      = excluded.value,
      updated_at = now();

-- Verify (all four rows should show the new values):
-- select key, value from public.platform_settings
--  where key in ('support_email','store_address','support_phone','whatsapp_number');
