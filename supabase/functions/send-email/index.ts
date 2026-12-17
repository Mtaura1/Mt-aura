// ============================================================================
// MT Aura — send-email edge function (Resend)
// ----------------------------------------------------------------------------
// Two send paths:
//
// 1) CONSOLE SEND (unchanged) — only admins and super admins may call it.
//    Used by the Email Center composer / templates / test button. Every send
//    is written to public.email_log with the sender's profile.
//
// 2) TRANSACTIONAL ORDER EMAILS — payload `{ orderEmail: { orderNumber, kind } }`.
//    The caller does NOT need to be an admin (customers and guests trigger
//    these from checkout). It is safe because the recipient, subject and the
//    whole branded HTML body are resolved server-side from the order itself —
//    the client only names the moment (kind):
//      order_placed      checkout confirmation (guest + member)
//      payment_paid      admin marked the payment as paid
//      payment_refunded  admin marked the payment as refunded
//      status_confirmed / status_processing / status_shipped /
//      status_delivered / status_cancelled   admin order-status updates
//      tracking_added    carrier + tracking number saved on the order
//    Guests without an email on the order are skipped gracefully; identical
//    sends within 60s are throttled via email_log.
//
// Required secrets (Supabase → Project Settings → Edge Functions → Secrets):
//   RESEND_API_KEY   re_...            (the key you already created in Resend)
// Optional secrets (sensible defaults shown):
//   EMAIL_FROM          "MT Aura <noreply@mtaura.store>"
//   EMAIL_REPLY_TO      ""
//   EMAIL_COPY_TO_STORE "true"  — BCC the store on every email so you also
//                                 receive the full details in your inbox
//   STORE_EMAIL         ""
//   SITE_URL            "https://mtaura.store"  (logo + links in the emails)
//
// The store inbox (reply-to + BCC copy) is resolved in this order:
//   1. EMAIL_REPLY_TO / STORE_EMAIL secrets (when explicitly set)
//   2. platform_settings.support_email — change it in Super Admin → Settings,
//      no redeploy needed
//   3. fallback "mtaurastore@gmail.com"
//
// Deploy:
//   supabase functions deploy send-email --project-ref vuucftbkkrcufkqhipfs
//   (or push to main — the GitHub Action deploys every function automatically)
// ============================================================================

import { createClient } from 'jsr:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || ''
const FROM_EMAIL = Deno.env.get('EMAIL_FROM') || 'MT Aura <noreply@mtaura.store>'
const EMAIL_REPLY_TO_ENV = Deno.env.get('EMAIL_REPLY_TO') || ''
const STORE_EMAIL_ENV = Deno.env.get('STORE_EMAIL') || ''
const DEFAULT_STORE_EMAIL = 'mtaurastore@gmail.com'
const COPY_TO_STORE = (Deno.env.get('EMAIL_COPY_TO_STORE') || 'true') !== 'false'
const SITE_URL = (Deno.env.get('SITE_URL') || 'https://mtaura.store').replace(/\/+$/, '')

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Connection': 'keep-alive', ...corsHeaders },
  })

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Resend accepts recipients as plain strings only — the display name must go
 * inline as "Name <email@example.com>". The { email, name } object shape
 * (Nodemailer-style) is rejected with "The `to` field must be a `string`."
 */
