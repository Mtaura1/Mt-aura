-- ============================================================================
-- email_center.sql
-- Resend-powered Email Center for the Admin & Super Admin consoles.
--
--   email_templates : 114 ready-to-send prompt templates across 12 categories.
--                     Bodies use {variable} tokens the dashboard autofills
--                     from live order / customer data (support-chat engine).
--   email_log       : every email sent through the dashboard (recipient,
--                     subject, body, template, status, sender, timestamp).
--
-- Both admins and super admins can browse, edit and send. Deletes are
-- Super-Admin-only. Re-running is safe (templates use ON CONFLICT DO NOTHING
-- so dashboard edits are never overwritten).
--
-- Run once in Supabase SQL Editor.
-- ============================================================================

-- ── Tables ──────────────────────────────────────────────────────────────────
create table if not exists public.email_templates (
  id          uuid primary key default gen_random_uuid(),
  key         text unique not null,
  title       text not null,
  category    text not null default 'General',
  subject     text not null,
  body        text not null,
  variables   text[] not null default '{}',
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.email_log (
  id              uuid primary key default gen_random_uuid(),
  recipient_email text not null,
  recipient_name  text,
  subject         text not null,
  body            text,
  template_key    text,
  template_title  text,
  status          text not null default 'sent',  -- sent | failed
  error           text,
  sent_by         uuid references public.profiles(id) on delete set null,
  sender_email    text,
  created_at      timestamptz not null default now()
);

create index if not exists email_templates_category_idx on public.email_templates (category);
create index if not exists email_templates_active_idx   on public.email_templates (is_active);
create index if not exists email_log_created_idx       on public.email_log (created_at desc);
create index if not exists email_log_recipient_idx     on public.email_log (recipient_email);

-- ── Row Level Security ──────────────────────────────────────────────────────
alter table public.email_templates enable row level security;
alter table public.email_log enable row level security;

-- Templates: admins + super admins can read and manage
drop policy if exists "email_templates_read"    on public.email_templates;
drop policy if exists "email_templates_write"   on public.email_templates;
drop policy if exists "email_templates_delete"  on public.email_templates;
create policy "email_templates_read"  on public.email_templates for select using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin','super_admin'))
);
create policy "email_templates_write" on public.email_templates for insert with check (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin','super_admin'))
);
create policy "email_templates_update" on public.email_templates for update using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin','super_admin'))
);
-- Only super admins delete templates (protect the seeded library)
create policy "email_templates_delete" on public.email_templates for delete using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin')
);

-- Log: admins + super admins can read + insert (the edge function inserts with
-- the service role, which bypasses RLS)
drop policy if exists "email_log_read"  on public.email_log;
drop policy if exists "email_log_write" on public.email_log;
create policy "email_log_read" on public.email_log for select using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin','super_admin'))
);
create policy "email_log_write" on public.email_log for insert with check (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin','super_admin'))
);

