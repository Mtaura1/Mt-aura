-- ============================================================================
-- MT Aura — owner notification email templates
-- ----------------------------------------------------------------------------
-- Makes the two owner-notification emails fully editable from
-- Super Admin → Settings:
--   · owner_order_email_subject / owner_order_email_body
--       sent to the store inbox the moment ANY order is placed
--       (guest or member) with the full customer + order sheet.
--   · owner_proof_email_subject / owner_proof_email_body
--       sent to the store inbox when a customer submits a payment proof.
--
-- Tokens are filled server-side by the send-email edge function:
--   {order_number} {order_date} {order_status} {order_total} {order_items}
--   {order_items_list} {payment_method} {customer_name} {customer_full_name}
--   {customer_email} {customer_phone} {shipping_address} {tracking_number}
--   {proof_amount} {proof_date} {proof_transaction} {proof_notes}
--   {proof_phone} {proof_status} {site_name} {support_email}
--
-- Unknown/empty tokens are left untouched, so an old template never breaks.
-- When a key is missing from this table the function falls back to its
-- built-in default — this migration only seeds the editable starting copy.
--
-- Everything here is idempotent and safe to run more than once:
-- platform_settings.key is the PRIMARY KEY and the seed uses
-- ON CONFLICT (key) DO NOTHING, so existing edits are never overwritten
-- and no duplicate rows can appear.
-- ============================================================================

insert into public.platform_settings (key, value, updated_at) values
  ('owner_order_email_subject',
   to_jsonb('New order {order_number} — {customer_full_name} ({order_total})'::text),
   now()),
  ('owner_order_email_body',
   to_jsonb(
'You have a new order on MT Aura.

Order: {order_number}
Placed: {order_date}
Customer: {customer_full_name}
Phone: {customer_phone}
Email: {customer_email}
Payment method: {payment_method}
Order total: {order_total}
Delivery address: {shipping_address}

The full item list and totals are below. Open Admin → Orders to start processing it.'::text),
   now()),
  ('owner_proof_email_subject',
   to_jsonb('Payment proof submitted for {order_number} ({proof_amount})'::text),
   now()),
  ('owner_proof_email_body',
   to_jsonb(
'{customer_full_name} submitted a payment proof for order {order_number}.

Order: {order_number}
Customer: {customer_full_name}
Phone: {proof_phone}
Email: {customer_email}
Proof amount: {proof_amount}
Paid at: {proof_date}
Transaction ID: {proof_transaction}
Notes: {proof_notes}

Review it in Admin → Orders → order detail → Payment proofs, then verify or reject it.'::text),
   now())
on conflict (key) do nothing;

-- ── Verify ────────────────────────────────────────────────────────────────────
-- Run after the insert: should list the 4 owner_email* keys.
select key, left(value::text, 60) as value_preview, updated_at
  from public.platform_settings
 where key like 'owner_%email_%'
 order by key;

-- Notes (no SQL action needed):
--   · Guest checkout now REQUIRES an email — enforced in the checkout form
--     (Cart.jsx) so every order carries a reachable inbox for receipts and
--     status updates. The place_guest_order RPC already stores p_address->>'email'
--     on the order's shipping address, so nothing changes at the DB level.
--   · Every owner send is recorded in public.email_log with
--     template_key = order_owner_order_placed / order_owner_proof_submitted
--     and sender_email = 'MT Aura — automatic order email'.
-- ============================================================================
