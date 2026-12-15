import { useEffect, useState } from 'react'
import { marketService } from '../services/marketService'

// Module-level cache — one request per browser session, shared by every
// page that needs the storefront settings (announcement bar, shipping
// threshold, currency…).
let cache = null
let pending = null

function load() {
  if (!pending) {
    pending = marketService
      .getSiteSettings()
      .then(({ data }) => {
        cache = data || {}
        return cache
      })
      .catch(() => {
        cache = {}
        return cache
      })
  }
  return pending
}

/**
 * Storefront settings from platform_settings (announcement text, shipping
 * fee, free-shipping threshold, …). Returns null until the first load
 * resolves, so callers can render safe defaults without flicker.
 */
export function useSiteSettings() {
  const [settings, setSettings] = useState(cache)
  useEffect(() => {
    let alive = true
    load().then((s) => {
      if (alive) setSettings(s)
    })
    return () => {
      alive = false
    }
  }, [])
  return settings
}

/** "Rs 3,000" from a numeric amount; '' when the amount is unusable. */
export function formatMoneyShort(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return ''
  return `Rs ${n.toLocaleString('en-US')}`
}

/**
 * The free-shipping threshold formatted for customer-facing copy.
 * Falls back to the store's default label when the setting is missing/zero.
 */
export function freeShippingLabel(settings) {
  return formatMoneyShort(settings?.free_shipping_threshold) || 'Rs 5,000'
}
