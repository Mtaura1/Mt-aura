-- ============================================================================
-- update_support_phone.sql
-- Store support / WhatsApp phone → +92 339 8904344
--
-- WHY THIS EXISTS: the seeds in schema.sql and guest_checkout_variant_images.sql
-- use ON CONFLICT DO NOTHING, so on an existing database the old placeholder
-- ("+92 300 1234567") stays in platform_settings. This migration overrides it.
--
-- Affects (storefront):
--   · Floating WhatsApp bubble + footer phone  (MarketLayout)
--   · WhatsApp buttons on Cart checkout & Track-order page
--   · Contact page phone card (tel: link + displayed number)
--   · Super Admin / Admin → Settings (support_phone, whatsapp_number rows)
--
-- Run once in Supabase SQL Editor. Safe to re-run (idempotent upsert).
-- ============================================================================

insert into public.platform_settings (key, value) values
  ('support_phone',   '"+92 339 8904344"'::jsonb),
  ('whatsapp_number', '"+92 339 8904344"'::jsonb)
on conflict (key) do update
  set value      = excluded.value,
      updated_at = now();

-- Verify (both rows should show the new number):
-- select key, value from public.platform_settings
--  where key in ('support_phone', 'whatsapp_number');
