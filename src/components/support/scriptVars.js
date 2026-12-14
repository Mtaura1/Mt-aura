/**
 * Script-template engine for the support chat power pack.
 * Scripts store `{variable}` tokens; this module fills them from the live
 * conversation context and scores scripts against what the customer wrote so
 * the inbox can auto-suggest the right reply.
 */

/** Variables available inside script bodies. Keys must be filled per ticket. */
export const SCRIPT_VARIABLES = [
  { key: 'customer_name', label: 'Customer name', example: 'Ayesha' },
  { key: 'order_number', label: 'Order number', example: 'PO-MT-0001-567-4321' },
  { key: 'amount', label: 'Amount (PKR)', example: 'Rs 4,999' },
  { key: 'coupon_code', label: 'Coupon code', example: 'AURA-X7K2PQ' },
  { key: 'tracking_number', label: 'Tracking number', example: 'TCS-9938421' },
  { key: 'ticket_subject', label: 'Ticket subject', example: 'Order arrived damaged' },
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

/** Build the default variable values for a ticket + its linked order. */
export function buildScriptVars({ ticket, order, extra = {} } = {}) {
  const fullName = ticket?.user?.full_name || ''
  return {
    customer_name: fullName ? fullName.split(' ')[0] : fullName || 'there',
    order_number: order?.order_number || ticket?.order?.order_number || '',
    tracking_number: order?.tracking_number || ticket?.order?.tracking_number || '',
    ticket_subject: ticket?.subject || '',
    amount: extra.amount || '',
    coupon_code: extra.coupon_code || '',
    ...extra,
  }
}