function formatResendAddress(email: string, name: string): string {
  const cleanName = String(name || '')
    .replace(/["<>\\,:;]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleanName ? `${cleanName} <${email}>` : email
}

/**
 * Friendly next-step hints for the most common Resend failures. Returned to
 * the console alongside the raw error so admins can self-diagnose.
 */
function hintForStatus(status: number, message: string): string | null {
  const m = (message || '').toLowerCase()
  if (status === 401) {
    return (
      'Resend rejected the API key (401 invalid/revoked). Create a fresh "Sending access" key at resend.com → API Keys ' +
      '(same team as the mtaura.store domain), update the RESEND_API_KEY secret in Supabase → Edge Functions → Secrets, and try again.'
    )
  }
  if (m.includes('testing emails to your own email address') || m.includes('resend.dev')) {
    return (
      'This is Resend TEST MODE: the sending domain is not verified yet, so Resend only delivers to the email that owns the ' +
      'Resend account (Gmail recipients are rejected). Fix: resend.com → Domains → mtaura.store must show "Verified". ' +
      'The DNS records are already live — click Verify / refresh; it usually flips within minutes. No Gmail needs to be attached to Resend.'
    )
  }
  if (status === 403 || m.includes('domain not found')) {
    return (
      'Resend could not find/allow the sending domain. Open resend.com → Domains, make sure mtaura.store is added there and ' +
      'shows "Verified", and that the API key belongs to the same team.'
    )
  }
  if (status === 422) {
    return 'Resend rejected the payload (validation_error). Check the From address, recipient and subject formatting.'
  }
  if (status === 429) {
    return 'Resend rate limit reached — wait a minute and try again.'
  }
  return null
}

// ============================================================================
// Branded transactional templates — MT Aura visual language (dark header with
// the logo, orange accent, rounded card). Everything is inline-styled and
// table-based so Gmail / Outlook / Apple Mail render it without a stylesheet.
// ============================================================================

const BRAND_DARK = '#14161c'
const ACCENT = '#f97316'
const TEXT_BODY = '#3f4654'
const TEXT_MUTED = '#8a8f9c'
const LINE = '#e8e8ee'
const SOFT = '#fafafb'

const ORDER_FLOW = ['pending', 'confirmed', 'processing', 'shipped', 'delivered']
const FLOW_LABELS = ['Placed', 'Confirmed', 'Packed', 'Shipped', 'Delivered']

const PAYMENT_LABELS: Record<string, string> = {
  cash_on_delivery: 'Cash on Delivery',
  bank_transfer: 'Bank Transfer',
  card: 'Card',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** Rs 12,999 / Rs 1,249.50 — hand-rolled so Deno's ICU never surprises us. */
function fmtMoney(n: unknown): string {
  const v = Number(n || 0)
  const fixed = Math.abs(v % 1) < 0.005 ? String(Math.round(v)) : v.toFixed(2)
  const [int, dec] = fixed.split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `Rs ${grouped}${dec ? '.' + dec : ''}`
}

function fmtDate(iso: unknown): string {
  const d = iso ? new Date(String(iso)) : null
  if (!d || isNaN(d.getTime())) return ''
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

function firstName(order: Record<string, any>): string {
  const name = String(order?.shipping_address?.full_name || order?.customer?.full_name || '').trim()
  return name.split(/\s+/)[0] || ''
}

/** 5-step progress tracker (placed → delivered). Cancelled orders skip it. */
function progressTracker(status: string, accent: string): string {
  const idx = Math.max(0, ORDER_FLOW.indexOf(status))
  let row1 = ''
  let row2 = ''
  for (let i = 0; i < ORDER_FLOW.length; i++) {
    const done = i <= idx
    const current = i === idx
    const mark = i < idx ? '&#10003;' : String(i + 1)
    row1 +=
      `<td width="34" align="center" style="padding:0;">` +
      `<div style="width:26px;height:26px;line-height:26px;border-radius:50%;background:${done ? accent : '#eef0f4'};color:${done ? '#ffffff' : TEXT_MUTED};font-size:11px;font-weight:700;text-align:center;margin:0 auto;">${mark}</div>` +
      `</td>`
    row2 +=
      `<td align="center" width="34" style="padding:6px 0 0;font-size:10px;font-weight:${current ? 700 : 600};color:${current ? accent : done ? BRAND_DARK : TEXT_MUTED};">` +
      `${FLOW_LABELS[i]}</td>`
    if (i < ORDER_FLOW.length - 1) {
      const lineColor = i < idx ? accent : LINE
      row1 += `<td style="padding:0;"><div style="height:3px;border-radius:2px;background:${lineColor};margin-top:12px;"></div></td>`
      row2 += `<td style="padding:0;">&nbsp;</td>`
    }
  }
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 2px;">` +
    `<tr>${row1}</tr><tr>${row2}</tr></table>`
  )
}

function itemsTable(items: Array<Record<string, unknown>>): string {
  const rows = (items || [])
    .map((it, i) => {
      const zebra = i % 2 === 1 ? 'background:#fafafb;' : ''
      const variant = it.variant_label
        ? `<div style="font-size:11px;color:${TEXT_MUTED};padding-top:2px;">${esc(it.variant_label)}</div>`
        : ''
      return (
        `<tr style="${zebra}">` +
        `<td style="padding:10px 14px;color:#1f2430;font-weight:600;">${esc(it.product_name)}${variant}</td>` +
        `<td align="center" style="padding:10px 8px;color:${TEXT_BODY};">${Number(it.quantity) || 1}</td>` +
        `<td align="right" style="padding:10px 14px;color:#1f2430;font-weight:700;white-space:nowrap;">${fmtMoney(it.subtotal)}</td>` +
        `</tr>`
      )
    })
    .join('')
  const head = (label: string, align: string) =>
    `<td align="${align}" style="background:${BRAND_DARK};padding:10px 14px;color:#ffffff;font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;">${label}</td>`
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${LINE};font-size:13px;">` +
    `<tr>${head('Item', 'left')}${head('Qty', 'center')}${head('Total', 'right')}</tr>${rows}</table>`
  )
}

function totalsBlock(order: Record<string, any>): string {
  const line = (label: string, value: string, color = TEXT_BODY) =>
    `<tr>` +
    `<td style="padding:3px 0;color:${TEXT_MUTED};font-size:12px;">${label}</td>` +
    `<td align="right" style="padding:3px 0;color:${color};font-size:12px;font-weight:600;white-space:nowrap;">${value}</td>` +
    `</tr>`
  const rows: string[] = [line('Subtotal', fmtMoney(order.subtotal))]
  if (Number(order.bulk_discount) > 0) {
    rows.push(line('Multi-buy savings', `&minus;${fmtMoney(order.bulk_discount)}`, '#16a34a'))
  }
  if (Number(order.discount) > 0) {
    const label = order.promo_code ? `Discount (${esc(order.promo_code)})` : 'Discount'
    rows.push(line(label, `&minus;${fmtMoney(order.discount)}`, '#16a34a'))
  }
  rows.push(line('Shipping', Number(order.shipping_fee) > 0 ? fmtMoney(order.shipping_fee) : 'Free'))
  if (Number(order.tax) > 0) rows.push(line('Tax', fmtMoney(order.tax)))
  rows.push(
    `<tr><td style="padding:9px 0 0;border-top:1px solid ${LINE};color:${BRAND_DARK};font-size:13px;font-weight:800;">Total</td>` +
    `<td align="right" style="padding:9px 0 0;border-top:1px solid ${LINE};color:${ACCENT};font-size:16px;font-weight:800;white-space:nowrap;">${fmtMoney(order.total)}</td></tr>`
  )
  return (
    `<div style="clear:both;"></div>` +
    `<table role="presentation" width="240" cellpadding="0" cellspacing="0" border="0" align="right" style="margin-top:12px;">${rows.join('')}</table>` +
    `<div style="clear:both;"></div>`
  )
}

function infoCard(title: string, inner: string): string {
  return (
    `<div style="background:${SOFT};border:1px solid #ececf1;border-radius:12px;padding:14px 16px;">` +
    `<p style="margin:0 0 7px;font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:${TEXT_MUTED};">${title}</p>` +
    inner +
    `</div>`
  )
}

function infoCards(order: Record<string, any>, settings: Record<string, string>): string {
  const a = (order.shipping_address || {}) as Record<string, string>
  const addressLines = [
    esc(a.line1),
    a.line2 ? esc(a.line2) : '',
    [a.city, a.state].filter(Boolean).map(esc).join(', '),
    [a.postal_code, a.country].filter(Boolean).map(esc).join(' '),
  ]
    .filter(Boolean)
    .join('<br/>')
  const addressHtml =
    `<p style="margin:0;font-size:13px;font-weight:700;color:#1f2430;">${esc(a.full_name || '')}</p>` +
    `<p style="margin:3px 0 0;font-size:12px;line-height:1.6;color:${TEXT_BODY};">${addressLines}` +
    (a.phone ? `<br/>Phone: <a href="tel:${esc(a.phone)}" style="color:${TEXT_BODY};text-decoration:none;">${esc(a.phone)}</a>` : '') +
    `</p>`

  const method = PAYMENT_LABELS[order.payment_method] || order.payment_method || '—'
  let paymentHtml = `<p style="margin:0;font-size:13px;font-weight:700;color:#1f2430;">${esc(method)}</p>`
  if (order.payment_method === 'cash_on_delivery') {
    paymentHtml += `<p style="margin:4px 0 0;font-size:12px;line-height:1.6;color:${TEXT_BODY};">Pay ${fmtMoney(order.total)} in cash when your parcel arrives.</p>`
  }
  if (order.payment_method === 'bank_transfer') {
    const bankRows = [
      ['Bank', settings.bank_transfer_bank_name],
      ['Account title', settings.bank_transfer_account_name],
      ['Account no.', settings.bank_transfer_account_number],
      ['IBAN', settings.bank_transfer_iban],
    ].filter(([, v]) => v)
      .map(([k, v]) => `<span style="color:${TEXT_MUTED};">${esc(k)}:</span> <span style="color:#1f2430;">${esc(v)}</span>`)
      .join('<br/>')
    if (bankRows) {
      paymentHtml +=
        `<p style="margin:6px 0 0;font-size:12px;line-height:1.7;color:${TEXT_BODY};">${bankRows}</p>` +
        (settings.bank_transfer_instructions
          ? `<p style="margin:6px 0 0;font-size:11px;line-height:1.6;color:${TEXT_MUTED};">${esc(settings.bank_transfer_instructions)}</p>`
          : '') +
        `<p style="margin:6px 0 0;font-size:12px;color:${TEXT_BODY};">Send the transfer screenshot from your order page so we can verify it quickly.</p>`
    }
  }
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;"><tr>` +
    `<td width="50%" valign="top" style="padding-right:5px;">${infoCard('Delivering to', addressHtml)}</td>` +
    `<td width="50%" valign="top" style="padding-left:5px;">${infoCard('Payment', paymentHtml)}</td>` +
    `</tr></table>`
  )
}

function trackingCard(order: Record<string, any>): string {
  if (!order.tracking_number) return ''
  return (
    infoCard(
      'Tracking',
      `<p style="margin:0;font-size:12px;color:${TEXT_BODY};">${esc(order.carrier || 'Carrier')}</p>` +
      `<p style="margin:3px 0 0;font-size:16px;font-weight:800;color:${BRAND_DARK};letter-spacing:0.5px;">${esc(order.tracking_number)}</p>`
    )
  )
}

function nextSteps(lines: string[], accent: string): string {
  const items = lines
    .map((l) => `<span style="color:${accent};font-weight:800;">&#10022;</span>&nbsp; ${l}`)
    .join('<br/>')
  return (
    `<div style="background:${SOFT};border-radius:12px;padding:14px 18px;margin-top:16px;">` +
    `<p style="margin:0;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${TEXT_MUTED};">What happens next</p>` +
    `<p style="margin:8px 0 0;font-size:13px;line-height:2;color:${TEXT_BODY};">${items}</p>` +
    `</div>`
  )
}

function brandButton(label: string, href: string, accent: string): string {
  return (
    `<div style="padding-top:6px;">` +
    `<a href="${esc(href)}" style="display:inline-block;background:${accent};color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;padding:12px 26px;border-radius:999px;">${esc(label)}</a>` +
    `</div>`
  )
}

function brandShell(opts: {
  kicker: string
  heading: string
  intro?: string
  accent: string
  body: string
  storeInbox: string
  siteName: string
  storeAddress: string
}): string {
  const { kicker, heading, intro, accent, body, storeInbox, siteName, storeAddress } = opts
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background:#f4f4f6;font-family:Arial,Helvetica,sans-serif;color:#1f2430;">
    <div style="max-width:600px;margin:0 auto;padding:28px 16px;">
      <div style="background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid ${LINE};">
        <div style="background:${BRAND_DARK};padding:26px 28px 22px;">
          <img src="${SITE_URL}/images/mt-aura-logo.png" alt="MT AURA" width="126" style="display:block;height:auto;" />
          <p style="margin:14px 0 0;font-size:12px;color:${accent};font-weight:700;letter-spacing:2.4px;text-transform:uppercase;">${esc(kicker)}</p>
        </div>
        <div style="height:4px;background:${accent};"></div>
        <div style="padding:26px 28px 8px;">
          <p style="margin:0 0 10px;font-size:20px;font-weight:800;color:#111318;">${heading}</p>
          ${intro ? `<p style="margin:0 0 6px;font-size:14px;line-height:1.7;color:${TEXT_BODY};">${intro}</p>` : ''}
          ${body}
        </div>
        <div style="background:${SOFT};border-top:1px solid #eeeef3;padding:16px 28px 20px;">
          <p style="margin:0;font-size:11px;color:${TEXT_MUTED};line-height:1.8;">
            ${esc(siteName)} &middot; ${esc(storeAddress)}<br/>
            Questions? <a href="mailto:${esc(storeInbox)}" style="color:${ACCENT};text-decoration:none;">${esc(storeInbox)}</a>
            &nbsp;&middot;&nbsp; <a href="${SITE_URL}/track" style="color:${ACCENT};text-decoration:none;">Track your order</a><br/>
            You received this email because you placed an order on ${SITE_URL.replace('https://', '')}.
          </p>
        </div>
      </div>
    </div>
  </body>
</html>`
}

function orderBanner(order: Record<string, any>, accent: string): string {
  const chips = [fmtDate(order.created_at), PAYMENT_LABELS[order.payment_method] || order.payment_method]
    .filter(Boolean)
    .map((c) => `<span style="display:inline-block;background:#fff4ec;color:#9a3412;font-size:11px;font-weight:700;border-radius:999px;padding:4px 12px;">${esc(c)}</span>`)
    .join(' ')
  return (
    `<div style="background:#fff4ec;border:1px solid #ffe1cc;border-radius:14px;padding:16px 18px;margin:14px 0 6px;">` +
    `<p style="margin:0;font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#9a3412;">Order number</p>` +
    `<p style="margin:4px 0 0;font-size:19px;font-weight:800;color:#1f2430;letter-spacing:0.4px;">${esc(order.order_number)}</p>` +
    `<p style="margin:8px 0 0;">${chips}</p>` +
    `</div>`
  )
}

function plainTextOrder(order: Record<string, any>, items: Array<Record<string, unknown>>): string {
  const lines = [
    `Order: ${order.order_number}`,
    `Date: ${fmtDate(order.created_at)}`,
    `Status: ${order.status}`,
    `Payment: ${PAYMENT_LABELS[order.payment_method] || order.payment_method} (${order.payment_status})`,
    '',
    'Items:',
    ...(items || []).map(
      (it) =>
        `  - ${it.product_name}${it.variant_label ? ` (${it.variant_label})` : ''} x${it.quantity} — ${fmtMoney(it.subtotal)}`
    ),
    '',
    `Subtotal: ${fmtMoney(order.subtotal)}`,
    Number(order.bulk_discount) > 0 ? `Multi-buy savings: -${fmtMoney(order.bulk_discount)}` : '',
    Number(order.discount) > 0 ? `Discount: -${fmtMoney(order.discount)}` : '',
    `Shipping: ${Number(order.shipping_fee) > 0 ? fmtMoney(order.shipping_fee) : 'Free'}`,
    Number(order.tax) > 0 ? `Tax: ${fmtMoney(order.tax)}` : '',
    `Total: ${fmtMoney(order.total)}`,
    '',
    order.tracking_number
      ? `Tracking: ${order.carrier || ''} ${order.tracking_number}`.trim()
      : 'Tracking number will follow once shipped.',
    '',
    `Track online: ${SITE_URL}/track`,
  ]
  return lines.filter((l) => l !== '').join('\n')
}

/** {token} replacement for the editable owner templates (unknown tokens stay). */
function fillTokens(text: string, vars: Record<string, string>): string {
  return String(text || '').replace(/\{(\w+)\}/g, (raw, key) => {
    const value = vars[key]
    return value === undefined || value === null || String(value).trim() === '' ? raw : String(value)
  })
}

/** Default owner templates — used when the setting is missing or empty. */
const OWNER_TEMPLATES = {
  owner_order_placed: {
    subjectKey: 'owner_order_email_subject',
    bodyKey: 'owner_order_email_body',
    defaultSubject: 'New order {order_number} — {customer_full_name} ({order_total})',
    defaultBody:
      'You have a new order on MT Aura.\n\n' +
      'Order: {order_number}\n' +
      'Placed: {order_date}\n' +
      'Customer: {customer_full_name}\n' +
      'Phone: {customer_phone}\n' +
      'Email: {customer_email}\n' +
      'Payment method: {payment_method}\n' +
      'Order total: {order_total}\n' +
      'Delivery address: {shipping_address}\n\n' +
      'The full item list and totals are below. Open Admin → Orders to start processing it.',
  },
  owner_proof_submitted: {
    subjectKey: 'owner_proof_email_subject',
    bodyKey: 'owner_proof_email_body',
    defaultSubject: 'Payment proof submitted for {order_number} ({proof_amount})',
    defaultBody:
      '{customer_full_name} submitted a payment proof for order {order_number}.\n\n' +
      'Order: {order_number}\n' +
      'Customer: {customer_full_name}\n' +
      'Phone: {proof_phone}\n' +
      'Email: {customer_email}\n' +
      'Proof amount: {proof_amount}\n' +
      'Paid at: {proof_date}\n' +
      'Transaction ID: {proof_transaction}\n' +
      'Notes: {proof_notes}\n\n' +
      'Review it in Admin → Orders → order detail → Payment proofs, then verify or reject it.',
  },
}

/**
 * Owner notification email — goes TO the store inbox with the full customer
 * and order sheet. Subject + narrative come from the editable templates
 * (Super Admin → Settings, {token} filled server-side); the structured blocks
 * (items, totals, customer card) are always appended so nothing is missed.
 */
function buildOwnerEmail(
  kind: 'owner_order_placed' | 'owner_proof_submitted',
  order: Record<string, any>,
  items: Array<Record<string, unknown>>,
  proof: Record<string, any> | null,
  ctx: { settings: Record<string, string>; replyTo: string }
): { subject: string; html: string; text: string; title: string } {
  const address = (order.shipping_address || {}) as Record<string, string>
  const profile = (Array.isArray(order.customer) ? order.customer[0] : order.customer) || {}
  const fullName = String(address.full_name || profile.full_name || '').trim()
  const first = fullName.split(/\s+/)[0] || ''
  const oneLineAddress = [
    address.line1,
    address.line2,
    address.city,
    address.state,
    address.postal_code,
    address.country,
  ]
    .filter((p) => p && String(p).trim())
    .map((p) => String(p).trim())
    .join(', ')
  const method = PAYMENT_LABELS[order.payment_method] || order.payment_method || '—'
  const vars: Record<string, string> = {
    site_name: ctx.settings.site_name || 'MT Aura',
    customer_full_name: fullName,
    customer_name: first,
    customer_email: String(address.email || profile.email || '').trim(),
    customer_phone: String(address.phone || profile.phone || '').trim(),
    order_number: String(order.order_number || ''),
    order_status: String(order.status || ''),
    payment_method: method,
    order_total: fmtMoney(order.total),
    order_date: fmtDate(order.created_at),
    order_items: String((items || []).reduce((n: number, it) => n + (Number(it.quantity) || 0), 0)),
    order_items_list: (items || [])
      .map(
        (it) =>
          `${it.product_name}${it.variant_label ? ` (${it.variant_label})` : ''} × ${it.quantity} — ${fmtMoney(it.subtotal)}`
      )
      .join('\n'),
    shipping_address: oneLineAddress,
    tracking_number: String(order.tracking_number || ''),
    proof_amount: proof?.amount != null ? fmtMoney(proof.amount) : 'not stated',
    proof_date: String(proof?.payment_date || 'not stated'),
    proof_transaction: String(proof?.transaction_id || 'not stated'),
    proof_notes: String(proof?.notes || '—'),
    proof_phone: String(proof?.uploaded_phone || address.phone || ''),
    proof_status: String(proof?.status || 'pending'),
    support_email: ctx.replyTo,
  }

  const tpl = OWNER_TEMPLATES[kind]
  const subject = fillTokens(ctx.settings[tpl.subjectKey] || tpl.defaultSubject, vars)
  const bodyText = fillTokens(ctx.settings[tpl.bodyKey] || tpl.defaultBody, vars)
  const kicker = kind === 'owner_order_placed' ? 'New order received' : 'Payment proof submitted'

  const customerCard = infoCard(
    'Customer',
    `<p style="margin:0;font-size:13px;font-weight:700;color:#1f2430;">${esc(fullName || 'Guest')}</p>` +
      `<p style="margin:3px 0 0;font-size:12px;line-height:1.7;color:${TEXT_BODY};">` +
      (vars.customer_phone
        ? `Phone: <a href="tel:${esc(vars.customer_phone)}" style="color:${TEXT_BODY};text-decoration:none;">${esc(vars.customer_phone)}</a><br/>`
        : '') +
      (vars.customer_email ? `Email: ${esc(vars.customer_email)}<br/>` : '') +
      `Address: ${esc(oneLineAddress || '—')}` +
      `</p>`
  )
  const proofCard = proof
    ? infoCard(
        'Payment proof',
        `<p style="margin:0;font-size:12px;line-height:1.8;color:${TEXT_BODY};">` +
          `Amount: <b>${fmtMoney(proof.amount)}</b><br/>` +
          `Paid at: ${esc(proof.payment_date || '—')}<br/>` +
          `Transaction: ${esc(proof.transaction_id || '—')}<br/>` +
          `Notes: ${esc(proof.notes || '—')}</p>`
      )
    : ''

  const html = brandShell({
    kicker,
    heading: kind === 'owner_order_placed' ? 'You have a new order' : 'A customer submitted a payment proof',
    accent: kind === 'owner_order_placed' ? ACCENT : '#7c3aed',
    body:
      `<div style="background:#fff4ec;border:1px solid #ffe1cc;border-radius:14px;padding:14px 18px;margin:0 0 14px;">` +
      `<p style="margin:0;font-size:13px;line-height:1.9;color:#1f2430;white-space:pre-line;">${esc(bodyText)}</p></div>` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>` +
      `<td width="50%" valign="top" style="padding-right:5px;">${customerCard}</td>` +
      `<td width="50%" valign="top" style="padding-left:5px;">${
        proofCard ||
        infoCard(
          'Payment',
          `<p style="margin:0;font-size:13px;font-weight:700;color:#1f2430;">${esc(method)}</p><p style="margin:4px 0 0;font-size:12px;color:${TEXT_BODY};">Status: ${esc(order.payment_status || 'pending')}</p>`
        )
      }</td>` +
      `</tr></table>` +
      `<div style="margin-top:14px;">${itemsTable(items)}${totalsBlock(order)}</div>`,
    storeInbox: ctx.replyTo,
    siteName: ctx.settings.site_name || 'MT Aura',
    storeAddress: ctx.settings.store_address || 'Lahore, Punjab, Pakistan',
  })
  const text = `${bodyText}\n\n${plainTextOrder(order, items)}${proof ? `\n\nProof: amount ${vars.proof_amount}, paid at ${vars.proof_date}, txn ${vars.proof_transaction}` : ''}`
  return {
    subject,
    html,
    text,
    title: `Owner — ${kind === 'owner_order_placed' ? 'new order' : 'proof submitted'} ${order.order_number}`,
  }
}

