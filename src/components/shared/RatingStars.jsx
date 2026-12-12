import { Star } from 'lucide-react'
import { cn } from '../../utils/format'

/**
 * Star rating display; make interactive by passing onChange.
 */
export function RatingStars({ value = 0, count, size = 'sm', showValue = false, onChange, className }) {
  const sizes = { xs: 'h-3 w-3', sm: 'h-3.5 w-3.5', md: 'h-4 w-4', lg: 'h-5 w-5' }
  const rounded = Math.round(value * 2) / 2
  const interactive = typeof onChange === 'function'
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = rounded >= star
          const half = !filled && rounded >= star - 0.5
          const StarEl = (
            <Star
              key={star}
              className={cn(
                sizes[size],
                (filled || half) ? 'fill-amber-400 text-amber-400' : 'fill-ink-200 text-ink-200',
                interactive && 'cursor-pointer transition-transform hover:scale-110'
              )}
              strokeWidth={1.5}
            />
          )
          if (interactive) {
            return (
              <button key={star} type="button" onClick={() => onChange(star)} aria-label={`Rate ${star} stars`}>
                {StarEl}
              </button>
            )
          }
          return StarEl
        })}
      </div>
      {showValue && (
        <span className="text-xs font-semibold text-ink-600">
          {value > 0 ? value.toFixed(1) : 'New'}
        </span>
      )}
      {count !== undefined && <span className="text-xs text-ink-400">({count})</span>}
    </div>
  )
}
