import { ORDER_STATUS_MAP, PAYMENT_METHOD_MAP, STORE_ADDRESS, SUPPORT_EMAIL, SUPPORT_PHONE } from '../../constants'
import { formatPrice } from '../../utils/format'

/**
 * Email Center variables — the same `{token}` engine as the support chat
 * scripts (buildScriptVars / fillScriptVars). The dashboard autofills these
 * from live order and customer data before sending.
 */

export const EMAIL_VARIABLES = [
  { key: 'customer_name', label: 'Customer first name', example: 'Ayesha' },
  { key: 'customer_full_name', label: 'Customer full name', example: 'Ayesha Khan' },
  { key: 'customer_email', label: 'Customer email', example: 'ayesha@gmail.com' },
  { key: 'customer_phone', label: 'Customer phone', example: '0321 4567890' },
  { key: 'order_number', label: 'Order number', example: 'PO-MT-0001-567-4321' },
  { key: 'order_total', label: 'Order total', example: 'Rs 4,999' },
  { key: 'order_status', label: 'Order status', example: 'Shipped' },
  { key: 'order_items', label: 'Item count', example: '2' },
  { key: 'order_date', label: 'Order placed date', example: '12 Dec 2026' },
  { key: 'payment_method', label: 'Payment method', example: 'Cash on delivery' },
  { key: 'tracking_number', label: 'Tracking number', example: 'TCS-9938421' },
  { key: 'tracking_carrier', label: 'Courier name', example: 'TCS' },
  { key: 'amount', label: 'Payment / refund amount', example: 'Rs 4,999' },
  { key: 'refund_amount', label: 'Refund amount', example: 'Rs 1,500' },
  { key: 'coupon_code', label: 'Coupon code', example: 'AURA-X7K2PQ' },
  { key: 'coupon_value', label: 'Coupon value', example: 'Rs 500' },
  { key: 'coupon_expiry', label: 'Coupon / return expiry date', example: '26 Dec 2026' },
  { key: 'ticket_id', label: 'Support ticket ID', example: 'SUP-2481' },
  { key: 'ticket_subject', label: 'Support ticket subject', example: 'Order arrived damaged' },
  { key: 'agent_name', label: 'Your (agent) name', example: 'Bilal' },
  { key: 'site_name', label: 'Store name', example: 'MT Aura' },
  { key: 'store_address', label: 'Store address', example: STORE_ADDRESS },
  { key: 'support_email', label: 'Support email', example: SUPPORT_EMAIL },
  { key: 'support_phone', label: 'Support / WhatsApp phone', example: SUPPORT_PHONE },
  { key: 'today', label: "Today's date", example: '15 Dec 2026' },
]

export const EMAIL_VAR_KEYS = EMAIL_VARIABLES.map((v) => v.key)

const fmtDate = (value) => {
  if (!value) return ''
  try {
    return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  } catch {
    return ''
  }
}

/**
 * Build the token values for an email from a customer profile and (optionally)
 * an order. Mirrors buildScriptVars from the support chat so templates behave
 * identically in both tools. Empty values are dropped so unfilled tokens stay
 * visible in the composer instead of silently disappearing.
 */
export function buildEmailVars({ customer, order, extra = {} } = {}) {
  const fullName = customer?.full_name || ''
  const shipPhone = order?.shipping_address?.phone || customer?.phone || ''
  const payment = Array.isArray(order?.payment) ? order.payment[0] : order?.payment
  const itemsCount = Array.isArray(order?.items)
    ? order.items.reduce((n, it) => n + (Number(it.quantity) || 0), 0)
    : undefined

  const derived = {
    site_name: 'MT Aura',
    today: fmtDate(new Date().toISOString()),

    customer_full_name: fullName,
    customer_name: fullName ? fullName.split(' ')[0] : '',
    customer_email: customer?.email || '',
    customer_phone: shipPhone,

    order_number: order?.order_number || '',
    order_total: order?.total != null ? formatPrice(order.total) : '',
    order_status: order?.status ? ORDER_STATUS_MAP[order.status]?.label || order.status : '',
    order_items: itemsCount != null ? String(itemsCount) : '',
    order_date: fmtDate(order?.created_at),
    payment_method: payment?.method
      ? PAYMENT_METHOD_MAP[payment.method] || payment.method
      : order?.payment_method
        ? PAYMENT_METHOD_MAP[order.payment_method] || order.payment_method
        : '',
    tracking_number: order?.tracking_number || '',
    tracking_carrier: order?.carrier || '',

    refund_amount: extra.refund_amount || '',
    amount: extra.amount || extra.refund_amount || (order?.total != null ? formatPrice(order.total) : ''),
    coupon_code: extra.coupon_code || '',
    coupon_value: extra.coupon_value || '',
    coupon_expiry: extra.coupon_expiry || '',

    ticket_id: extra.ticket_id || '',
    ticket_subject: extra.ticket_subject || '',

    agent_name: extra.agent_name || '',
    store_address: STORE_ADDRESS,
    support_email: SUPPORT_EMAIL,
    support_phone: SUPPORT_PHONE,
  }

  return Object.fromEntries(Object.entries(derived).filter(([, v]) => v !== '' && v !== null && v !== undefined))
}

/** Replace `{token}`s with values; unknown/empty tokens stay in place. */
export function fillEmailVars(text, vars = {}) {
  return String(text || '').replace(/\{(\w+)\}/g, (raw, key) => {
    const value = vars[key]
    if (value === undefined || value === null || String(value).trim() === '') return raw
    return String(value)
  })
}
