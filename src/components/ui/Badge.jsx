import { cn } from '../../utils/format'

const COLORS = {
  gray: 'bg-ink-100 text-ink-600 ring-ink-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  orange: 'bg-primary-50 text-primary-700 ring-primary-200',
  yellow: 'bg-amber-50 text-amber-700 ring-amber-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  purple: 'bg-violet-50 text-violet-700 ring-violet-200',
  teal: 'bg-teal-50 text-teal-700 ring-teal-200',
}

export function Badge({ color = 'gray', className, children, dot = false }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset',
        COLORS[color] || COLORS.gray,
        className
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

/**
 * Maps a domain status (order / payment / return / ticket / product / user)
 * to a colored badge using the maps in constants.
 */
export function StatusBadge({ value, map, color, label }) {
  const entry = map?.[value]
  return (
    <Badge color={color || entry?.color || 'gray'} dot>
      {label || entry?.label || value}
    </Badge>
  )
}
