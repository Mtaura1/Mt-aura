import { useEffect, useMemo, useState } from 'react'

/**
 * Ticking countdown to a future ISO timestamp.
 * Returns { d, h, m, s } while the target is in the future, null when there
 * is no target or it has already passed. Shared by the Aura Drops homepage
 * stage and the flash-sale landing page.
 */
export function useCountdown(targetIso) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!targetIso) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [targetIso])
  return useMemo(() => {
    if (!targetIso) return null
    const ms = new Date(targetIso).getTime() - now
    if (Number.isNaN(ms) || ms <= 0) return null
    const total = Math.floor(ms / 1000)
    return {
      d: Math.floor(total / 86400),
      h: Math.floor((total % 86400) / 3600),
      m: Math.floor((total % 3600) / 60),
      s: total % 60,
    }
  }, [targetIso, now])
}

/** Soonest future "ends at" across a list of flash-sale rows. */
export function soonestEnding(sales = []) {
  const times = sales
    .map((s) => (s.ends_at ? new Date(s.ends_at).getTime() : null))
    .filter((t) => t && t > Date.now())
  return times.length ? Math.min(...times) : null
}
