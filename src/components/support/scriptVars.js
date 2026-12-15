import { formatPrice } from '../../utils/format'
import { ORDER_STATUS_MAP, PAYMENT_METHOD_MAP } from '../../constants'

/**
 * Script-template engine for the support chat power pack.
 * Scripts store `{variable}` tokens; this module fills them from the live
 * conversation context (ticket + linked order + payment + just-issued
 * coupon/refund) and scores scripts against what the customer wrote so the
 * inbox can auto-suggest the right reply.
 */

/** Variables available inside script bodies. All fill automatically. */
export const SCRIPT_VARIABLES = [
  { key: 'customer_name', label: 'Customer first name', example: 'Ayesha' },
  { key: 'customer_full_name', label: 'Customer full name', example: 'Ayesha Khan' },
  { key: 'customer_email', label: 'Customer email', example: 'ayesha@gmail.com' },
  { key: 'customer_phone', label: 'Customer phone', example: '0321 4567890' },
  { key: 'agent_name', label: 'Your (agent) name', example: 'Bilal' },
  { key: 'site_name', label: 'Store name', example: 'MT Aura' },
  { key: 'order_number', label: 'Order number', example: 'PO-MT-0001-567-4321' },
  { key: 'order_total', label: 'Order total', example: 'Rs 4,999' },
  { key: 'order_status', label: 'Order status', example: 'Shipped' },
  { key: 'order_items', label: 'Item count', example: '2' },
  { key: 'order_date', label: 'Order placed date', example: '12 Dec 2026' },
  { key: 'payment_method', label: 'Payment method', example: 'Cash on delivery' },
  { key: 'tracking_number', label: 'Tracking number', example: 'TCS-9938421' },
  { key: 'tracking_carrier', label: 'Courier name', example: 'TCS' },
  { key: 'ticket_subject', label: 'Ticket subject', example: 'Order arrived damaged' },
  { key: 'amount', label: 'Refund / order amount', example: 'Rs 4,999' },
  { key: 'refund_amount', label: 'Refund amount', example: 'Rs 1,500' },
  { key: 'coupon_code', label: 'Coupon code', example: 'AURA-X7K2PQ' },
  { key: 'coupon_value', label: 'Coupon value', example: 'Rs 500' },
  { key: 'coupon_expiry', label: 'Coupon expiry date', example: '26 Dec 2026' },
  { key: 'today', label: "Today's date", example: '15 Dec 2026' },
]

/**
 * Replace `{token}` placeholders with real values. Unknown / empty tokens are
 * left in place so the agent notices and fills them manually before sending.
 */
export function fillScriptVars(body, vars = {}) {
  return String(body || '').replace(/\{(\w+)\}/g, (raw, key) => {
    const value = vars[key]
    if (value === undefined || value === null || String(value).trim() === '') return raw
    return String(value)
  })
}

/** Collect which `{token}`s a script body uses. */
export function varsInBody(body) {
  const found = new Set()
  String(body || '').replace(/\{(\w+)\}/g, (_, key) => {
    found.add(key)
    return _
  })
  return [...found]
}

/**
 * Score a script against the conversation context (subject + what the customer
 * wrote). Longer keyword hits weigh more; >= 2 means "worth suggesting".
 */
export function matchScriptScore(script, contextText) {
  const text = String(contextText || '').toLowerCase()
  if (!text) return 0
  let score = 0
  for (const kw of script.trigger_keywords || []) {
    const k = String(kw).toLowerCase().trim()
    if (!k) continue
    if (text.includes(k)) score += k.length >= 6 ? 3 : 2
  }
  return score
}

const fmtDate = (value) => {
  if (!value) return ''
  try {
    return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  } catch {
    return ''
  }
}

/**
 * Build the variable values for a ticket + its linked order. Everything is
 * derived from the LIVE data: when the order status changes or a coupon/refund
 * is issued mid-conversation, the very same script fills with fresh values.
 *
 * `extra` wins over the derived values (used to inject the coupon code the
 * agent just issued or the refund amount from the refund dialog).
 */
export function buildScriptVars({ ticket, order, agent, extra = {} } = {}) {
  const user = ticket?.user || {}
  const fullName = user.full_name || ''
  const shipPhone = order?.shipping_address?.phone || ''
  const payment = Array.isArray(order?.payment) ? order.payment[0] : order?.payment
  const itemsCount = Array.isArray(order?.items)
    ? order.items.reduce((n, it) => n + (Number(it.quantity) || 0), 0)
    : undefined
  const coupon = extra._coupon || null

  const derived = {
    site_name: 'MT Aura',
    today: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    agent_name: agent?.full_name || '',

    customer_full_name: fullName,
    customer_name: fullName ? fullName.split(' ')[0] : fullName || '',
    customer_email: user.email || '',
    customer_phone: order?.customer?.phone || shipPhone || user.phone || '',

    ticket_subject: ticket?.subject || '',

    order_number: order?.order_number || ticket?.order?.order_number || '',
    order_total: order?.total != null ? formatPrice(order.total) : '',
    order_status: order?.status ? ORDER_STATUS_MAP[order.status]?.label || order.status : '',
    order_items: itemsCount != null ? String(itemsCount) : '',
    order_date: fmtDate(order?.created_at),
    payment_method: payment?.method
      ? PAYMENT_METHOD_MAP[payment.method] || payment.method
      : order?.payment_method
        ? PAYMENT_METHOD_MAP[order.payment_method] || order.payment_method
        : '',
    tracking_number: order?.tracking_number || ticket?.order?.tracking_number || '',
    tracking_carrier: order?.carrier || ticket?.order?.carrier || '',

    refund_amount: extra.refund_amount || '',
    coupon_code: extra.coupon_code || (coupon?.code || ''),
    coupon_value: coupon
      ? coupon.discount_type === 'percentage'
        ? `${coupon.discount_value}% off`
        : formatPrice(coupon.discount_value)
      : '',
    coupon_expiry: fmtDate(coupon?.expires_at || coupon?.expires),
  }

  // `amount` falls back to the refund amount, then the order total.
  derived.amount = extra.amount || derived.refund_amount || derived.order_total || ''

  // Drop empty strings so fillScriptVars only fills what we actually know.
  const vars = Object.fromEntries(Object.entries(derived).filter(([, v]) => v !== '' && v !== null))
  return { ...vars, ...extra, _coupon: undefined }
}
