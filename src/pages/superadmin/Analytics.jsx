import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  CircleDollarSign,
  Gauge,
  Package,
  Receipt,
  RefreshCw,
  ShoppingBag,
  UserPlus,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  SkeletonCard,
  StatCard,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { ORDER_STATUSES, PAYMENT_METHOD_MAP } from '../../constants'
import { cn, formatNumber, formatPrice } from '../../utils/format'
import { useToast } from '../../context/ToastContext'

const WINDOWS = [7, 30, 90]

const STATUS_BAR_COLORS = {
  pending: 'bg-amber-400',
  confirmed: 'bg-sky-400',
  processing: 'bg-indigo-400',
  shipped: 'bg-violet-400',
  delivered: 'bg-emerald-400',
  cancelled: 'bg-red-400',
}

function shortDate(day) {
  const d = new Date(`${day}T00:00:00`)
  if (Number.isNaN(d.getTime())) return day
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Vertical CSS bar chart with violet gradient bars + sparse date labels */
function RevenueTrendChart({ series, heightClass = 'h-48' }) {
  const max = Math.max(...series.map((d) => Number(d.revenue || 0)), 1)
  const labelEvery = Math.max(1, Math.ceil(series.length / 8))
  return (
    <div>
      <div className={cn('flex items-end gap-[3px]', heightClass)}>
        {series.map((d) => (
          <div
            key={d.date}
            className="group relative flex h-full min-w-0 flex-1 cursor-default items-end"
            title={`${shortDate(d.date)} — ${formatPrice(d.revenue)}`}
          >
            <div
              className="w-full rounded-t-md bg-gradient-to-t from-super-dark/80 via-super to-super-light transition-all duration-300 group-hover:opacity-75"
              style={{ height: `${Math.max(3, (Number(d.revenue || 0) / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-[3px]">
        {series.map((d, i) => (
          <div key={d.date} className="min-w-0 flex-1 truncate text-center text-[10px] font-semibold text-ink-400">
            {i % labelEvery === 0 ? shortDate(d.date) : ''}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Horizontal bars — label, proportional violet bar, value on the right */
function HBarList({ rows, emptyIcon, emptyTitle, emptyDescription }) {
  const max = Math.max(...rows.map((r) => Number(r.value || 0)), 1)
  if (!rows.length) {
    return (
      <EmptyState
        icon={emptyIcon}
        title={emptyTitle}
        description={emptyDescription}
        className="py-10"
      />
    )
  }
  return (
    <div className="space-y-3.5">
      {rows.map((r) => (
        <div key={r.key} className="flex items-center gap-3">
          <p className="w-28 shrink-0 truncate text-sm font-semibold text-ink-700" title={r.label}>
            {r.label}
          </p>
          <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-super-softer">
            <div
              className="h-2.5 rounded-full bg-gradient-to-r from-super-dark to-super transition-all duration-500"
              style={{ width: `${Math.max(3, (Number(r.value || 0) / max) * 100)}%` }}
            />
          </div>
          <span className="w-24 shrink-0 text-right text-sm font-bold text-ink-900">{r.display}</span>
        </div>
      ))}
    </div>
  )
}

export default function Analytics() {
  const toast = useToast()
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(
    async (windowDays) => {
      setLoading(true)
      const res = await platformService.getAnalytics({ days: windowDays })
      if (res.error) {
        setError(res.error)
        setData(null)
        toast.error(res.error, 'Analytics unavailable')
      } else {
        setError(null)
        setData(res.data)
      }
      setLoading(false)
    },
    [toast]
  )

  useEffect(() => {
    load(days)
  }, [days, load])

  const conversion = useMemo(() => {
    if (!data || !data.orderCount) return 0
    return Math.round((data.paidCount / data.orderCount) * 1000) / 10
  }, [data])

  const methodRows = useMemo(() => {
    if (!data) return []
    const total = data.revenueByMethod.reduce((s, m) => s + Number(m.revenue || 0), 0)
    return data.revenueByMethod
      .slice()
      .sort((a, b) => b.revenue - a.revenue)
      .map((m) => ({
        key: m.method,
        label: PAYMENT_METHOD_MAP[m.method] || m.method,
        value: Number(m.revenue || 0),
        display: formatPrice(m.revenue),
        share: total ? Math.round((Number(m.revenue) / total) * 100) : 0,
      }))
  }, [data])

  const categoryRows = useMemo(() => {
    if (!data) return []
    return data.revenueByCategory.map((c) => ({
      key: c.name,
      label: c.name,
      value: Number(c.revenue || 0),
      display: formatPrice(c.revenue),
    }))
  }, [data])

  const statusRows = useMemo(() => {
    if (!data) return []
    return ORDER_STATUSES.map((s) => ({ ...s, count: data.ordersByStatus?.[s.value] || 0 })).filter(
      (s) => s.count > 0
    )
  }, [data])

  const maxStatusCount = Math.max(...statusRows.map((s) => s.count), 1)

  return (
    <div>
      <PageHeader
        title="Analytics"
        description="The platform nerve center — revenue, conversion and catalog performance at a glance."
        actions={
          <>
            <div className="flex items-center gap-1 rounded-xl border border-ink-100 bg-white p-1 shadow-soft">
              {WINDOWS.map((w) => (
                <button
                  key={w}
                  onClick={() => setDays(w)}
                  className={cn(
                    'rounded-lg px-3.5 py-1.5 text-sm font-bold transition-colors',
                    days === w
                      ? 'bg-super text-white shadow-sm'
                      : 'text-ink-500 hover:bg-super-softer hover:text-super-dark'
                  )}
                >
                  {w}d
                </button>
              ))}
            </div>
            <Button variant="ghost" size="sm" onClick={() => load(days)} disabled={loading}>
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
            </Button>
          </>
        }
      />

      {/* Failure state */}
      {error && !loading && (
        <Card>
          <EmptyState
            icon={BarChart3}
            title="Analytics unavailable"
            description={error}
            action={
              <Button className="bg-super hover:bg-super-dark focus-visible:ring-super/40" onClick={() => load(days)}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      )}

      {/* KPI row */}
      {!error && (
        <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-5">
          <StatCard
            loading={loading}
            title="Revenue"
            value={data ? formatPrice(data.revenue) : '—'}
            icon={CircleDollarSign}
            accent="purple"
            sub={`paid orders · last ${days} days`}
          />
          <StatCard
            loading={loading}
            title="Orders"
            value={data ? formatNumber(data.orderCount) : '—'}
            icon={ShoppingBag}
            accent="blue"
            sub={data ? `${formatNumber(data.paidCount)} paid` : ''}
          />
          <StatCard
            loading={loading}
            title="Avg order value"
            value={data ? formatPrice(data.avgOrderValue) : '—'}
            icon={Receipt}
            accent="indigo"
            sub="across paid orders"
          />
          <StatCard
            loading={loading}
            title="New users"
            value={data ? formatNumber(data.newUsers) : '—'}
            icon={UserPlus}
            accent="teal"
            sub={data ? `${formatNumber(data.customers)} customers total` : ''}
          />
          <StatCard
            loading={loading}
            title="Conversion"
            value={data ? `${conversion}%` : '—'}
            icon={Gauge}
            accent="green"
            sub="orders that ended paid"
          />
        </div>
      )}

      {/* Loading skeletons for charts */}
      {loading && !error && (
        <div className="space-y-4">
          <SkeletonCard />
          <div className="grid gap-4 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </div>
      )}

      {!error && !loading && data && (
        <div className="space-y-4">
          {/* Revenue trend */}
          <Card>
            <CardHeader
              title="Revenue trend"
              subtitle={`Paid revenue per day over the last ${data.windowDays} days — hover a bar for exact figures.`}
            />
            <div className="p-5">
              {data.revenueByDay.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="No revenue in this window"
                  description="Paid orders will draw the trend the moment they come in."
                  className="py-10"
                />
              ) : (
                <RevenueTrendChart series={data.revenueByDay} />
              )}
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Revenue by category */}
            <Card>
              <CardHeader title="Revenue by category" subtitle="Where the money comes from." />
              <div className="p-5">
                <HBarList
                  rows={categoryRows}
                  emptyIcon={Package}
                  emptyTitle="No category revenue"
                  emptyDescription="Sales in this window have no category data yet."
                />
              </div>
            </Card>

            {/* Payment methods */}
            <Card>
              <CardHeader title="Payment methods" subtitle="Share of paid revenue per method." />
              <div className="p-5">
                {methodRows.length === 0 ? (
                  <EmptyState
                    icon={CircleDollarSign}
                    title="No payments yet"
                    description="Method mix appears once orders are paid."
                    className="py-10"
                  />
                ) : (
                  <div className="space-y-3.5">
                    {methodRows.map((m) => (
                      <div key={m.key}>
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-ink-700">{m.label}</p>
                          <span className="shrink-0 text-sm font-bold text-ink-900">{m.display}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-super-softer">
                            <div
                              className="h-2 rounded-full bg-gradient-to-r from-super-dark to-super transition-all duration-500"
                              style={{ width: `${Math.max(3, m.share)}%` }}
                            />
                          </div>
                          <span className="w-9 shrink-0 text-right text-xs font-bold text-super-dark">{m.share}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            {/* Orders by status */}
            <Card>
              <CardHeader title="Orders by status" subtitle="Every order placed in the window." />
              <div className="p-5">
                {statusRows.length === 0 ? (
                  <EmptyState
                    icon={ShoppingBag}
                    title="No orders in this window"
                    description="Status chips appear with the first order."
                    className="py-10"
                  />
                ) : (
                  <div className="space-y-3">
                    {statusRows.map((s) => (
                      <div key={s.value} className="flex items-center gap-3">
                        <Badge color={s.color} className="w-28 justify-center">
                          {s.label}
                        </Badge>
                        <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-100">
                          <div
                            className={cn('h-2 rounded-full transition-all duration-500', STATUS_BAR_COLORS[s.value])}
                            style={{ width: `${Math.max(3, (s.count / maxStatusCount) * 100)}%` }}
                          />
                        </div>
                        <span className="w-8 shrink-0 text-right text-sm font-bold text-ink-800">
                          {formatNumber(s.count)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Top products */}
            <Card>
              <CardHeader title="Top products" subtitle="Ranked by revenue across paid orders." />
              <div className="px-5 py-2">
                {data.topProducts.length === 0 ? (
                  <EmptyState
                    icon={Package}
                    title="No product sales yet"
                    description="Best sellers appear after the first paid order."
                    className="py-10"
                  />
                ) : (
                  data.topProducts.map((p, i) => (
                    <div
                      key={`${p.name}-${i}`}
                      className="flex items-center gap-3 border-b border-ink-50 py-2.5 last:border-0"
                    >
                      <span
                        className={cn(
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold',
                          i === 0
                            ? 'bg-super text-white'
                            : i < 3
                            ? 'bg-super-softer text-super-dark'
                            : 'bg-ink-100 text-ink-500'
                        )}
                      >
                        {i + 1}
                      </span>
                      <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-800" title={p.name}>
                        {p.name || 'Product'}
                      </p>
                      <span className="shrink-0 text-xs text-ink-400">{formatNumber(p.units)} units</span>
                      <span className="w-24 shrink-0 text-right text-sm font-bold text-ink-900">
                        {formatPrice(p.revenue)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Card>

            {/* New users trend */}
            <Card>
              <CardHeader
                title="New users trend"
                subtitle={`Sign-ups per day · ${formatNumber(data.newUsers)} new in the last ${data.windowDays} days`}
              />
              <div className="p-5">
                {data.usersByDay.length === 0 ? (
                  <EmptyState
                    icon={UserPlus}
                    title="No sign-ups in this window"
                    description="New registrations will appear here daily."
                    className="py-10"
                  />
                ) : (
                  <UsersTrendChart series={data.usersByDay} />
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

/** Small violet bars for daily sign-ups */
function UsersTrendChart({ series }) {
  const max = Math.max(...series.map((d) => Number(d.count || 0)), 1)
  const labelEvery = Math.max(1, Math.ceil(series.length / 10))
  return (
    <div>
      <div className="flex h-28 items-end gap-[4px]">
        {series.map((d) => (
          <div
            key={d.date}
            className="group relative flex h-full min-w-0 flex-1 cursor-default items-end"
            title={`${shortDate(d.date)} — ${formatNumber(d.count)} new user${Number(d.count) === 1 ? '' : 's'}`}
          >
            <div
              className="w-full rounded-t bg-gradient-to-t from-super-dark/60 via-super/80 to-super-light transition-all duration-300 group-hover:opacity-75"
              style={{ height: `${Math.max(6, (Number(d.count || 0) / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-[4px]">
        {series.map((d, i) => (
          <div key={d.date} className="min-w-0 flex-1 truncate text-center text-[10px] font-semibold text-ink-400">
            {i % labelEvery === 0 ? shortDate(d.date) : ''}
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-center gap-6 text-xs text-ink-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-super" /> sign-ups per day
        </span>
        <span>Peak {formatNumber(max)}</span>
      </div>
    </div>
  )
}
