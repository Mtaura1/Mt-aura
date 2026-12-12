import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../utils/format'

export function Tabs({ tabs = [], active, onChange, className, accent = 'primary' }) {
  const accentCls =
    accent === 'primary'
      ? 'border-primary-600 text-primary-700'
      : accent === 'admin'
      ? 'border-admin text-admin'
      : accent === 'super'
      ? 'border-super text-super'
      : accent === 'customer'
      ? 'border-customer text-customer'
      : 'border-primary-600 text-primary-700'
  return (
    <div className={cn('flex gap-1 overflow-x-auto border-b border-ink-100', className)}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          onClick={() => onChange?.(tab.key)}
          className={cn(
            'relative whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
            active === tab.key
              ? accentCls
              : 'border-transparent text-ink-500 hover:border-ink-200 hover:text-ink-800'
          )}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className="ml-1.5 rounded-full bg-ink-100 px-1.5 py-0.5 text-xs text-ink-500">{tab.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}

export function Pagination({ page, pages, total, onChange, className, itemLabel = 'results' }) {
  if (!pages || pages <= 1) {
    return total !== undefined ? (
      <p className={cn('py-3 text-center text-sm text-ink-400', className)}>
        {total} {itemLabel}
      </p>
    ) : null
  }
  const windowStart = Math.max(1, Math.min(page - 2, pages - 4))
  const windowPages = Array.from({ length: Math.min(5, pages) }, (_, i) => windowStart + i)
  return (
    <div className={cn('flex flex-col items-center justify-between gap-3 py-3 sm:flex-row', className)}>
      {total !== undefined && (
        <p className="text-sm text-ink-400">
          Page <span className="font-semibold text-ink-700">{page}</span> of {pages} · {total} {itemLabel}
        </p>
      )}
      <div className="flex items-center gap-1">
        <button
          onClick={() => onChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink-200 text-ink-600 transition-colors hover:border-primary-400 hover:text-primary-600 disabled:opacity-40"
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        {windowPages.map((p) => (
          <button
            key={p}
            onClick={() => onChange(p)}
            className={cn(
              'h-9 w-9 rounded-lg text-sm font-semibold transition-colors',
              p === page
                ? 'bg-primary-600 text-white shadow-sm'
                : 'border border-ink-200 text-ink-600 hover:border-primary-400 hover:text-primary-600'
            )}
          >
            {p}
          </button>
        ))}
        <button
          onClick={() => onChange(Math.min(pages, page + 1))}
          disabled={page >= pages}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink-200 text-ink-600 transition-colors hover:border-primary-400 hover:text-primary-600 disabled:opacity-40"
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