/** Build the full branded email for one order moment. */
function buildOrderEmail(
  kind: string,
  order: Record<string, any>,
  items: Array<Record<string, unknown>>,
  ctx: { settings: Record<string, string>; replyTo: string }
): { subject: string; html: string; text: string; title: string } {
  const first = esc(firstName(order))
  const greeting = first ? `Hi ${first},` : 'Hello,'
  const accent = kind === 'status_cancelled' ? '#e11d48' : kind === 'status_delivered' ? '#16a34a' : ACCENT
  const settings = ctx.settings
  const num = esc(order.order_number)

  let kicker = ''
  let heading = ''
  let intro = ''
  let body = ''
  let subject = ''

  switch (kind) {
    case 'order_placed': {
      kicker = 'Order confirmed'
      heading = `Thanks for your order${first ? `, ${first}` : ''}!`
      intro = 'Your order is in our system and will be handled by our team right away. Here are the full details for your records.'
      subject = `Order ${num} confirmed — thanks for shopping MT Aura`
      body =
        orderBanner(order, accent) +
        progressTracker(order.status, accent) +
        `<div style="margin-top:14px;">${itemsTable(items)}${totalsBlock(order)}</div>` +
        infoCards(order, settings) +
        nextSteps(
          [
            order.payment_method === 'bank_transfer'
              ? 'For bank transfer: send the transfer screenshot from your order page so we can verify it fast'
              : 'Keep this email — it is your order receipt',
            'We will email you again the moment your parcel ships',
            'The tracking number will arrive straight to this inbox',
          ],
          ACCENT
        ) +
        brandButton('Track your order', `${SITE_URL}/track`, ACCENT)
      break
    }
    case 'payment_paid': {
      kicker = 'Payment confirmed'
      heading = `${greeting} payment received!`
      intro = `We have verified the payment for your order. Your parcel now moves to packing — no further action is needed from you.`
      subject = `Payment received for order ${num}`
      body =
        orderBanner(order, accent) +
        `<div style="text-align:center;margin:16px 0 6px;">` +
        `<p style="margin:0;font-size:12px;color:${TEXT_MUTED};letter-spacing:1.2px;text-transform:uppercase;font-weight:700;">Amount paid</p>` +
        `<p style="margin:4px 0 0;font-size:28px;font-weight:800;color:#16a34a;">${fmtMoney(order.total)}</p>` +
        `<p style="margin:6px 0 0;font-size:12px;color:${TEXT_BODY};">${esc(PAYMENT_LABELS[order.payment_method] || order.payment_method)}</p>` +
        `</div>` +
        progressTracker(order.status, accent) +
        nextSteps(
          [
            'Your parcel is being prepared for dispatch',
            'You will receive a shipping confirmation with a tracking number',
            'Anything on your mind? Just reply to this email',
          ],
          '#16a34a'
        )
      break
    }
    case 'payment_refunded': {
      kicker = 'Refund initiated'
      heading = `${greeting} your refund is on its way`
      intro = `We have refunded order ${num}. The amount returns to your original payment method.`
      subject = `Refund initiated for order ${num}`
      body =
        orderBanner(order, accent) +
        `<div style="text-align:center;margin:16px 0 6px;">` +
        `<p style="margin:0;font-size:12px;color:${TEXT_MUTED};letter-spacing:1.2px;text-transform:uppercase;font-weight:700;">Refund amount</p>` +
        `<p style="margin:4px 0 0;font-size:28px;font-weight:800;color:#7c3aed;">${fmtMoney(order.total)}</p>` +
        `<p style="margin:6px 0 0;font-size:12px;color:${TEXT_BODY};">Bank transfers usually clear within 3&ndash;5 business days.</p>` +
        `</div>` +
        nextSteps(
          [
            'No action needed — the refund is already in motion',
            'Questions about the refund? Reply to this email',
          ],
          '#7c3aed'
        )
      break
    }
    case 'status_confirmed': {
      kicker = 'Order confirmed'
      heading = `${greeting} your order is confirmed`
      intro = 'Great news — we confirmed your order and it is queued for packing.'
      subject = `Order ${num} confirmed`
      body =
        orderBanner(order, accent) +
        progressTracker(order.status, accent) +
        nextSteps(
          [
            'Our team prepares your items for packing',
            'You will get an email at every step until delivery',
          ],
          ACCENT
        )
      break
    }
    case 'status_processing': {
      kicker = 'In the works'
      heading = `We are packing your order`
      intro = 'Your items are being picked, checked and packed with care right now.'
      subject = `Your order ${num} is being prepared`
      body =
        orderBanner(order, accent) +
        progressTracker(order.status, accent) +
        nextSteps(
          [
            'Packing is usually finished within 1&ndash;2 business days',
            'A tracking number follows as soon as the parcel leaves us',
          ],
          ACCENT
        )
      break
    }
    case 'status_shipped': {
      kicker = 'On its way'
      heading = `${greeting} your order has shipped!`
      intro = 'Your parcel is with the courier and heading to your address. You can follow every step online.'
      subject = `Your order ${num} is on its way`
      body =
        orderBanner(order, accent) +
        progressTracker(order.status, accent) +
        (order.tracking_number ? `<div style="margin-top:14px;">${trackingCard(order)}</div>` : '') +
        nextSteps(
          [
            order.tracking_number
              ? `Copy the tracking number above to follow the parcel with ${esc(order.carrier || 'the carrier')}`
              : 'The tracking number will arrive in this inbox shortly',
            'Nobody home? The courier will call the number on the order',
          ],
          ACCENT
        ) +
        brandButton('Track your order', `${SITE_URL}/track`, ACCENT)
      break
    }
    case 'status_delivered': {
      kicker = 'Delivered'
      heading = `Delivered — enjoy your order!`
      intro = 'Your parcel has arrived. We would love to hear how everything turned out.'
      subject = `Delivered — enjoy your order ${num}`
      body =
        orderBanner(order, accent) +
        `<div style="text-align:center;margin:16px 0 4px;">` +
        `<p style="margin:0;font-size:34px;">&#127881;</p>` +
        `</div>` +
        nextSteps(
          [
            'Something not perfect? Returns are easy — reply within 7 days',
            'Tell a friend about MT Aura and get them shopping smarter too',
            'Rate your items from your account to help other shoppers',
          ],
          '#16a34a'
        ) +
        brandButton('Shop the new arrivals', `${SITE_URL}/products`, '#16a34a')
      break
    }
    case 'status_cancelled': {
      kicker = 'Order cancelled'
      heading = `Your order has been cancelled`
      intro =
        Number(order.total) > 0 && order.payment_status === 'paid'
          ? `Order ${num} was cancelled. Your payment of ${fmtMoney(order.total)} will be refunded — bank transfers usually clear within 3&ndash;5 business days.`
          : `Order ${num} was cancelled at your request and no further action is needed.`
      subject = `Order ${num} cancelled`
      body =
        orderBanner(order, accent) +
        nextSteps(
          [
            'Changed your mind? You can place a new order any time',
            'Questions about this cancellation? Reply to this email',
          ],
          '#e11d48'
        ) +
        brandButton('Back to the store', `${SITE_URL}/products`, '#e11d48')
      break
    }
    case 'tracking_added': {
      kicker = 'Tracking update'
      heading = `${greeting} here is your tracking number`
      intro = 'Your parcel is on the move — use the number below to follow it to your door.'
      subject = `Tracking number for order ${num}`
      body =
        orderBanner(order, accent) +
        `<div style="margin-top:14px;">${trackingCard(order)}</div>` +
        nextSteps(
          [
            `Follow the parcel with ${esc(order.carrier || 'the carrier')}`,
            'Delivery day: the courier calls the number on the order',
          ],
          ACCENT
        ) +
        brandButton('Track your order', `${SITE_URL}/track`, ACCENT)
      break
    }
    default:
      return { subject: '', html: '', text: '', title: '' }
  }

  const title = `Order — ${subject}`
  const html = brandShell({
    kicker,
    heading,
    intro,
    accent,
    body,
    storeInbox: ctx.replyTo,
    siteName: settings.site_name || 'MT Aura',
    storeAddress: settings.store_address || 'Lahore, Punjab, Pakistan',
  })
  const text = `${kicker.toUpperCase()}\n\n${intro.replace(/<[^>]+>/g, '')}\n\n${plainTextOrder(order, items)}\n\nMT Aura · ${settings.store_address || 'Lahore, Punjab, Pakistan'} · ${ctx.replyTo}`
  return { subject, html, text, title }
}

