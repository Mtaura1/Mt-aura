import { Link } from 'react-router-dom'
import { cn } from '../../utils/format'

/**
 * MT Aura brand emblem — used across the storefront, dashboards and auth pages.
 * The transparent emblem reads well on both light and dark surfaces, so the
 * `light` prop no longer needs to swap artwork; it is kept for API compatibility.
 * Pass `className` (e.g. "h-14") to override the default height.
 */
export function Logo({ light = false, to = '/', className = '' }) {
  return (
    <Link
      to={to}
      aria-label="MT Aura — Premium Store, back to home"
      className="inline-flex shrink-0 items-center"
    >
      <img
        src="/images/mt-aura-logo.png"
        alt="MT Aura — Premium Store"
        width={800}
        height={449}
        draggable="false"
        className={cn('h-11 w-auto select-none object-contain', light && 'h-12', className)}
      />
    </Link>
  )
}
