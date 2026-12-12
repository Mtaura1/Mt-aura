import { useCallback, useEffect, useState } from 'react'
import {
  BarChart3,
  Boxes,
  CircleDollarSign,
  Download,
  Printer,
  Receipt,
  ShoppingBag,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  Field,
  Input,
  PageHeader,
  SkeletonCard,
  StatCard,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { ORDER_STATUSES } from '../../constants'
import { cn, formatDate, formatNumber, formatPrice } from '../../utils/format'
import { useToast } from '../../context/ToastContext'

const PRESETS = [
  { key: '7', label: 'Last 7 days', days: 7 },
  { key: '30', label: 'Last 30 days', days: 30 },
  { key: '90', label: 'Last 90 days', days: 90 },
  { key: 'month', label: 'This month' },
]

const STATUS_BAR_COLORS = {
  pending: 'bg-amber-400',
  confirmed: 'bg-sky-400',
  processing: 'bg-indigo-400',
  shipped: 'bg-violet-400',
  delivered: 'bg-emerald-400',
  cancelled: 'bg-red-400',
}

function toDateInput(d) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function daysAgoInput(days) {
  return toDateInput(new Date(Date.now() - (days - 1) * 86400000))
}

function shortDate(day) {
  const d = new Date(`${day}T00:00:00`)
  if (Number.isNaN(d.getTime())) return day
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function Reports() {
  const toast = useToast()
  const [activePreset, setActivePreset] = useState('30')
  const [fromInput, setFromInput] = useState(daysAgoInput(30))
  const [toInput, setToInput] = useState(toDateInput(new Date()))
  const [report, setReport] = useState(null)
  const [ranPeriod, setRanPeriod] = useState(null) // { from, to } labels
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const runReport = useCallback(
    async (from = fromInput, to = toInput, presetKey = null) => {
      if (!from || !to) {
        toast.error('Pick both a start and end date before running the report.', 'Range required')
        return
      }
      if (from > to) {
        toast.error('The start date must be before the end date.', 'Invalid range')
        return
      }
      setLoading(true)
      const res = await adminService.getSalesReport({
        from: new Date(`${from}T00:00:00`).toISOString(),
        to: new Date(`${to}T23:59:59.999`).toISOString(),
      })
      setLoading(false)
      if (res.error) {
        setError(res.error)
        setReport(null)
        toast.error(res.error, 'Report failed')
        return
      }
      setError(null)
      setReport(res.data)
      setRanPeriod({ from, to })
    },
    [fromInput, toInput, toast]
  )

  // Run the default 30-day report on mount
  useEffect(() => {
    runReport()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function applyPreset(preset) {
    setActivePreset(preset.key)
    let from
    const to = toDateInput(new Date())
    if (preset.key === 'month') {
      const now = new Date()
      from = toDateInput(new Date(now.getFullYear(), now.getMonth(), 1))
    } else {
      from = daysAgoInput(preset.days)
    }
    setFromInput(from)
    setToInput(to)
    runReport(from, to, preset.key)
  }

  function setCustomFrom(v) {
    setFromInput(v)
    setActivePreset('custom')
  }

  function setCustomTo(v) {
    setToInput(v)
    setActivePreset('custom')
  }

  function exportCsv() {
    if (!report) return
    const lines = []
    lines.push('MT Aura — Platform Sales Report')
    lines.push(`Period,${ranPeriod?.from || fromInput} to ${ranPeriod?.to || toInput}`)
    lines.push('')
    lines.push('Summary')
    lines.push('Metric,Value')
    lines.push(`Revenue,${Number(report.summary.revenue || 0).toFixed(2)}`)
    lines.push(`Orders,${report.summary.orders || 0}`)
    lines.push(`Units sold,${report.summary.unitsSold || 0}`)
    lines.push(`Avg order value,${Number(report.summary.avgOrderValue || 0).toFixed(2)}`)
    lines.push('')
    lines.push('Daily revenue')
    lines.push('Date,Revenue (PKR)')
    report.daily.forEach((d) => lines.push(`${d.date},${Number(d.revenue).toFixed(2)}`))
    lines.push('')
    lines.push('Top products')
    lines.push('Rank,Product,Units,Revenue (PKR)')
    report.topProducts.forEach((p, i) =>
      lines.push(`${i + 1},"${String(p.name || '').replace(/"/g, '""')}",${p.units},${Number(p.revenue).toFixed(2)}`)
    )
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'mt-aura-platform-report.csv'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast.success('mt-aura-platform-report.csv downloaded.', 'Export ready')
  }

  const statusRows = report
    ? ORDER_STATUSES.map((s) => ({ ...s, count: report.statusBreakdown?.[s.value] || 0 })).filter((s) => s.count > 0)
    : []
  const statusTotal = statusRows.reduce((sum, s) => sum + s.count, 0)

  const topProductColumns = [
    {
      key: 'rank',
      label: 'Rank',
      render: (row, index) => (
        <Badge color={index === 0 ? 'purple' : index < 3 ? 'indigo' : 'gray'}>#{index + 1}</Badge>
      ),
    },
    {
      key: 'name',
      label: 'Product',
      render: (row) => <span className="font-semibold text-ink-800">{row.name || 'Product'}</span>,
    },
    { key: 'units', label: 'Units', align: 'right', render: (row) => formatNumber(row.units) },
    {
      key: 'revenue',
      label: 'Revenue',
      align: 'right',
      render: (row) => <span className="font-bold text-ink-900">{formatPrice(row.revenue)}</span>,
    },
  ]

  const isEmpty = report && report.summary.orders === 0 && report.daily.length === 0 && report.topProducts.length === 0

  return (
    <div>
      <PageHeader
        title="Reports"
        description="Platform-wide sales reporting — pick a window, run the numbers and share the results."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()} disabled={!report}>
              <Printer className="h-4 w-4" /> Print
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!report || isEmpty}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />

      {/* Controls */}
      <Card className="mb-4 print:hidden">
        <CardHeader
          title="Report range"
          subtitle="Jump to a preset or fine-tune custom dates, then run the platform-wide report."
          action={
            <Button
              size="sm"
              className="bg-super hover:bg-super-dark focus-visible:ring-super/40"
              onClick={() => runReport()}
              loading={loading}
            >
              Run report
            </Button>
          }
        />
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.key}
                onClick={() => applyPreset(preset)}
                className={cn(
                  'rounded-xl px-4 py-2 text-sm font-bold transition-colors',
                  activePreset === preset.key
                    ? 'bg-super text-white shadow-sm'
                    : 'border border-ink-200 bg-white text-ink-600 hover:border-super hover:bg-super-softer hover:text-super-dark'
                )}
              >
                {preset.label}
              </button>
            ))}
            {activePreset === 'custom' && (
              <span className="inline-flex items-center rounded-xl bg-super-softer px-4 py-2 text-sm font-bold text-super-dark">
                Custom range
              </span>
            )}
          </div>
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Field label="From">
              <Input type="date" value={fromInput} max={toInput} onChange={(e) => setCustomFrom(e.target.value)} />
            </Field>
            <Field label="To">
              <Input type="date" value={toInput} min={fromInput} onChange={(e) => setCustomTo(e.target.value)} />
            </Field>
            <div className="hidden sm:block sm:w-px sm:self-stretch sm:bg-ink-100" aria-hidden="true" />
          </div>
        </div>
      </Card>

      {/* Loading skeletons */}
      {loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}

      {/* Failure */}
      {!loading && error && (
        <Card>
          <EmptyState
            icon={BarChart3}
            title="Report failed"
            description={error}
            action={
              <Button className="bg-super hover:bg-super-dark focus-visible:ring-super/40" onClick={() => runReport()}>
                Try again
              </Button>
            }
          />
        </Card>
      )}

      {/* Report body */}
      {!loading && !error && report && (
        <div className="space-y-4">
          {/* Summary */}
          <Card>
            <CardHeader
              title="Summary"
              subtitle={
                ranPeriod
                  ? `${formatDate(ranPeriod.from)} — ${formatDate(ranPeriod.to)} · platform-wide`
                  : 'Platform-wide'
              }
            />
            <div className="grid grid-cols-2 gap-4 p-5 xl:grid-cols-4">
              <StatCard
                title="Revenue"
                value={formatPrice(report.summary.revenue)}
                icon={CircleDollarSign}
                accent="purple"
                sub="paid, non-cancelled orders"
              />
              <StatCard
                title="Orders"
                value={formatNumber(report.summary.orders)}
                icon={ShoppingBag}
                accent="blue"
                sub="placed in range"
              />
              <StatCard
                title="Units sold"
                value={formatNumber(report.summary.unitsSold)}
                icon={Boxes}
                accent="teal"
                sub="items across all orders"
              />
              <StatCard
                title="Avg order value"
                value={formatPrice(report.summary.avgOrderValue)}
                icon={Receipt}
                accent="indigo"
                sub="revenue ÷ orders"
              />
            </div>
          </Card>

          {isEmpty ? (
            <Card>
              <EmptyState
                icon={BarChart3}
                title="No sales in this period"
                description="No orders were placed in the selected window — widen the range and run the report again."
              />
            </Card>
          ) : (
            <>
              {/* Daily revenue */}
              <Card>
                <CardHeader title="Daily revenue" subtitle="Paid revenue per day — hover bars for exact figures." />
                <div className="p-5">
                  {report.daily.length === 0 ? (
                    <EmptyState icon={BarChart3} title="No paid revenue recorded" className="py-10" />
                  ) : (
                    <DailyChart daily={report.daily} />
                  )}
                </div>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                {/* Top products */}
                <Card>
                  <CardHeader title="Top products" subtitle="Ranked by revenue in the selected range." />
                  <DataTable
                    columns={topProductColumns}
                    data={report.topProducts}
                    emptyTitle="No product sales recorded"
                  />
                </Card>

                {/* Status mix */}
                <Card>
                  <CardHeader title="Status mix" subtitle="How orders in the range are distributed." />
                  <div className="p-5">
                    {statusRows.length === 0 ? (
                      <EmptyState icon={ShoppingBag} title="No orders in this period" className="py-10" />
                    ) : (
                      <div className="space-y-3.5">
                        {statusRows.map((s) => (
                          <div key={s.value} className="flex items-center gap-3">
                            <Badge color={s.color} className="w-28 justify-center">
                              {s.label}
                            </Badge>
                            <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-100">
                              <div
                                className={cn('h-2.5 rounded-full transition-all duration-500', STATUS_BAR_COLORS[s.value])}
                                style={{ width: `${Math.max(3, (s.count / statusTotal) * 100)}%` }}
                              />
                            </div>
                            <span className="w-20 shrink-0 text-right text-sm text-ink-600">
                              {formatNumber(s.count)}
                              <span className="ml-1 text-xs text-ink-400">
                                ({Math.round((s.count / statusTotal) * 100)}%)
                              </span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Indigo-toned CSS bar chart for daily revenue */
function DailyChart({ daily }) {
  const max = Math.max(...daily.map((d) => Number(d.revenue || 0)), 1)
  const labelEvery = Math.max(1, Math.ceil(daily.length / 8))
  return (
    <div>
      <div className="flex h-48 items-end gap-[3px]">
        {daily.map((d) => (
          <div
            key={d.date}
            className="group relative flex h-full min-w-0 flex-1 cursor-default items-end"
            title={`${shortDate(d.date)} — ${formatPrice(d.revenue)}`}
          >
            <div
              className="w-full rounded-t-md bg-gradient-to-t from-admin-darker via-admin-dark to-admin transition-all duration-300 group-hover:opacity-75"
              style={{ height: `${Math.max(3, (Number(d.revenue || 0) / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-[3px]">
        {daily.map((d, i) => (
          <div key={d.date} className="min-w-0 flex-1 truncate text-center text-[10px] font-semibold text-ink-400">
            {i % labelEvery === 0 ? shortDate(d.date) : ''}
          </div>
        ))}
      </div>
    </div>
  )
}