// ============================================================================
// Shared delivery + logging helpers
// ============================================================================

async function deliverEmail(emailPayload: Record<string, unknown>) {
  let status = 'sent'
  let errorMessage: string | null = null
  let hint: string | null = null
  let resendId: string | null = null
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      status = 'failed'
      errorMessage = data?.message || data?.error?.message || `Resend responded ${res.status}`
      hint = hintForStatus(res.status, errorMessage)
    } else {
      resendId = data?.id || null
    }
  } catch (err) {
    status = 'failed'
    errorMessage = `Network error calling Resend: ${err instanceof Error ? err.message : String(err)}`
  }
  return { status, errorMessage, hint, resendId }
}

// ============================================================================
// Transactional order emails — recipient, content and subject are resolved
// from the order itself, so callers only pass { orderNumber, kind }.
// ============================================================================

const ORDER_EMAIL_KINDS = [
  'order_placed',
  'payment_paid',
  'payment_refunded',
  'status_confirmed',
  'status_processing',
  'status_shipped',
  'status_delivered',
  'status_cancelled',
  'tracking_added',
  // Owner notifications — sent TO the store inbox with the full order sheet.
  'owner_order_placed',
  'owner_proof_submitted',
]

const SETTINGS_KEYS = [
  'site_name',
  'store_address',
  'support_phone',
  'bank_transfer_bank_name',
  'bank_transfer_account_name',
  'bank_transfer_account_number',
  'bank_transfer_iban',
  'bank_transfer_instructions',
  // Editable owner-notification templates (Super Admin → Settings).
  'owner_order_email_subject',
  'owner_order_email_body',
  'owner_proof_email_subject',
  'owner_proof_email_body',
]

