import { cn } from '../../utils/format'
import { Skeleton } from './Feedback'
import { EmptyState } from './Feedback'

/**
 * Responsive data table used across all dashboards.
 * columns: [{ key, label, render(row), className, align }]
 */
export function DataTable({
  columns = [],
  data = [],
  loading = false,
  emptyTitle,
  emptyDescription,
  emptyAction,
  rowKey = 'id',
  onRowClick,
  className,
}) {
  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-ink-100 bg-ink-50/70">
            {columns.map((col) => (
              <th
                key={col.key}
                className={cn(
                  'whitespace-nowrap px-4 py-3 text-xs font-bold uppercase tracking-wide text-ink-500',
                  col.align === 'right' && 'text-right',
                  col.align === 'center' && 'text-center',
                  col.className
                )}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading &&
            Array.from({ length: 5 }).map((_, i) => (
              <tr key={`skeleton-${i}`} className="border-b border-ink-50">
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3.5">
                    <Skeleton className="h-4 w-full max-w-[160px]" />
                  </td>
                ))}
              </tr>
            ))}
          {!loading &&
            data.map((row, index) => (
              <tr
                key={row[rowKey] ?? index}
                onClick={() => onRowClick?.(row)}
                className={cn(
                  'border-b border-ink-50 transition-colors last:border-0 hover:bg-ink-50/60',
                  onRowClick && 'cursor-pointer'
                )}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'px-4 py-3.5 text-ink-700',
                      col.align === 'right' && 'text-right',
                      col.align === 'center' && 'text-center',
                      col.className
                    )}
                  >
                    {col.render ? col.render(row, index) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
      {!loading && data.length === 0 && (
        <EmptyState
          title={emptyTitle || 'No records found'}
          description={emptyDescription}
          action={emptyAction}
        />
      )}
    </div>
  )
}
