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

export function generateOrderNumber() {
  const stamp = Date.now().toString(36).toUpperCase()
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase()
  return `MTA-${stamp}-${rand}`
}

export function generateSKU(name) {
  const base = (name || 'PRD').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'PRD'
  return `${base}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`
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