async function handleOrderEmail(
  serviceClient: ReturnType<typeof createClient>,
  orderEmail: Record<string, unknown>,
  ctx: { replyTo: string; storeBcc: string }
) {
  const kind = String(orderEmail?.kind || '')
  const orderNumber = String(orderEmail?.orderNumber || '').trim()
  if (!ORDER_EMAIL_KINDS.includes(kind)) {
    return json(400, { ok: false, error: `Unknown order email kind "${kind}"` })
  }
  if (!orderNumber) return json(400, { ok: false, error: 'orderNumber is required' })

  const { data: order, error: oErr } = await serviceClient
    .from('orders')
    .select(
      'id, order_number, status, payment_status, payment_method, subtotal, shipping_fee, tax, discount, bulk_discount, promo_code, total, shipping_address, tracking_number, carrier, created_at, customer:profiles!orders_customer_id_fkey(full_name, email)'
    )
    .eq('order_number', orderNumber)
    .maybeSingle()
  if (oErr) return json(500, { ok: false, error: `Could not load the order: ${oErr.message}` })
  if (!order) return json(404, { ok: false, error: `Order ${orderNumber} was not found` })

  const address = (order.shipping_address && typeof order.shipping_address === 'object'
    ? order.shipping_address
    : {}) as Record<string, string>
  const profile = Array.isArray(order.customer) ? order.customer[0] : order.customer

  // Owner notifications go TO the store inbox; customer emails to the buyer.
  const isOwnerKind = kind === 'owner_order_placed' || kind === 'owner_proof_submitted'
  const toEmail = isOwnerKind
    ? ctx.storeBcc
    : String(address.email || profile?.email || '').trim()
  const toName = isOwnerKind
    ? 'MT Aura Store'
    : String(address.full_name || profile?.full_name || '').trim()
  if (!EMAIL_RE.test(toEmail)) {
    return json(200, {
      ok: true,
      skipped: isOwnerKind
        ? 'No store inbox configured — set Settings → Support email.'
        : 'The order has no recipient email (guest without an email).',
    })
  }

  // Simple throttle — identical sends to the same inbox within 60s are skipped.
  const cutoff = new Date(Date.now() - 60_000).toISOString()
  const { count: recent } = await serviceClient
    .from('email_log')
    .select('id', { count: 'exact', head: true })
    .eq('recipient_email', toEmail)
    .eq('template_key', `order_${kind}`)
    .gte('created_at', cutoff)
  if ((recent || 0) > 0) {
    return json(200, { ok: true, skipped: 'duplicate within 60s' })
  }

  const { data: items } = await serviceClient
    .from('order_items')
    .select('product_name, variant_label, unit_price, quantity, subtotal')
    .eq('order_id', order.id)
    .order('id')

  // Latest payment proof — only needed for the owner proof notification.
  let proof: Record<string, any> | null = null
  if (kind === 'owner_proof_submitted') {
    const { data: proofRow } = await serviceClient
      .from('payment_proofs')
      .select('payment_date, transaction_id, screenshot_path, notes, uploaded_phone, amount, status, created_at')
      .eq('order_id', order.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    proof = proofRow || null
  }

  const { data: settingRows } = await serviceClient
    .from('platform_settings')
    .select('key, value')
    .in('key', SETTINGS_KEYS)
  const settings: Record<string, string> = {}
  for (const row of settingRows || []) {
    settings[row.key] = String(
      (row.value && typeof row.value === 'object' ? (row.value as any).value : row.value) ?? ''
    ).trim()
  }

  const built = isOwnerKind
    ? buildOwnerEmail(kind as 'owner_order_placed' | 'owner_proof_submitted', order as Record<string, any>, items || [], proof, {
        settings,
        replyTo: ctx.replyTo,
      })
    : buildOrderEmail(kind, order as Record<string, any>, items || [], {
        settings,
        replyTo: ctx.replyTo,
      })
  if (!built.subject) return json(400, { ok: false, error: `Unknown order email kind "${kind}"` })

  const emailPayload: Record<string, unknown> = {
    from: FROM_EMAIL,
    to: [formatResendAddress(toEmail, toName)],
    subject: built.subject,
    html: built.html,
    text: built.text,
    reply_to: ctx.replyTo,
  }
  // BCC the store on customer emails; owner emails already GO to the store —
  // adding the BCC would deliver the same email twice to the same inbox.
  if (COPY_TO_STORE && ctx.storeBcc && toEmail.toLowerCase() !== ctx.storeBcc.toLowerCase()) {
    emailPayload.bcc = [ctx.storeBcc]
  }

  const { status, errorMessage, hint, resendId } = await deliverEmail(emailPayload)

  await serviceClient.from('email_log').insert({
    recipient_email: toEmail,
    recipient_name: toName || null,
    subject: built.subject,
    body: built.text,
    template_key: `order_${kind}`,
    template_title: built.title,
    status,
    error:
      status === 'failed'
        ? [errorMessage, hint].filter(Boolean).join(' — ')
        : resendId
          ? `resend_id:${resendId}`
          : null,
    sent_by: null,
    sender_email: 'MT Aura — automatic order email',
  })

  if (status === 'failed') return json(502, { ok: false, error: errorMessage, hint })
  return json(200, { ok: true, id: resendId, status })
}

// ============================================================================
// Entry point
// ============================================================================

Deno.serve(async (req) => {
  // ── CORS preflight — must be answered before any real request ─────────────
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })

  // ── Method & config guards ────────────────────────────────────────────────
  if (req.method !== 'POST') return json(405, { ok: false, error: 'Method not allowed' })
  if (!RESEND_API_KEY) {
    return json(500, {
      ok: false,
      error: 'RESEND_API_KEY is not configured. Add it in Supabase → Edge Functions → Secrets, then redeploy.',
    })
  }

  // ── Payload ───────────────────────────────────────────────────────────────
  let payload: Record<string, unknown>
  try {
    payload = await req.json()
  } catch {
    return json(400, { ok: false, error: 'Invalid JSON body' })
  }

  const serviceClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

  // ── Resolve the store inbox (reply-to + BCC copy) ─────────────────────────
  // Priority: explicit secrets → Super Admin → Settings support_email → default.
  const { data: supportSetting } = await serviceClient
    .from('platform_settings')
    .select('value')
    .eq('key', 'support_email')
    .maybeSingle()
  const rawSetting = supportSetting?.value
  const settingEmail = String(
    (rawSetting && typeof rawSetting === 'object' ? rawSetting.value : rawSetting) || ''
  ).trim()
  const settingEmailSafe = EMAIL_RE.test(settingEmail) ? settingEmail : ''
  const replyTo = EMAIL_REPLY_TO_ENV || settingEmailSafe || DEFAULT_STORE_EMAIL
  const storeBcc = STORE_EMAIL_ENV || settingEmailSafe || replyTo

  // ── Transactional order emails — no admin auth needed: the recipient and
  //    content come from the order itself, never from the request body. ──────
  if (payload.orderEmail && typeof payload.orderEmail === 'object') {
    return handleOrderEmail(serviceClient, payload.orderEmail as Record<string, unknown>, {
      replyTo,
      storeBcc,
    })
  }

  // ── Auth: the console caller must be a signed-in admin or super admin ─────
  const authHeader = req.headers.get('Authorization') || ''
  if (!authHeader.startsWith('Bearer ')) return json(401, { ok: false, error: 'Missing authorization' })

  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData?.user) return json(401, { ok: false, error: 'Invalid or expired session' })

  const { data: profile } = await serviceClient
    .from('profiles')
    .select('id, role, full_name, email')
    .eq('id', userData.user.id)
    .single()

  if (!profile || !['admin', 'super_admin'].includes(profile.role)) {
    return json(403, { ok: false, error: 'Only admins and super admins can send email' })
  }

  // ── Setup check: report config + domain verification status ─────────────
  // Called by the "Check Resend setup" button in the Email Center so admins
  // can see exactly why sending fails without reading function logs.
  if (payload.check === true) {
    const domainsRes = await fetch('https://api.resend.com/domains', {
      headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
    })
    const domainsData = await domainsRes.json().catch(() => ({}))
    if (!domainsRes.ok) {
      const message = domainsData?.message || domainsData?.error?.message || `Resend responded ${domainsRes.status}`
      return json(domainsRes.status === 401 ? 401 : 502, {
        ok: false,
        error: message,
        hint: hintForStatus(domainsRes.status, message),
      })
    }
    const domains: Array<Record<string, unknown>> = Array.isArray(domainsData?.data) ? domainsData.data : []
    const fromMatch = FROM_EMAIL.match(/<([^>]+)>/)
    const fromAddress = (fromMatch ? fromMatch[1] : FROM_EMAIL).trim()
    const domainName = fromAddress.split('@')[1] || ''
    const fromDomain = domains.find((d) => String(d.name || '').toLowerCase() === domainName.toLowerCase())
    return json(200, {
      ok: true,
      check: {
        from: FROM_EMAIL,
        fromDomain: domainName,
        fromDomainAdded: Boolean(fromDomain),
        fromDomainStatus: fromDomain ? String(fromDomain.status) : null,
        replyTo,
        bccStore: COPY_TO_STORE && storeBcc ? storeBcc : null,
        domains: domains.map((d) => ({ name: d.name, status: d.status })),
      },
    })
  }

  const to = String(payload.to || '').trim()
  const toName = String(payload.toName || '').trim()
  const subject = String(payload.subject || '').trim()
  const text = String(payload.text || payload.body || '').trim()
  const templateKey = payload.templateKey ? String(payload.templateKey) : null
  const templateTitle = payload.templateTitle ? String(payload.templateTitle) : null
  const html = payload.html ? String(payload.html) : textToHtml(text, subject, replyTo)

  if (!EMAIL_RE.test(to)) return json(400, { ok: false, error: 'A valid recipient email is required' })
  if (!subject) return json(400, { ok: false, error: 'Subject is required' })
  if (!text && !payload.html) return json(400, { ok: false, error: 'Email body is required' })

  // ── Send through Resend ───────────────────────────────────────────────────
  const emailPayload: Record<string, unknown> = {
    from: FROM_EMAIL,
    to: [toName ? formatResendAddress(to, toName) : to],
    subject,
    html,
    text,
    reply_to: replyTo,
  }
  if (COPY_TO_STORE && storeBcc) emailPayload.bcc = [storeBcc]

  const { status, errorMessage, hint, resendId } = await deliverEmail(emailPayload)

  // ── Log the attempt (service role bypasses RLS) ───────────────────────────
  await serviceClient.from('email_log').insert({
    recipient_email: to,
    recipient_name: toName || null,
    subject,
    body: text,
    template_key: templateKey,
    template_title: templateTitle,
    status,
    error: status === 'failed'
      ? [errorMessage, hint].filter(Boolean).join(' — ')
      : resendId
        ? `resend_id:${resendId}`
        : null,
    sent_by: profile.id,
    sender_email: profile.email || null,
  })

  if (status === 'failed') return json(502, { ok: false, error: errorMessage, hint })
  return json(200, { ok: true, id: resendId, status })
})

/** Plain text → simple responsive HTML email body. */
function textToHtml(text: string, subject: string, replyTo: string) {
  const escape = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  const paragraphs = String(text || '')
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px 0;white-space:pre-line;">${escape(p)}</p>`)
    .join('')
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background:#f6f6f7;font-family:Arial,Helvetica,sans-serif;color:#1f2430;">
    <div style="max-width:560px;margin:0 auto;padding:24px 16px;">
      <div style="background:#ffffff;border-radius:14px;padding:28px 26px;border:1px solid #e8e8ee;">
        <p style="margin:0 0 4px 0;font-size:18px;font-weight:bold;color:#111318;">${escape(subject)}</p>
        <div style="height:3px;width:48px;background:#f97316;border-radius:2px;margin:12px 0 20px 0;"></div>
        ${paragraphs}
        <p style="margin:24px 0 0 0;font-size:12px;color:#8a8f9c;border-top:1px solid #eee;padding-top:14px;">
          MT Aura · Lahore, Punjab, Pakistan · <a href="mailto:${replyTo}" style="color:#f97316;text-decoration:none;">${replyTo}</a>
        </p>
      </div>
    </div>
  </body>
</html>`
}
