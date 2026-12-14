/** Formatting helpers used across the app. */

export function cn(...classes) {
  return classes.filter(Boolean).join(' ')
}

/** Store currency — everything in the marketplace is priced in Pakistani Rupees. */
export const STORE_CURRENCY = 'PKR'

export function formatPrice(value, currency = STORE_CURRENCY) {
  const num = Number(value)
  if (Number.isNaN(num)) return 'Rs 0'
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num)
}

export function formatNumber(value) {
  const num = Number(value) || 0
  return new Intl.NumberFormat('en-US').format(num)
}

export function formatCompact(value) {
  const num = Number(value) || 0
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(num)
}

export function formatDate(dateString) {
  if (!dateString) return '—'
  const d = new Date(dateString)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatDateTime(dateString) {
  if (!dateString) return '—'
  const d = new Date(dateString)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function timeAgo(dateString) {
  if (!dateString) return ''
  const seconds = Math.floor((Date.now() - new Date(dateString).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo ago`
  return `${Math.floor(months / 12)}y ago`
}

export function truncate(text, length = 60) {
  if (!text) return ''
  return text.length > length ? `${text.slice(0, length)}…` : text
}

export function slugify(text) {
  return (text || '')
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export function discountPercent(price, comparePrice) {
  const p = Number(price)
  const c = Number(comparePrice)
  if (!c || c <= p) return 0
  return Math.round(((c - p) / c) * 100)
}

export function initials(name) {
  if (!name) return 'U'
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('')
}

// Order numbers are now assigned by the database trigger as
// PO-MT-<4-digit serial>-<3 random digits>-<member last 4> (see
// database/member_order_product_ids.sql) — no client-side generator needed.

/** Shared alphabet for item codes (no 0/O, 1/I/L — avoids read-back confusion). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/**
 * 9-character random item code (letters + numbers), e.g. "K7M2XQ94RD".
 * The product form pre-fills this; the database also auto-generates one
 * when a product is created without a code.
 */
export function generateProductCode() {
  let out = ''
  for (let i = 0; i < 9; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  }
  return out
}

export function generateSKU(name) {
  const base = (name || 'PRD').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'PRD'
  return `${base}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`
}

/**
 * Human-readable variant label from a product_variants row
 * (or from an order_items variant_label snapshot passthrough).
 * e.g. { color: 'Black', size: 'L' } → "Color: Black · Size: L"
 */
export function formatVariantLabel(variant) {
  if (!variant || typeof variant !== 'object') return ''
  const parts = [
    variant.color && `Color: ${variant.color}`,
    variant.size && `Size: ${variant.size}`,
    variant.material && `Material: ${variant.material}`,
  ].filter(Boolean)
  return parts.join(' · ')
}

/** Common color swatches for the variant picker (hex by lowercase name). */
export const COLOR_SWATCHES = {
  black: '#111827',
  white: '#ffffff',
  ivory: '#fffff0',
  grey: '#9ca3af',
  gray: '#9ca3af',
  silver: '#c0c0c0',
  red: '#dc2626',
  maroon: '#7f1d1d',
  pink: '#ec4899',
  rose: '#f43f5e',
  orange: '#f97316',
  rust: '#b7410e',
  yellow: '#eab308',
  gold: '#d4af37',
  mustard: '#c49a2c',
  green: '#16a34a',
  olive: '#6b7280',
  emerald: '#059669',
  mint: '#6ee7b7',
  teal: '#0d9488',
  sky: '#0ea5e9',
  blue: '#2563eb',
  navy: '#1e3a8a',
  tealish: '#14b8a6',
  purple: '#7c3aed',
  lavender: '#c4b5fd',
  brown: '#92400e',
  tan: '#d2b48c',
  beige: '#e5d5b0',
  cream: '#fff8e7',
  khaki: '#bda15d',
}

export function colorSwatch(name) {
  return COLOR_SWATCHES[String(name || '').trim().toLowerCase()] || null
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

export function fileSizeLabel(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/* ── Multi-buy (bulk) pricing ─────────────────────────────────────────────
 * A product can carry discount tiers, e.g.
 *   [{ min_qty: 2, discount_type: 'percent', discount_value: 10 },
 *    { min_qty: 3, discount_type: 'amount',  discount_value: 150 }]
 * The highest tier whose min_qty ≤ quantity wins:
 *   percent → that % off the line total
 *   amount  → a flat amount off the line total
 * These helpers mirror the SQL rule in
 * database/product_video_bulk_pricing.sql · bulk_line_total() exactly, so
 * the storefront preview always matches what checkout charges.
 * ──────────────────────────────────────────────────────────────────────── */

/** The tier that applies to this quantity (or null when none does). */
export function bulkTierFor(quantity, tiers) {
  const q = Math.max(1, Math.floor(Number(quantity) || 0))
  let best = null
  let bestMin = 0
  for (const t of Array.isArray(tiers) ? tiers : []) {
    const min = Math.floor(Number(t?.min_qty) || 0)
    const val = Number(t?.discount_value) || 0
    const type = t?.discount_type
    if (min >= 2 && min <= q && val > 0 && (type === 'percent' || type === 'amount')) {
      if (!best || min > bestMin) {
        best = t
        bestMin = min
      }
    }
  }
  return best
}

/** Line total after the best multi-buy discount (2-decimal, never negative). */
export function bulkLineTotal(unitPrice, quantity, tiers) {
  const unit = Number(unitPrice) || 0
  const qty = Math.max(1, Math.floor(Number(quantity) || 1))
  const gross = unit * qty
  const tier = bulkTierFor(qty, tiers)
  if (!tier) return Math.round(gross * 100) / 100
  const discount =
    tier.discount_type === 'percent'
      ? (gross * Math.min(Number(tier.discount_value), 100)) / 100
      : Math.min(Number(tier.discount_value), gross)
  return Math.round(Math.max(gross - discount, 0) * 100) / 100
}

/** Amount saved on a line thanks to a multi-buy tier (0 when none applies). */
export function bulkDiscountAmount(unitPrice, quantity, tiers) {
  const unit = Number(unitPrice) || 0
  const qty = Math.max(1, Math.floor(Number(quantity) || 1))
  const gross = Math.round(unit * qty * 100) / 100
  return Math.max(Math.round((gross - bulkLineTotal(unit, qty, tiers)) * 100) / 100, 0)
}

/** The next tier above the current quantity — for "add N more to save" hints. */
export function bulkNextTier(quantity, tiers) {
  const q = Math.max(1, Math.floor(Number(quantity) || 0))
  let best = null
  for (const t of Array.isArray(tiers) ? tiers : []) {
    const min = Math.floor(Number(t?.min_qty) || 0)
    const val = Number(t?.discount_value) || 0
    const type = t?.discount_type
    if (min >= 2 && min > q && val > 0 && (type === 'percent' || type === 'amount')) {
      if (!best || min < Math.floor(Number(best.min_qty) || 0)) best = t
    }
  }
  return best
}

/** "Buy 2+ — save 10%" style label for a tier. */
export function bulkTierLabel(tier) {
  if (!tier) return ''
  const min = Math.floor(Number(tier.min_qty) || 0)
  const val = Number(tier.discount_value) || 0
  if (!min || min < 2 || !val) return ''
  return tier.discount_type === 'percent'
    ? `Buy ${min}+ — save ${val}%`
    : `Buy ${min}+ — save ${formatPrice(val)}`
}
