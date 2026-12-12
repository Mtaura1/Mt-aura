import { cn } from '../../utils/format'
import { Card } from './Card'
import { Inbox } from 'lucide-react'
import { LinkButton } from './Button'

export function Spinner({ size = 'md', className, label }) {
  const sizes = { sm: 'h-4 w-4', md: 'h-7 w-7', lg: 'h-10 w-10' }
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2', className)}>
      <span
        className={cn(
          'inline-block animate-spin rounded-full border-[3px] border-ink-200 border-t-primary-600',
          sizes[size]
        )}
      />
      {label && <span className="text-sm text-ink-400">{label}</span>}
    </div>
  )
}

export function PageLoader({ label = 'Loading…' }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
      <Spinner size="lg" />
      <p className="text-sm font-medium text-ink-400">{label}</p>
    </div>
  )
}

export function Skeleton({ className }) {
  return <div className={cn('skeleton-block', className)} />
}

export function SkeletonCard() {
  return (
    <Card className="p-5">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-3 h-8 w-32" />
      <Skeleton className="mt-3 h-3 w-20" />
    </Card>
  )
}

/**
 * Friendly empty state with icon, message and optional action.
 * Works for lists, tables, search results and error fallbacks.
 */
export function EmptyState({ icon: Icon = Inbox, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-ink-100">
        <Icon className="h-8 w-8 text-ink-400" />
      </span>
      <h3 className="font-display text-lg font-bold text-ink-800">{title || 'Nothing here yet'}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm text-ink-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

