import { Link } from 'react-router-dom'
import { cn } from '../../utils/format'

/** MT Aura wordmark used in dashboards and the storefront. */
export function Logo({ light = false, to = '/' }) {
  return (
    <Link to={to} className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary-500 to-primary-700 font-display text-lg font-extrabold text-white shadow-pop">
        A
      </span>
      <span className={cn('font-display text-xl font-extrabold tracking-tight', light ? 'text-white' : 'text-ink-900')}>
        MT<span className="text-primary-500"> Aura</span>
      </span>
    </Link>
  )
}
