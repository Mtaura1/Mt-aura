import { cn } from '../../utils/format'

export function Card({ className, children, hover = false, ...props }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-ink-100 bg-white shadow-soft',
        hover && 'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, action, className }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 border-b border-ink-100 px-5 py-4', className)}>
      <div>
        <h3 className="text-base font-bold text-ink-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-sm text-ink-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

const ACCENTS = {
  orange: 'bg-primary-50 text-primary-600',
  blue: 'bg-sky-50 text-sky-600',
  green: 'bg-emerald-50 text-emerald-600',
  purple: 'bg-violet-50 text-violet-600',
  red: 'bg-red-50 text-red-600',
  teal: 'bg-teal-50 text-teal-600',
  indigo: 'bg-indigo-50 text-indigo-600',
  amber: 'bg-amber-50 text-amber-600',
}

/** Dashboard KPI card */
export function StatCard({ title, value, icon: Icon, accent = 'orange', delta, deltaTone = 'up', loading, sub }) {
  if (loading) {
    return (
      <Card className="p-5">
        <div className="skeleton-block h-4 w-24" />
        <div className="skeleton-block mt-3 h-8 w-32" />
        <div className="skeleton-block mt-3 h-3 w-20" />
      </Card>
    )
  }
  return (
    <Card className="p-5 transition-shadow hover:shadow-card" hover>
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink-500">{title}</p>
          <p className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-ink-900">{value}</p>
          {(delta !== undefined || sub) && (
            <p className="mt-1.5 flex items-center gap-1 text-xs">
              {delta !== undefined && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 font-semibold',
                    deltaTone === 'up' ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
                  )}
                >
                  {deltaTone === 'up' ? '+' : ''}
                  {delta}
                </span>
              )}
              {sub && <span className="text-ink-400">{sub}</span>}
            </p>
          )}
        </div>
        {Icon && (
          <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', ACCENTS[accent] || ACCENTS.orange)}>
            <Icon className="h-5 w-5" />
          </span>
        )}
      </div>
    </Card>
  )
}

/** Consistent page heading used by every dashboard page */
export function PageHeader({ title, description, actions, breadcrumb }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        {breadcrumb}
        <h1 className="font-display text-xl font-extrabold tracking-tight text-ink-900 sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