-- ── Seed: 114 prompt templates ──────────────────────────────────────────────
-- ON CONFLICT (key) DO NOTHING — edits made in the dashboard are preserved.
insert into public.email_templates (key, title, category, subject, body, variables, sort_order) values
('order_confirmed', 'Order confirmed', 'Order Updates', 'Order {order_number} confirmed — thank you, {customer_name}!', 'Hi {customer_name},

Thank you for shopping with {site_name}! Your order {order_number} has been confirmed and is now being prepared.

Order total: {order_total}
Payment method: {payment_method}
Items: {order_items}

We will email you again as soon as your parcel ships. You can track the order anytime on our Track Order page.

Need help? Reply to this email or write to {support_email}.

Team {site_name}', array['customer_name','order_items','order_number','order_total','payment_method','site_name','support_email']::text[], 1),
('order_processing', 'Order being prepared', 'Order Updates', 'We are preparing your order {order_number}', 'Hi {customer_name},

Good news — your order {order_number} is now being processed by our fulfilment team.

Items: {order_items}
Order total: {order_total}

Once packing is complete we will hand your parcel to the courier and send you the tracking number.

Team {site_name}', array['customer_name','order_items','order_number','order_total','site_name']::text[], 2),
('order_packed', 'Order packed and ready', 'Order Updates', 'Your order {order_number} is packed and ready', 'Hi {customer_name},

Your order {order_number} has been packed and is ready to leave our warehouse.

Items: {order_items}
Order total: {order_total}

The courier pickup is next — your tracking number will follow shortly.

Team {site_name}', array['customer_name','order_items','order_number','order_total','site_name']::text[], 3),
('order_shipped', 'Order shipped', 'Order Updates', 'Your order {order_number} is on its way', 'Hi {customer_name},

Great news — your order {order_number} has shipped!

Tracking number: {tracking_number}
Courier: {tracking_carrier}

You can follow the parcel live from our Track Order page. Delivery is usually within 2-4 working days.

Team {site_name}', array['customer_name','order_number','site_name','tracking_carrier','tracking_number']::text[], 4),
('order_out_for_delivery', 'Out for delivery', 'Order Updates', 'Your order {order_number} is out for delivery', 'Hi {customer_name},

Your order {order_number} is with the courier and out for delivery today.

Tracking number: {tracking_number}
Courier: {tracking_carrier}

Please keep your phone ({customer_phone}) nearby — the rider may call to confirm your location.

Team {site_name}', array['customer_name','customer_phone','order_number','site_name','tracking_carrier','tracking_number']::text[], 5),
('order_delivered', 'Order delivered', 'Order Updates', 'Your order {order_number} has been delivered', 'Hi {customer_name},

Your order {order_number} was delivered today. We hope you love your purchase!

Items: {order_items}
Order total: {order_total}

If anything is missing or damaged, reply to this email within 48 hours and we will sort it out right away. Enjoy!

Team {site_name}', array['customer_name','order_items','order_number','order_total','site_name']::text[], 6),
('order_delayed', 'Order delayed', 'Order Updates', 'A small delay on your order {order_number}', 'Hi {customer_name},

We are sorry — your order {order_number} is taking a little longer than promised. Our team is already on it and the new expected dispatch is within the next 2 working days.

As a thank-you for your patience, here is {coupon_value} off your next order with code {coupon_code} (valid until {coupon_expiry}).

We appreciate your understanding.

Team {site_name}', array['coupon_code','coupon_expiry','coupon_value','customer_name','order_number','site_name']::text[], 7),
('order_partially_shipped', 'Partially shipped', 'Order Updates', 'Part of your order {order_number} has shipped', 'Hi {customer_name},

Part of your order {order_number} has shipped — the remaining items are being packed and will follow in a second parcel.

Shipped now: {order_items}
Tracking number: {tracking_number}
Courier: {tracking_carrier}

You will receive a second tracking email as soon as the rest leaves our warehouse.

Team {site_name}', array['customer_name','order_items','order_number','site_name','tracking_carrier','tracking_number']::text[], 8),
('order_cancelled_customer', 'Cancellation confirmed', 'Order Updates', 'Your order {order_number} has been cancelled', 'Hi {customer_name},

As requested, your order {order_number} has been cancelled.

Order total: {order_total}
Payment method: {payment_method}

If your payment was already made, the refund of {refund_amount} will reach your original payment method within 5-7 working days.

We hope to see you again soon at {site_name}.', array['customer_name','order_number','order_total','payment_method','refund_amount','site_name']::text[], 9),
('order_cancelled_store', 'Cancelled by the store', 'Order Updates', 'Important update about your order {order_number}', 'Hi {customer_name},

We are truly sorry — due to unexpected stock unavailability we are unable to fulfil your order {order_number} and have cancelled it.

A full refund of {refund_amount} has been initiated and will reach you within 5-7 working days.

As an apology, please accept {coupon_value} off your next order with code {coupon_code}.

Team {site_name}', array['coupon_code','coupon_value','customer_name','order_number','refund_amount','site_name']::text[], 10),
('order_on_hold', 'Order on hold', 'Order Updates', 'Action needed: your order {order_number} is on hold', 'Hi {customer_name},

Your order {order_number} is currently on hold because we could not verify the payment for {order_total}.

To release the hold, please complete the payment and send us the transfer screenshot through the payment verification page on the Track Order page.

We will confirm and dispatch as soon as the payment is verified.

Team {site_name}', array['customer_name','order_number','order_total','site_name']::text[], 11),
('order_resumed', 'Hold lifted', 'Order Updates', 'Your order {order_number} is moving again', 'Hi {customer_name},

Good news — the hold on your order {order_number} has been lifted and your parcel is back in processing.

Payment received: {amount} via {payment_method}

Your tracking number will follow once the courier collects the parcel.

Team {site_name}', array['amount','customer_name','order_number','payment_method','site_name']::text[], 12),
('tracking_number_shared', 'Tracking number shared', 'Shipping & Delivery', 'Track your order {order_number}', 'Hi {customer_name},

Here is the tracking number for your order {order_number}:

{tracking_number}
Courier: {tracking_carrier}

Paste it on the courier''s website or use our Track Order page for live updates.

Team {site_name}', array['customer_name','order_number','site_name','tracking_carrier','tracking_number']::text[], 13),
('delivery_attempt_failed', 'Delivery attempt failed', 'Shipping & Delivery', 'We missed you — delivery attempt for order {order_number}', 'Hi {customer_name},

Our rider attempted to deliver your order {order_number} today but could not reach you at the provided address.

Please confirm a good time and an reachable phone number ({customer_phone}) by replying to this email, or pick up your parcel from the nearest {tracking_carrier} hub.

The parcel is held for 3 working days before it returns to us.

Team {site_name}', array['customer_name','customer_phone','order_number','site_name','tracking_carrier']::text[], 14),
('address_confirmation', 'Confirm your address', 'Shipping & Delivery', 'Please confirm the delivery address for order {order_number}', 'Hi {customer_name},

Before we dispatch your order {order_number}, please confirm your delivery address:

{store_address} is our warehouse — please reply with your complete address (house, street, area, city) and phone number.

A quick reply helps us deliver on the first attempt.

Team {site_name}', array['customer_name','order_number','site_name','store_address']::text[], 15),
('courier_changed', 'Courier changed', 'Shipping & Delivery', 'Courier update for order {order_number}', 'Hi {customer_name},

To reach you faster, we have switched the courier for your order {order_number} to {tracking_carrier}.

New tracking number: {tracking_number}

Delivery timelines stay the same. Sorry for any confusion.

Team {site_name}', array['customer_name','order_number','site_name','tracking_carrier','tracking_number']::text[], 16),
('delivery_rescheduled', 'Delivery rescheduled', 'Shipping & Delivery', 'New delivery date for order {order_number}', 'Hi {customer_name},

Your delivery for order {order_number} has been rescheduled at your request.

New date: {today}
Tracking number: {tracking_number}

Our rider will call {customer_phone} before arriving.

Team {site_name}', array['customer_name','customer_phone','order_number','site_name','today','tracking_number']::text[], 17),
('package_held_hub', 'Package held at hub', 'Shipping & Delivery', 'Your parcel is waiting at the {tracking_carrier} hub', 'Hi {customer_name},

Your parcel for order {order_number} is being held at the {tracking_carrier} hub near you.

Please collect it within 3 working days, bringing your original CNIC and tracking number {tracking_number}.

If you prefer redelivery, reply to this email with your availability.

Team {site_name}', array['customer_name','order_number','site_name','tracking_carrier','tracking_number']::text[], 18),
('free_shipping_upgrade', 'Free shipping upgrade', 'Shipping & Delivery', 'Free shipping upgrade on order {order_number}', 'Hi {customer_name},

Good news — your order {order_number} has been upgraded to free express shipping at no extra cost.

Tracking number: {tracking_number}
Courier: {tracking_carrier}

Thank you for being a valued customer.

Team {site_name}', array['customer_name','order_number','site_name','tracking_carrier','tracking_number']::text[], 19),
('shipping_delay_apology', 'Shipping delay apology', 'Shipping & Delivery', 'We are sorry — delay on order {order_number}', 'Hi {customer_name},

Your order {order_number} has been delayed in transit due to reasons beyond our control. The courier now expects delivery within 2 working days.

We sincerely apologise for the wait. Here is {coupon_value} off your next order with code {coupon_code} as a small thank-you.

Tracking number: {tracking_number}

Team {site_name}', array['coupon_code','coupon_value','customer_name','order_number','site_name','tracking_number']::text[], 20),
('delivered_check_contents', 'Check your parcel', 'Shipping & Delivery', 'Please check your order {order_number}', 'Hi {customer_name},

Your order {order_number} was delivered. Please open the parcel and check all {order_items} items against your invoice.

If anything is missing, damaged or different from what you ordered, reply within 48 hours and we will make it right.

Enjoy your purchase!

Team {site_name}', array['customer_name','order_items','order_number','site_name']::text[], 21),
('shipment_status_generic', 'Shipment status update', 'Shipping & Delivery', 'Update on your order {order_number}', 'Hi {customer_name},

Here is the latest update on your order {order_number}:

Status: {order_status}
Tracking number: {tracking_number}
Courier: {tracking_carrier}

No action is needed from your side. We will keep you posted.

Team {site_name}', array['customer_name','order_number','order_status','site_name','tracking_carrier','tracking_number']::text[], 22),
('return_approved', 'Return approved', 'Returns & Refunds', 'Your return for order {order_number} is approved', 'Hi {customer_name},

Your return request for order {order_number} has been approved.

Refund amount: {refund_amount}
Method: original payment method

Please pack the item in its original packaging. The pickup or drop-off instructions follow in the next email.

Team {site_name}', array['customer_name','order_number','refund_amount','site_name']::text[], 23),
('return_instructions', 'Return instructions', 'Returns & Refunds', 'How to return your order {order_number}', 'Hi {customer_name},

To complete your return for order {order_number}:

1. Pack the item securely in its original box with all accessories.
2. Print or write the return reference {order_number} on the parcel.
3. Hand the parcel to the {tracking_carrier} rider during pickup, or drop it at the nearest hub.

Pickup is scheduled within 2 working days. Refund of {refund_amount} is processed after the item reaches our warehouse.

Team {site_name}', array['customer_name','order_number','refund_amount','site_name','tracking_carrier']::text[], 24),
('return_received', 'Return received — refund processing', 'Returns & Refunds', 'We received your return for order {order_number}', 'Hi {customer_name},

Your returned item for order {order_number} has reached our warehouse and passed our quality check.

Refund amount: {refund_amount}
Expected timeline: 5-7 working days to your original payment method.

Thank you for shopping with {site_name}.

Team {site_name}', array['customer_name','order_number','refund_amount','site_name']::text[], 25),
('refund_completed', 'Refund completed', 'Returns & Refunds', 'Your refund for order {order_number} is complete', 'Hi {customer_name},

Your refund of {refund_amount} for order {order_number} has been completed.

It will appear on your {payment_method} within 5-7 working days, depending on your bank.

Reference: {order_number}

We are sorry things did not work out this time — we hope to serve you again.

Team {site_name}', array['customer_name','order_number','payment_method','refund_amount','site_name']::text[], 26),
('refund_failed_bank', 'Refund failed — bank details needed', 'Returns & Refunds', 'Action needed: refund for order {order_number} failed', 'Hi {customer_name},

We tried to send your refund of {refund_amount} for order {order_number}, but the transfer was returned by your bank.

Please reply with your correct bank account details (account title, IBAN / account number, bank name) so we can re-issue the refund.

Sorry for the inconvenience — your refund is safe with us.

Team {site_name}', array['customer_name','order_number','refund_amount','site_name']::text[], 27),
('exchange_processed', 'Exchange processed', 'Returns & Refunds', 'Your exchange for order {order_number} is on its way', 'Hi {customer_name},

Your exchange request for order {order_number} has been processed.

New item status: shipped
Tracking number: {tracking_number}
Courier: {tracking_carrier}

The replaced item will reach you within 2-4 working days.

Team {site_name}', array['customer_name','order_number','site_name','tracking_carrier','tracking_number']::text[], 28),
('return_rejected', 'Return declined', 'Returns & Refunds', 'Update on your return request for order {order_number}', 'Hi {customer_name},

Thank you for your patience. After reviewing your return request for order {order_number}, we are unable to approve it because the item does not meet our return conditions (it is outside the {coupon_expiry} return window or shows use beyond unboxing).

Our full return policy is on the Terms page. If you believe this is a mistake, reply to this email and a senior agent will re-check.

Team {site_name}', array['coupon_expiry','customer_name','order_number','site_name']::text[], 29),
('return_window_reminder', 'Return window closing', 'Returns & Refunds', 'Return window closing for order {order_number}', 'Hi {customer_name},

A quick reminder — the return window for your order {order_number} closes on {coupon_expiry}.

If something is not right with your purchase, start a return from your account or reply to this email and we will guide you.

Order total: {order_total}

Team {site_name}', array['coupon_expiry','customer_name','order_number','order_total','site_name']::text[], 30),
('return_pickup_scheduled', 'Return pickup scheduled', 'Returns & Refunds', 'Pickup scheduled for your return {order_number}', 'Hi {customer_name},

Our {tracking_carrier} rider will pick up your return for order {order_number} on {today} between 10:00 and 17:00.

Please keep the item packed and ready, and keep your phone ({customer_phone}) reachable.

Refund of {refund_amount} follows after the quality check.

Team {site_name}', array['customer_name','customer_phone','order_number','refund_amount','site_name','today','tracking_carrier']::text[], 31),
('warranty_claim_approved', 'Warranty claim approved', 'Returns & Refunds', 'Warranty approved for order {order_number}', 'Hi {customer_name},

Good news — your warranty claim for order {order_number} has been approved.

Covered: repair or replacement of the defective item
Timeline: 7-10 working days

Please hand the item (with all accessories) to the rider we will send, or drop it at our service point.

Team {site_name}', array['customer_name','order_number','site_name']::text[], 32),
('payment_received', 'Payment received', 'Payments', 'Payment received for order {order_number} — thank you!', 'Hi {customer_name},

We have received your payment of {amount} for order {order_number} via {payment_method}.

Your order is now confirmed and moving to fulfilment. The tracking number will follow once it ships.

Receipt: your invoice is available anytime from your account.

Team {site_name}', array['amount','customer_name','order_number','payment_method','site_name']::text[], 33),
('payment_failed', 'Payment failed', 'Payments', 'Your payment for order {order_number} did not go through', 'Hi {customer_name},

We could not process your payment of {amount} for order {order_number} via {payment_method}.

Common reasons: insufficient balance, bank timeout, or incorrect details.

Please retry the payment through the Track Order page, or choose cash on delivery. Your order is safe and reserved for 24 hours.

Team {site_name}', array['amount','customer_name','order_number','payment_method','site_name']::text[], 34),
('payment_proof_received', 'Payment proof received', 'Payments', 'We received your payment proof for order {order_number}', 'Hi {customer_name},

Thank you — we have received the transfer screenshot and details for your payment of {amount} on order {order_number}.

Our team verifies proofs within 2-4 working hours. You will get a confirmation email as soon as it is approved.

Reference: {order_number}

Team {site_name}', array['amount','customer_name','order_number','site_name']::text[], 35),
('bank_transfer_details', 'Bank transfer details', 'Payments', 'Bank transfer details for order {order_number}', 'Hi {customer_name},

Here are the details to pay {amount} for order {order_number}:

Bank: Meezan Bank
Account title: MT Aura Trading
Account number: 0123 0102 4567 8901
IBAN: PK36 MEZN 0001 2301 0245 6789

After transferring, upload the screenshot on the payment verification page so we can confirm your order quickly.

Team {site_name}', array['amount','customer_name','order_number','site_name']::text[], 36),
('advance_payment_received', 'Advance payment received', 'Payments', 'Advance received for order {order_number}', 'Hi {customer_name},

We have received your advance payment of {amount} for order {order_number}.

Remaining balance: pay {amount} in cash to the rider at delivery (cash on delivery).

Your order is confirmed and will dispatch once packed.

Team {site_name}', array['amount','customer_name','order_number','site_name']::text[], 37),
('payment_reminder', 'Payment reminder', 'Payments', 'Complete your payment for order {order_number}', 'Hi {customer_name},

A friendly reminder — your order {order_number} is awaiting payment of {amount}.

Complete the payment within 24 hours to keep your reserved stock. After that, the order may be cancelled automatically.

Pay easily from the Track Order page.

Team {site_name}', array['amount','customer_name','order_number','site_name']::text[], 38),
('invoice_copy', 'Invoice / receipt copy', 'Payments', 'Your receipt for order {order_number}', 'Hi {customer_name},

As requested, here is the receipt summary for order {order_number}:

Items: {order_items}
Order total: {order_total}
Payment method: {payment_method}
Paid on: {today}

For a PDF copy, open the order from your account and use Print Receipt.

Team {site_name}', array['customer_name','order_items','order_number','order_total','payment_method','site_name','today']::text[], 39),
('payment_refund_update', 'Refund status update', 'Payments', 'Refund update for order {order_number}', 'Hi {customer_name},

An update on your refund for order {order_number}:

Amount: {refund_amount}
Status: processing with {payment_method}

Most refunds complete within 5-7 working days. We will email you again when it is done.

Team {site_name}', array['customer_name','order_number','payment_method','refund_amount','site_name']::text[], 40),
('welcome_verify', 'Welcome — verify your email', 'Account & Security', 'Welcome to {site_name}! Verify your email', 'Hi {customer_name},

Welcome to {site_name} — quality products, honest prices, fast delivery.

One last step: verify your email address to secure your account and receive order updates without interruption.

Use the verification link sent separately, or open your account settings to resend it.

Happy shopping!
Team {site_name}', array['customer_name','site_name']::text[], 41),
('email_verification_reminder', 'Verify your email reminder', 'Account & Security', 'Please verify your email address', 'Hi {customer_name},

A quick reminder — your {site_name} account email is still unverified.

Verifying takes a minute and unlocks order updates, refunds and account recovery.

Resend the verification link from your account settings if you did not receive it.

Team {site_name}', array['customer_name','site_name']::text[], 42),
('password_reset_confirmation', 'Password reset confirmation', 'Account & Security', 'Your password was changed', 'Hi {customer_name},

This confirms that the password for your {site_name} account was changed on {today} at {customer_email}.

If this was you, no further action is needed.

If you did not request this change, contact us immediately at {support_email}.

Team {site_name}', array['customer_email','customer_name','site_name','support_email','today']::text[], 43),
('password_changed_alert', 'Password changed alert', 'Account & Security', 'Security alert: password updated', 'Hi {customer_name},

Your account password was successfully updated on {today}.

Device and location details are available in your account security page.

If you did not make this change, reset your password immediately and contact {support_email}.

Team {site_name}', array['customer_name','site_name','support_email','today']::text[], 44),
('new_login_alert', 'New login alert', 'Account & Security', 'New sign-in to your {site_name} account', 'Hi {customer_name},

We noticed a new sign-in to your {site_name} account on {today}.

If this was you, you can ignore this email.

If you do not recognise this activity, change your password now and contact {support_email}.

Team {site_name}', array['customer_name','site_name','support_email','today']::text[], 45),
('account_suspended_notice', 'Account suspended notice', 'Account & Security', 'Your {site_name} account has been suspended', 'Hi {customer_name},

Your {site_name} account has been suspended due to a policy violation or a security concern.

While suspended, orders and sign-in are paused. Existing orders already in transit are not affected.

If you believe this is a mistake, reply to this email or write to {support_email} and we will review the decision.

Team {site_name}', array['customer_name','site_name','support_email']::text[], 46),
('account_reactivated', 'Account reactivated', 'Account & Security', 'Your {site_name} account is active again', 'Hi {customer_name},

Good news — your {site_name} account has been reviewed and reactivated.

You can sign in and shop again immediately.

Sorry for the interruption, and thank you for your patience.

Team {site_name}', array['customer_name','site_name']::text[], 47),
('account_deletion_confirmation', 'Account deletion confirmation', 'Account & Security', 'Your account deletion is confirmed', 'Hi {customer_name},

As requested, your {site_name} account has been scheduled for deletion.

Your personal data will be removed within 30 days, in line with our privacy policy. Order history required by law is kept securely.

Changed your mind? Sign in before the removal date to cancel the deletion.

Team {site_name}', array['customer_name','site_name']::text[], 48),
('profile_updated', 'Profile updated', 'Account & Security', 'Your profile was updated', 'Hi {customer_name},

Your account details were updated on {today} — name, phone or address information.

If you made this change, everything is in order.

If you did not, secure your account and contact {support_email}.

Team {site_name}', array['customer_name','site_name','support_email','today']::text[], 49),
('security_tips', 'Security tips', 'Account & Security', 'Keep your {site_name} account safe', 'Hi {customer_name},

A few quick ways to keep your {site_name} account safe:

1. Use a strong, unique password.
2. Never share OTPs or passwords — {site_name} staff will never ask for them.
3. Keep your phone number updated for delivery and recovery.

Questions? Write to {support_email}.

Team {site_name}', array['customer_name','site_name','support_email']::text[], 50),
('new_arrivals', 'New arrivals', 'Marketing & Promotions', 'Fresh drops just landed at {site_name}', 'Hi {customer_name},

Something new is waiting for you — our latest collection just landed at {site_name}.

Explore fresh styles, upgraded gadgets and everyday essentials, all at honest prices.

New arrivals sell fast — browse today before your favourites are gone.

Team {site_name}', array['customer_name','site_name']::text[], 51),
('flash_sale_live', 'Aura Drops are live', 'Marketing & Promotions', 'Aura Drops are LIVE — prices drop hard today', 'Hi {customer_name},

The wait is over — Aura Drops, our official flash sale, is live right now.

Limited units, sharpest prices of the season, and when they are gone, they are gone.

Tap the Aura Drops section on the homepage and grab yours before the timer runs out.

Team {site_name}', array['customer_name','site_name']::text[], 52),
('weekend_sale', 'Weekend sale', 'Marketing & Promotions', 'Weekend only: extra savings at {site_name}', 'Hi {customer_name},

The weekend is here and so are extra savings across {site_name}.

From fashion to electronics, enjoy weekend-only prices until Sunday night.

Use code {coupon_code} at checkout for {coupon_value} off your order.

Team {site_name}', array['coupon_code','coupon_value','customer_name','site_name']::text[], 53),
('seasonal_sale', 'Seasonal sale', 'Marketing & Promotions', 'The seasonal sale is on at {site_name}', 'Hi {customer_name},

Our seasonal sale is officially on — the biggest refresh of the year at {site_name}.

Enjoy season-clearing prices on thousands of items, online only.

Stock is limited and the sale ends soon — shop early for the best picks.

Team {site_name}', array['customer_name','site_name']::text[], 54),
('clearance_sale', 'Clearance sale', 'Marketing & Promotions', 'Clearance: last chance prices', 'Hi {customer_name},

Final call — our clearance sale is clearing out remaining stock at the lowest prices we have ever offered.

Once an item is gone, it is gone for good.

Grab your favourites before the clearance closes.

Team {site_name}', array['customer_name','site_name']::text[], 55),
('back_in_stock', 'Back in stock', 'Marketing & Promotions', 'It is back — your favourite item has returned', 'Hi {customer_name},

Good news — an item you loved is back in stock at {site_name}.

It sold out fast last time, and this restock is limited.

Order now so you do not miss it again.

Team {site_name}', array['customer_name','site_name']::text[], 56),
('price_drop', 'Price drop alert', 'Marketing & Promotions', 'Price drop on an item you viewed', 'Hi {customer_name},

A little bird told us you were watching an item — and its price just dropped at {site_name}.

The new price is live now, but price drops like this rarely last long.

Check it out before it climbs back up.

Team {site_name}', array['customer_name','site_name']::text[], 57),
('bundle_offer', 'Bundle offer', 'Marketing & Promotions', 'Bundle up and save more', 'Hi {customer_name},

Why buy one when you can save on the set? Our bundle offers combine the items you love at a better combined price.

Mix, match and save — only at {site_name}.

See all bundles before the offer wraps up.

Team {site_name}', array['customer_name','site_name']::text[], 58),
('bogo_offer', 'Buy one get one', 'Marketing & Promotions', 'Buy one, get one — this week only', 'Hi {customer_name},

This week only: buy one selected item and get the second one free at {site_name}.

From everyday essentials to gifts, there is something for everyone.

The offer is live now and ends when stock runs out.

Team {site_name}', array['customer_name','site_name']::text[], 59),
('coupon_gift', 'A gift for you', 'Marketing & Promotions', 'A little gift from {site_name}: {coupon_value} off', 'Hi {customer_name},

You deserve a treat — here is {coupon_value} off your next order at {site_name}.

Your code: {coupon_code}
Valid until: {coupon_expiry}

Apply it at checkout and enjoy the savings.

Team {site_name}', array['coupon_code','coupon_expiry','coupon_value','customer_name','site_name']::text[], 60),
('loyalty_reward_announce', 'Loyalty rewards explained', 'Marketing & Promotions', 'Earn rewards every time you shop', 'Hi {customer_name},

Did you know every order at {site_name} earns you loyalty rewards?

Points unlock discount coupons, early sale access and member-only prices.

Keep shopping and watch your rewards grow.

Team {site_name}', array['customer_name','site_name']::text[], 61),
('referral_invite', 'Invite a friend', 'Marketing & Promotions', 'Give {coupon_value}, get {coupon_value}', 'Hi {customer_name},

Shopping is better with friends. Invite your friends to {site_name} and you both get {coupon_value} off.

Your personal invite code: {coupon_code}

Share it today — there is no limit to how many friends you can invite.

Team {site_name}', array['coupon_code','coupon_value','customer_name','site_name']::text[], 62),
('product_recommendations', 'Picked for you', 'Marketing & Promotions', 'We picked these just for you', 'Hi {customer_name},

We put together a small selection we think you will love, based on what you browsed at {site_name}.

Fresh finds, great prices and highly rated picks — take a look.

New recommendations appear every week.

Team {site_name}', array['customer_name','site_name']::text[], 63),
('newsletter_intro', 'Welcome to our newsletter', 'Marketing & Promotions', 'You are on the list!', 'Hi {customer_name},

Welcome to the {site_name} newsletter — your weekly dose of new arrivals, smart deals and helpful tips.

Here is what to expect: product launches, member-only prices and stories from our community.

You can unsubscribe anytime from the link in any email.

Team {site_name}', array['customer_name','site_name']::text[], 64),
('cart_reminder', 'Cart reminder', 'Abandoned Cart', 'You left something in your cart', 'Hi {customer_name},

Your cart at {site_name} is still waiting for you — the items you picked are saved and ready.

Popular items sell out quickly, so complete your order before someone else grabs them.

Team {site_name}', array['customer_name','site_name']::text[], 65),
('cart_discount_nudge', 'Cart discount nudge', 'Abandoned Cart', 'Complete your order and save {coupon_value}', 'Hi {customer_name},

Still thinking it over? Here is a little push — complete your order today and save {coupon_value} with code {coupon_code}.

Your cart is saved and the code is valid until {coupon_expiry}.

Team {site_name}', array['coupon_code','coupon_expiry','coupon_value','customer_name','site_name']::text[], 66),
('cart_low_stock', 'Cart low stock urgency', 'Abandoned Cart', 'Hurry — items in your cart are almost gone', 'Hi {customer_name},

Heads up: some items in your cart are running low in stock at {site_name}.

We have reserved them for a short time, but we cannot hold them for long.

Check out now to make sure they are yours.

Team {site_name}', array['customer_name','site_name']::text[], 67),
('cart_free_shipping', 'Free shipping nudge', 'Abandoned Cart', 'You are one step from free shipping', 'Hi {customer_name},

Good news — you are very close to free shipping on your {site_name} cart.

Add one more small item (or complete your order now) and shipping is on us.

Your cart is saved and ready when you are.

Team {site_name}', array['customer_name','site_name']::text[], 68),
('cart_final_call', 'Final cart call', 'Abandoned Cart', 'Last call: your cart expires soon', 'Hi {customer_name},

This is our last reminder — the items in your {site_name} cart will be released back to stock soon.

After that, we cannot guarantee they will still be available.

Complete your order now to keep them.

Team {site_name}', array['customer_name','site_name']::text[], 69),
('cart_saved', 'Cart saved confirmation', 'Abandoned Cart', 'Your cart is saved', 'Hi {customer_name},

No rush — your cart at {site_name} has been saved with your account.

Come back anytime and pick up right where you left off.

Team {site_name}', array['customer_name','site_name']::text[], 70),
('review_request', 'Review request', 'Reviews & Feedback', 'How was your order {order_number}?', 'Hi {customer_name},

Your order {order_number} was delivered — we hope you are happy with it!

Would you share a quick review? It takes under a minute and helps other shoppers decide.

As a thank-you, we will add a small surprise to your next order.

Team {site_name}', array['customer_name','order_number','site_name']::text[], 71),
('review_reminder', 'Review reminder', 'Reviews & Feedback', 'A small favour? Review your order {order_number}', 'Hi {customer_name},

A gentle reminder — your review for order {order_number} is still open.

Honest reviews (good or bad) help us improve and help other customers shop with confidence.

It only takes a minute on the product page.

Team {site_name}', array['customer_name','order_number','site_name']::text[], 72),
('review_thankyou_coupon', 'Review thank you + coupon', 'Reviews & Feedback', 'Thank you for your review!', 'Hi {customer_name},

Thank you for reviewing your order {order_number} — your feedback means a lot to our team.

As promised, here is a little thank you: {coupon_value} off your next order with code {coupon_code} (valid until {coupon_expiry}).

We look forward to serving you again.

Team {site_name}', array['coupon_code','coupon_expiry','coupon_value','customer_name','order_number','site_name']::text[], 73),
('feedback_survey', 'Feedback survey', 'Reviews & Feedback', 'Tell us how we did — 2 minutes', 'Hi {customer_name},

We would love to hear about your experience with {site_name} — what went well and what we can do better.

The survey takes about 2 minutes, and every response is read by our team.

Thank you for helping us grow.

Team {site_name}', array['customer_name','site_name']::text[], 74),
('nps_survey', 'How likely are you to recommend us?', 'Reviews & Feedback', 'How likely are you to recommend {site_name}?', 'Hi {customer_name},

One quick question: on a scale of 0 to 10, how likely are you to recommend {site_name} to a friend?

Your answer helps us measure what matters — your trust.

Reply with just a number, and tell us more if you like.

Team {site_name}', array['customer_name','site_name']::text[], 75),
('testimonial_request', 'Share your story', 'Reviews & Feedback', 'Would you share your {site_name} story?', 'Hi {customer_name},

We noticed you love shopping with us — would you be open to sharing a short testimonial about your experience with {site_name}?

With your permission, we may feature your words (first name only) on our website.

Reply to this email to share your story.

Team {site_name}', array['customer_name','site_name']::text[], 76),
('product_feedback_request', 'Product feedback request', 'Reviews & Feedback', 'How is your new purchase working out?', 'Hi {customer_name},

You recently ordered from {site_name} — we would love to know how the product is working out for you.

Any feedback helps us choose better products for you in the future.

Reply anytime — we read everything.

Team {site_name}', array['customer_name','site_name']::text[], 77),
('rating_thanks', 'Thanks for rating us', 'Reviews & Feedback', 'Thanks for your rating!', 'Hi {customer_name},

Thank you for rating your experience with {site_name} — ratings like yours keep us going.

If there is anything we can improve, just reply to this email.

We are always listening.

Team {site_name}', array['customer_name','site_name']::text[], 78),
('ticket_received', 'Ticket received', 'Support & General', 'We received your request — ticket {ticket_id}', 'Hi {customer_name},

Thank you for contacting {site_name} support. Your request has been registered with reference {ticket_id}.

Subject: {ticket_subject}

A support agent will reply within 2 working hours (business hours). You can simply reply to this email to add details.

Team {site_name}', array['customer_name','site_name','ticket_id','ticket_subject']::text[], 79),
('ticket_update', 'Ticket update', 'Support & General', 'Update on your ticket {ticket_id}', 'Hi {customer_name},

There is an update on your support ticket {ticket_id}:

{ticket_subject}

Our team is actively working on it. If we need anything from you, we will mention it clearly in this thread.

Team {site_name}', array['customer_name','site_name','ticket_id','ticket_subject']::text[], 80),
('ticket_resolved', 'Ticket resolved', 'Support & General', 'Your ticket {ticket_id} has been resolved', 'Hi {customer_name},

Good news — your support ticket {ticket_id} has been resolved.

If the issue is fully sorted, no action is needed. If anything is still off, simply reply to this email and the ticket reopens automatically.

Thank you for your patience.

Team {site_name}', array['customer_name','site_name','ticket_id']::text[], 81),
('ticket_escalated', 'Ticket escalated', 'Support & General', 'Your ticket {ticket_id} is with our senior team', 'Hi {customer_name},

Your ticket {ticket_id} needed a closer look, so it has been escalated to our senior support team.

Expect a detailed reply within 24 hours.

Thank you for your patience — we are on it.

Team {site_name}', array['customer_name','site_name','ticket_id']::text[], 82),
('inquiry_reply', 'Reply to your inquiry', 'Support & General', 'Re: your inquiry — {site_name} support', 'Hi {customer_name},

Thank you for reaching out to {site_name}.

{ticket_subject}

Here is the answer from our team. If anything is still unclear, reply to this email — we are happy to help further.

Team {site_name}', array['customer_name','site_name','ticket_subject']::text[], 83),
('service_apology', 'Service apology', 'Support & General', 'We are sorry — from all of us at {site_name}', 'Hi {customer_name},

We are truly sorry that your recent experience with {site_name} did not meet the standard you deserve.

We have reviewed what went wrong and are fixing it with our team.

As a sincere apology, please accept {coupon_value} off your next order with code {coupon_code}.

Team {site_name}', array['coupon_code','coupon_value','customer_name','site_name']::text[], 84),
('compensation_coupon', 'Compensation coupon', 'Support & General', 'A thank-you for your patience', 'Hi {customer_name},

Thank you for your patience while we sorted things out for you.

Please accept {coupon_value} off your next order at {site_name}:

Code: {coupon_code}
Valid until: {coupon_expiry}

We appreciate you staying with us.

Team {site_name}', array['coupon_code','coupon_expiry','coupon_value','customer_name','site_name']::text[], 85),
('warranty_info', 'Warranty information', 'Support & General', 'Warranty details for your purchase', 'Hi {customer_name},

Here is the warranty summary for your recent purchase:

Coverage: manufacturing defects
Duration: per the product''s warranty page
How to claim: reply to this email with your order number {order_number} and a short description of the issue.

Our team will guide you through the next steps.

Team {site_name}', array['customer_name','order_number','site_name']::text[], 86),
('bulk_quote', 'Bulk order quote', 'Support & General', 'Your bulk order quote', 'Hi {customer_name},

Thank you for your interest in a bulk order with {site_name}.

Based on your requirements, here is your custom quote. For final pricing, reply with the exact quantities and delivery city.

Our team will confirm availability and the delivery timeline within one working day.

Team {site_name}', array['customer_name','site_name']::text[], 87),
('preorder_info', 'Pre-order information', 'Support & General', 'Pre-order details — reserve yours now', 'Hi {customer_name},

Thank you for your interest in our upcoming product.

Pre-orders are open now: reserve yours with a small advance and pay the rest at delivery. Pre-order customers get priority when stock arrives.

Estimated arrival: we will email you the moment it lands.

Team {site_name}', array['customer_name','site_name']::text[], 88),
('gift_wrap_info', 'Gift wrap service', 'Support & General', 'Gift wrapping is available', 'Hi {customer_name},

Make it special — gift wrapping is available on your order at {site_name}.

Choose gift wrap at checkout, add a personal message, and we will handle the rest.

Perfect for birthdays, Eid and every celebration.

Team {site_name}', array['customer_name','site_name']::text[], 89),
('size_guide_help', 'Size guide help', 'Support & General', 'Finding your perfect size', 'Hi {customer_name},

Thanks for asking about sizing. Here is how to find your perfect fit:

1. Open the product page and check the size chart.
2. Measure a similar item that fits you well.
3. Compare and pick the closest match.

Still unsure? Reply with your measurements and we will recommend a size personally.

Team {site_name}', array['customer_name','site_name']::text[], 90),
('vip_tier_upgrade', 'VIP tier upgrade', 'Loyalty & VIP', 'Congratulations — you are now a VIP!', 'Hi {customer_name},

Congratulations! You have been upgraded to VIP status at {site_name}.

Your VIP benefits: early sale access, priority support and exclusive member prices.

Thank you for being one of our most valued customers.

Team {site_name}', array['customer_name','site_name']::text[], 91),
('points_earned', 'Points earned', 'Loyalty & VIP', 'You just earned loyalty points', 'Hi {customer_name},

Your latest order {order_number} earned you new loyalty points at {site_name}.

Points can be exchanged for discount coupons at checkout.

Keep an eye on your balance — more points mean more savings.

Team {site_name}', array['customer_name','order_number','site_name']::text[], 92),
('points_expiring', 'Points expiring soon', 'Loyalty & VIP', 'Your loyalty points expire soon', 'Hi {customer_name},

A friendly reminder — some of your {site_name} loyalty points are expiring on {coupon_expiry}.

Redeem them for a discount coupon before they disappear.

Your points, your savings — use them well.

Team {site_name}', array['coupon_expiry','customer_name','site_name']::text[], 93),
('birthday_reward', 'Birthday reward', 'Loyalty & VIP', 'Happy birthday! A gift from {site_name}', 'Hi {customer_name},

Happy birthday from all of us at {site_name}!

To celebrate you, here is a birthday gift: {coupon_value} off your next order.

Code: {coupon_code}
Valid until: {coupon_expiry}

Have a wonderful day!

Team {site_name}', array['coupon_code','coupon_expiry','coupon_value','customer_name','site_name']::text[], 94),
('anniversary_reward', 'Anniversary reward', 'Loyalty & VIP', 'Celebrating one year with you!', 'Hi {customer_name},

One year ago today you joined {site_name} — and we are grateful for every order since.

As a thank-you: {coupon_value} off with code {coupon_code} (valid until {coupon_expiry}).

Here is to many more years together.

Team {site_name}', array['coupon_code','coupon_expiry','coupon_value','customer_name','site_name']::text[], 95),
('early_access', 'Early access invite', 'Loyalty & VIP', 'VIP early access just for you', 'Hi {customer_name},

As one of our valued customers, you get early access to our next sale — before anyone else.

Shop the best picks before the crowds arrive.

Early access ends when the public sale starts.

Team {site_name}', array['customer_name','site_name']::text[], 96),
('members_only_sale', 'Members-only sale', 'Loyalty & VIP', 'A sale only for members', 'Hi {customer_name},

This one is just for you — a members-only sale at {site_name} with prices we do not offer to everyone.

The sale is unlisted: only members like you can see it.

Happy saving!

Team {site_name}', array['customer_name','site_name']::text[], 97),
('winback_offer', 'We miss you', 'Loyalty & VIP', 'We miss you at {site_name} — here is {coupon_value} off', 'Hi {customer_name},

It has been a while since your last visit to {site_name} — we miss you!

To welcome you back, here is {coupon_value} off your next order with code {coupon_code} (valid until {coupon_expiry}).

Come see what is new — we think you will like it.

Team {site_name}', array['coupon_code','coupon_expiry','coupon_value','customer_name','site_name']::text[], 98),
('ramadan_sale', 'Ramadan sale', 'Seasonal & Events', 'Ramadan Mubarak — blessings and savings', 'Hi {customer_name},

Ramadan Mubarak from {site_name}!

To celebrate the holy month, enjoy special Ramadan prices across the store — from home essentials to Eid gifts.

May your month be blessed and peaceful.

Team {site_name}', array['customer_name','site_name']::text[], 99),
('eid_fitr', 'Eid ul-Fitr greetings', 'Seasonal & Events', 'Eid Mubarak from {site_name}!', 'Hi {customer_name},

Eid Mubarak!

May this Eid bring joy, peace and togetherness to you and your family. As a small gift, enjoy {coupon_value} off with code {coupon_code} (valid until {coupon_expiry}).

Eid Sa''eed!

Team {site_name}', array['coupon_code','coupon_expiry','coupon_value','customer_name','site_name']::text[], 100),
('eid_adha', 'Eid ul-Adha greetings', 'Seasonal & Events', 'Eid ul-Adha Mubarak', 'Hi {customer_name},

Eid ul-Adha Mubarak from {site_name}.

May your sacrifices be accepted and your celebrations be joyful. Celebrate with our special Eid collection — delivered to your door.

Eid Mubarak!

Team {site_name}', array['customer_name','site_name']::text[], 101),
('independence_day', 'Independence Day', 'Seasonal & Events', 'Happy Independence Day!', 'Hi {customer_name},

Happy 14th August from {site_name}!

Celebrate Pakistan with our Independence Day collection — green and white picks, patriotic prices.

Pakistan Zindabad!

Team {site_name}', array['customer_name','site_name']::text[], 102),
('black_friday', 'Black Friday', 'Seasonal & Events', 'Black Friday is here — biggest prices of the year', 'Hi {customer_name},

Black Friday has arrived at {site_name} — our biggest sale of the year.

Doorbuster deals, limited stock, prices you will not see again all year.

The sale runs this weekend only. Do not wait.

Team {site_name}', array['customer_name','site_name']::text[], 103),
('new_year', 'New Year', 'Seasonal & Events', 'Happy New Year from {site_name}', 'Hi {customer_name},

Happy New Year!

May the year ahead bring you happiness, success and great shopping. Start it with our New Year sale — fresh deals for a fresh start.

Team {site_name}', array['customer_name','site_name']::text[], 104),
('valentines_day', 'Valentine''s Day', 'Seasonal & Events', 'Valentine''s picks for someone special', 'Hi {customer_name},

Valentine''s Day is almost here — find the perfect gift for someone special at {site_name}.

From thoughtful keepsakes to sweet surprises, we have gift ideas for every budget.

Order early for on-time delivery.

Team {site_name}', array['customer_name','site_name']::text[], 105),
('mothers_day', 'Mother''s Day', 'Seasonal & Events', 'Celebrate Mom this Mother''s Day', 'Hi {customer_name},

Mother''s Day is coming — say it beautifully with a gift from {site_name}.

Our Mother''s Day collection is curated to make her smile.

Add gift wrap at checkout for the perfect finishing touch.

Team {site_name}', array['customer_name','site_name']::text[], 106),
('fathers_day', 'Father''s Day', 'Seasonal & Events', 'Celebrate Dad this Father''s Day', 'Hi {customer_name},

Father''s Day is around the corner — show Dad he matters with a gift from {site_name}.

From practical picks to memorable keepsakes, find something he will actually use.

Order in time for delivery before the day.

Team {site_name}', array['customer_name','site_name']::text[], 107),
('winter_sale', 'Winter sale', 'Seasonal & Events', 'The winter sale is live', 'Hi {customer_name},

Winter has arrived and so has our winter sale — warm picks at cool prices.

Cozy essentials, winter fashion and more, while stocks last.

Stay warm and save big.

Team {site_name}', array['customer_name','site_name']::text[], 108),
('terms_update', 'Terms of service updated', 'Legal & Policy', 'Updates to our Terms of Service', 'Hi {customer_name},

We are writing to let you know that our Terms of Service were updated on {today}.

The changes cover ordering, payments, returns and account usage. The updated terms apply from {today} onward.

You can read the full document anytime on our Terms page.

Team {site_name}', array['customer_name','site_name','today']::text[], 109),
('privacy_update', 'Privacy policy updated', 'Legal & Policy', 'Updates to our Privacy Policy', 'Hi {customer_name},

Our Privacy Policy was updated on {today} to reflect how we collect, use and protect your data.

Your trust matters to us — nothing changes about your rights, which remain protected under applicable law.

Read the full policy on our Privacy page.

Team {site_name}', array['customer_name','site_name','today']::text[], 110),
('policy_change_notice', 'Policy change notice', 'Legal & Policy', 'A note about our store policies', 'Hi {customer_name},

We are making a small update to our store policies, effective {today}.

The update improves clarity on delivery, returns and payments — with no reduction in your rights as a customer.

Visit our Terms page for the details.

Team {site_name}', array['customer_name','site_name','today']::text[], 111),
('data_request_confirmation', 'Data request confirmed', 'Legal & Policy', 'Your data request has been received', 'Hi {customer_name},

We have received your request regarding your personal data.

Our team will process it within 30 days and reply to {customer_email} with the outcome.

Reference: {ticket_id}

Thank you for your patience.

Team {site_name}', array['customer_email','customer_name','site_name','ticket_id']::text[], 112),
('subscription_confirmation', 'Subscription confirmed', 'Legal & Policy', 'You are subscribed to {site_name} updates', 'Hi {customer_name},

You are now subscribed to {site_name} updates — new arrivals, deals and stories, straight to your inbox.

We only send emails we believe you will love. Unsubscribe anytime with one click.

Welcome aboard!

Team {site_name}', array['customer_name','site_name']::text[], 113),
('unsubscribe_confirmation', 'Unsubscribe confirmation', 'Legal & Policy', 'You have been unsubscribed', 'Hi {customer_name},

As requested, you have been unsubscribed from {site_name} marketing emails.

You will still receive essential order and account emails.

Changed your mind? Re-subscribe anytime from your account settings.

Team {site_name}', array['customer_name','site_name']::text[], 114)
on conflict (key) do nothing;

-- Verify:
-- select count(*) from public.email_templates;             -- 114
-- select category, count(*) from public.email_templates group by 1 order by 2 desc;
