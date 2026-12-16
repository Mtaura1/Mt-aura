import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, CircleDollarSign, Clock3, Info, StickyNote, XCircle } from 'lucide-react'
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  PageHeader,
  Pagination,
  StatusBadge,
  Tabs,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { cn, formatDateTime, formatPrice, initials, timeAgo } from '../../utils/format'

const PER_PAGE = 10

const REFUND_STATUS_MAP = {
  pending: { label: 'Pending', color: 'yellow' },
  completed: { label: 'Completed', color: 'green' },
  rejected: { label: 'Rejected', color: 'red' },
}

const TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'completed', label: 'Completed' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
]

const CHIP_TONES = {
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
  green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  violet: 'border-violet-200 bg-super-softer text-super-dark',
}

function Chip({ icon: Icon, label, value, tone = 'violet' }) {
  return (
    <div className={cn('flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5', CHIP_TONES[tone])}>
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/80">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wide opacity-70">{label}</p>
        <p className="font-display truncate text-sm font-extrabold">{value}</p>
      </div>
    </div>
  )
}

export default function Refunds() {
  const toast = useToast()
  const { profile } = useAuth()
  const [tab, setTab] = useState('pending')
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [stats, setStats] = useState({ pending: 0, completed: 0, completedVolume: 0, rejected: 0 })

  const statusFilter = tab === 'all' ? '' : tab

  const load = useCallback(async () => {
    setLoading(true)
    const res = await platformService.listRefunds({ page, perPage: PER_PAGE, status: statusFilter })
    if (res.error) {
      setError(res.error)
      setRows([])
      setTotal(0)
      setPages(1)
    } else {
      setError(null)
      setRows(res.items)
      setTotal(res.total)
      setPages(res.pages)
    }
    setLoading(false)
  }, [page, statusFilter])

  const loadStats = useCallback(async () => {
    const [pendingRes, completedRes, rejectedRes] = await Promise.all([
      platformService.listRefunds({ page: 1, perPage: 1, status: 'pending' }),
      platformService.listRefunds({ page: 1, perPage: 200, status: 'completed' }),
      platformService.listRefunds({ page: 1, perPage: 1, status: 'rejected' }),
    ])
    setStats({
      pending: pendingRes.total || 0,
      rejected: rejectedRes.total || 0,
      completed: completedRes.total || 0,
      completedVolume: (completedRes.items || []).reduce((sum, r) => sum + Number(r.amount || 0), 0),
    })
  }, [])

  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    loadStats()
  }, [loadStats])

  // Approve / reject flow
  const [action, setAction] = useState(null) // { refund, decision }
  const [acting, setActing] = useState(false)

  async function runDecision() {
    if (!action) return
    setActing(true)
    const res = await platformService.processRefund(action.refund.id, action.decision, profile?.id)
    setActing(false)
    if (res.error) {
      toast.error(res.error, 'Refund failed')
      setAction(null)
      return
    }
    if (action.decision === 'approve') {
      toast.success(
        `Refund of ${formatPrice(action.refund.amount)} for order ${
          action.refund.order?.order_number || '—'
        } completed. The customer has been notified.`,
        'Refund approved'
      )
    } else {
      toast.success(
        `Refund request for order ${action.refund.order?.order_number || '—'} was rejected.`,
        'Request rejected'
      )
    }
    setAction(null)
    load()
    loadStats()
  }

  const tabCounts = useMemo(
    () => ({
      pending: stats.pending,
      completed: stats.completed,
      rejected: stats.rejected,
      all: stats.pending + stats.completed + stats.rejected,
    }),
    [stats]
  )

  const columns = [
    {
      key: 'requested',
      label: 'Requested',
      render: (row) => (
        <div>
          <p className="text-sm font-semibold text-ink-800">{formatDateTime(row.created_at)}</p>
          <p className="mt-0.5 text-xs text-ink-400">{timeAgo(row.created_at)}</p>
        </div>
      ),
    },
    {
      key: 'order',
      label: 'Order',
      render: (row) => (
        <div>
          <p className="font-bold text-ink-900">{row.order?.order_number || '—'}</p>
          <p className="mt-0.5 text-xs text-ink-400">Order total {formatPrice(row.order?.total)}</p>
          {row.note ? (
            <p className="mt-1.5 flex items-start gap-1 text-xs italic text-ink-500" title={row.note}>
              <StickyNote className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" />
              <span className="line-clamp-2">{row.note}</span>
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (row) => {
        const c = row.order?.customer
        if (!c) return <span className="text-ink-300">—</span>
        return (
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-super-softer text-[11px] font-bold text-super-dark">
              {initials(c.full_name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink-800">{c.full_name || 'Customer'}</p>
              <p className="truncate text-xs text-ink-400">{c.email}</p>
            </div>
          </div>
        )
      },
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      render: (row) => <span className="font-bold text-ink-900">{formatPrice(row.amount)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge value={row.status} map={REFUND_STATUS_MAP} />,
    },
    {
      key: 'processed',
      label: 'Processed',
      render: (row) =>
        row.processed_at ? (
          <div>
            <p className="text-sm text-ink-700">{formatDateTime(row.processed_at)}</p>
            <p className="mt-0.5 text-xs text-ink-400">{timeAgo(row.processed_at)}</p>
          </div>
        ) : (
          <span className="text-ink-300">—</span>
        ),
    },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (row) => {
        if (row.status !== 'pending') return <span className="text-ink-300">—</span>
        return (
          <div className="flex justify-end gap-1.5">
            <Button size="xs" variant="success" onClick={() => setAction({ refund: row, decision: 'approve' })}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
            </Button>
            <Button size="xs" variant="danger" onClick={() => setAction({ refund: row, decision: 'reject' })}>
              <XCircle className="h-3.5 w-3.5" /> Reject
            </Button>
          </div>
        )
      },
    },
  ]

  const activeTabLabel = TABS.find((t) => t.key === tab)?.label || 'All'

  return (
    <div>
      <PageHeader
        title="Refunds"
        description="Review, approve or reject refund requests — approvals settle the linked payment automatically."
      />

      {/* Summary chips */}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Chip icon={Clock3} label="Pending approvals" value={`${stats.pending} requests`} tone="amber" />
        <Chip icon={CircleDollarSign} label="Completed volume" value={formatPrice(stats.completedVolume)} tone="violet" />
        <Chip icon={CheckCircle2} label="Completed refunds" value={`${stats.completed} processed`} tone="green" />
      </div>

      {/* Info banner */}
      <div className="mb-4 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-500" />
        <p className="text-sm leading-relaxed text-sky-900">
          Approving a refund marks the order payment as <b>refunded</b>, completes the linked return request and
          notifies the customer automatically. Rejected requests leave the payment untouched and are archived here
          for the audit trail.
        </p>
      </div>

      {error && (
        <Card className="mb-4 flex flex-col items-start gap-2 !border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium text-amber-800">Couldn't load refunds — {error}</p>
          <Button size="sm" variant="outline" onClick={load}>
            Try again
          </Button>
        </Card>
      )}

      {!error && (
        <Card>
          <div className="px-2 pt-1">
            <Tabs
              tabs={TABS.map((t) => ({ ...t, count: tabCounts[t.key] }))}
              active={tab}
              accent="super"
              onChange={(key) => {
                setTab(key)
                setPage(1)
              }}
            />
          </div>
          <DataTable
            columns={columns}
            data={rows}
            loading={loading && !error}
            emptyTitle={`No ${activeTabLabel.toLowerCase()} refunds`}
            emptyDescription={
              tab === 'pending'
                ? 'The refund queue is clear — approved returns will land here for a final money decision.'
                : 'Nothing recorded under this tab yet.'
            }
          />
          <div className="px-4">
            <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="refunds" />
          </div>
        </Card>
      )}

      {/* Approve confirmation */}
      <ConfirmDialog
        open={!!action && action.decision === 'approve'}
        onClose={() => !acting && setAction(null)}
        onConfirm={runDecision}
        loading={acting}
        variant="success"
        title="Approve this refund?"
        confirmText="Approve refund"
        message={
          action
            ? `Approve the refund of ${formatPrice(action.refund.amount)} for order ${
                action.refund.order?.order_number || '—'
              }?${action.refund.note ? ` Note: ${action.refund.note}` : ''} The linked payment will be marked as refunded, the return request completed and the customer notified. This cannot be undone.`
            : ''
        }
      />

      {/* Reject confirmation */}
      <ConfirmDialog
        open={!!action && action.decision === 'reject'}
        onClose={() => !acting && setAction(null)}
        onConfirm={runDecision}
        loading={acting}
        variant="danger"
        title="Reject this refund?"
        confirmText="Reject request"
        message={
          action
            ? `Reject the refund request for order ${action.refund.order?.order_number || '—'}? The customer's payment stays as-is and the request is closed permanently.`
            : ''
        }
      />
    </div>
  )
}
