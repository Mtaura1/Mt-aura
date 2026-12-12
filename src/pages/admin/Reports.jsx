import { useCallback, useEffect, useState } from 'react'
import {
  CalendarDays,
  Download,
  TrendingUp,
  ShoppingCart,
  Boxes,
  Receipt,
  RefreshCw,
  BarChart3,
} from 'lucide-react'
import {
  Card,
  CardHeader,
  PageHeader,
  StatCard,
  Button,
  Input,
  Field,
  Badge,
  StatusBadge,
  EmptyState,
  SkeletonCard,
  Skeleton,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { formatPrice, formatNumber, cn } from '../../utils/format'
import { ORDER_STATUS_MAP } from '../../constants'

const PRESETS = [
  { key: '7', label: 'Last 7 days' },
  { key: '30', label: 'Last 30 days' },
  { key: '90', label: 'Last 90 days' },
  { key: 'month', label: 'This month' },
]

const STATUS_BAR_COLORS = {
  yellow: 'bg-amber-400',
  blue: 'bg-sky-500',
  indigo: 'bg-indigo-500',
  purple: 'bg-violet-500',
  green: 'bg-emerald-500',
  red: 'bg-red-500',
}

function toDateInput(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function shortDate(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Collapse daily series into at most ~24 bars (chunking consecutive days). */
function sampleDaily(daily, maxBars = 24) {
  if (!daily || daily.length === 0) return []
  if (daily.length <= maxBars) return daily.map((d) => ({ ...d, range: null }))
  const chunkSize = Math.ceil(daily.length / maxBars)
  const out = []
  for (let i = 0; i < daily.length; i += chunkSize) {
    const chunk = daily.slice(i, i + chunkSize)
    out.push({
      date: chunk[0].date,
      range: chunk.length > 1 ? `${shortDate(chunk[0].date)} – ${shortDate(chunk[chunk.length - 1].date)}` : null,
      revenue: chunk.reduce((s, d) => s + d.revenue, 0),
    })
  }
  return out
}

/** Sales reports — revenue, units, top products and status mix for a date range. */
export default function Reports() {
  const { profile } = useAuth()
  const adminId = profile?.role === 'admin' ? profile.id : null
  const toast = useToast()

  const [preset, setPreset] = useState('30')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)

  const run = useCallback(
    async (fromStr, toStr) => {
      if (!fromStr || !toStr) {
        toast.error('Pick both a start and end date.')
        return
      }
      setLoading(true)
      const res = await adminService.getSalesReport({
        from: new Date(`${fromStr}T00:00:00`).toISOString(),
        to: new Date(`${toStr}T23:59:59`).toISOString(),
        adminId,
      })
      setLoading(false)
      if (res.error) {
        setReport(null)
        toast.error(res.error)
        return
      }
      setReport(res.data)
    },
    [adminId, toast]
  )

  const applyPreset = useCallback(
    (key) => {
      const now = new Date()
      let start
      if (key === 'month') {
        start = new Date(now.getFullYear(), now.getMonth(), 1)
      } else {
        start = new Date()
        start.setHours(0, 0, 0, 0)
        start.setDate(start.getDate() - (Number(key) - 1))
      }
      const f = toDateInput(start)
      const t = toDateInput(now)
      setPreset(key)
      setFrom(f)
      setTo(t)
      run(f, t)
    },
    [run]
  )

  useEffect(() => {
    applyPreset('30')
  }, [applyPreset])

  const bars = sampleDaily(report?.daily)
  const maxRevenue = Math.max(...bars.map((b) => b.revenue), 1)
  const labelEvery = Math.max(1, Math.ceil(bars.length / 8))

  const statusEntries = Object.entries(report?.statusBreakdown || {}).sort((a, b) => b[1] - a[1])
  const statusTotal = statusEntries.reduce((s, [, v]) => s + v, 0) || 1

  const exportCsv = () => {
    if (!report) return
    const lines = []
    lines.push('MT Aura Sales Report')
    lines.push(`Period,${from} to ${to}`)
    lines.push('')
    lines.push('Summary')
    lines.push('Metric,Value')
    lines.push(`Revenue,${report.summary.revenue.toFixed(2)}`)
    lines.push(`Orders,${report.summary.orders}`)
    lines.push(`Units sold,${report.summary.unitsSold}`)
    lines.push(`Avg order value,${report.summary.avgOrderValue.toFixed(2)}`)
    lines.push('')
    lines.push('Daily revenue')
    lines.push('Date,Revenue')
    ;(report.daily || []).forEach((d) => lines.push(`${d.date},${d.revenue.toFixed(2)}`))
    lines.push('')
    lines.push('Top products')
    lines.push('Rank,Product,Units,Revenue')
    ;(report.topProducts || []).forEach((p, i) =>
      lines.push(`${i + 1},"${String(p.name).replace(/"/g, '""')}",${p.units},${Number(p.revenue).toFixed(2)}`)
    )
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'mt-aura-sales-report.csv'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    toast.success('Report exported as CSV.')
  }

  return (
    <>
      <PageHeader
        title="Sales reports"
        description="Revenue, units and product performance for your catalog."
        actions={
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!report || loading}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        }
      />

      {/* Controls */}
      <Card className="mb-5 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <Button
                key={p.key}
                variant={preset === p.key ? 'primary' : 'outline'}
                size="sm"
                onClick={() => applyPreset(p.key)}
              >
                <CalendarDays className="h-3.5 w-3.5" /> {p.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="From" className="sm:w-44">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To" className="sm:w-44">
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Button
              onClick={() => {
                setPreset('')
                run(from, to)
              }}
              loading={loading}
              className="sm:mb-0"
            >
              {!loading && <RefreshCw className="h-4 w-4" />} Run report
            </Button>
          </div>
        </div>
      </Card>

      {loading ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
          <Card className="p-5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-5 h-48 w-full rounded-xl" />
          </Card>
        </div>
      ) : !report || (report.summary.orders === 0 && (report.daily || []).length === 0 && (report.topProducts || []).length === 0) ? (
        <Card>
          <EmptyState
            icon={BarChart3}
            title="No sales in this period"
            description="Try a wider date range — revenue and units will chart here as paid orders come in."
            action={
              <Button variant="outline" onClick={() => applyPreset('90')}>
                Show last 90 days
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {/* Summary */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Revenue" value={formatPrice(report.summary.revenue)} sub="paid orders" icon={TrendingUp} accent="indigo" />
            <StatCard title="Orders" value={formatNumber(report.summary.orders)} sub={`period ${from} → ${to}`} icon={ShoppingCart} accent="blue" />
            <StatCard title="Units sold" value={formatNumber(report.summary.unitsSold)} sub="items purchased" icon={Boxes} accent="teal" />
            <StatCard title="Avg order value" value={formatPrice(report.summary.avgOrderValue)} sub="per order" icon={Receipt} accent="green" />
          </div>

          {/* Daily revenue chart */}
          <Card>
            <CardHeader title="Daily revenue" subtitle="Paid order revenue per day" />
            <div className="p-5">
              {bars.length === 0 ? (
                <p className="py-10 text-center text-sm text-ink-400">No paid revenue recorded in this period.</p>
              ) : (
                <>
                  <div className="flex h-48 items-end gap-1">
                    {bars.map((b, i) => {
                      const pct = Math.max(2, Math.round((b.revenue / maxRevenue) * 100))
                      return (
                        <div key={i} className="group relative flex h-full flex-1 items-end">
                          <div
                            className="w-full rounded-t bg-admin/70 transition-colors group-hover:bg-admin"
                            style={{ height: `${pct}%` }}
                            title={`${b.range || shortDate(b.date)}: ${formatPrice(b.revenue)}`}
                          />
                        </div>
                      )
                    })}
                  </div>
                  <div className="mt-2 flex gap-1">
                    {bars.map((b, i) => (
                      <span key={i} className="flex-1 truncate text-center text-[10px] text-ink-400">
                        {i % labelEvery === 0 ? shortDate(b.date) : ''}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Top products */}
            <Card>
              <CardHeader title="Top products" subtitle="Ranked by revenue in this period" />
              {(report.topProducts || []).length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-ink-400">No product sales recorded.</p>
              ) : (
                <ul className="divide-y divide-ink-50">
                  {(report.topProducts || []).map((p, i) => (
                    <li key={p.product_id || i} className="flex items-center gap-3 px-5 py-3">
                      <span
                        className={cn(
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold',
                          i < 3 ? 'bg-admin-softer text-admin' : 'bg-ink-100 text-ink-500'
                        )}
                      >
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-800">{p.name}</span>
                      <Badge color="gray">{formatNumber(p.units)} units</Badge>
                      <span className="w-24 text-right text-sm font-bold text-ink-900">{formatPrice(p.revenue)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Status mix */}
            <Card>
              <CardHeader title="Order status mix" subtitle="How orders in this period broke down" />
              {statusEntries.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-ink-400">No orders recorded in this period.</p>
              ) : (
                <ul className="space-y-4 p-5">
                  {statusEntries.map(([status, count]) => {
                    const meta = ORDER_STATUS_MAP[status]
                    const pct = Math.round((count / statusTotal) * 100)
                    return (
                      <li key={status}>
                        <div className="mb-1.5 flex items-center justify-between gap-3">
                          <StatusBadge value={status} map={ORDER_STATUS_MAP} label={meta?.label || status} />
                          <span className="text-xs font-semibold text-ink-500">
                            {count} · {pct}%
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                          <div
                            className={cn('h-full rounded-full', STATUS_BAR_COLORS[meta?.color] || 'bg-ink-400')}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
