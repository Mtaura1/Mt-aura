import { useCallback, useEffect, useState } from 'react'
import { RotateCcw, Info, CheckCircle2, XCircle, PackageCheck } from 'lucide-react'
import {
  Card,
  PageHeader,
  DataTable,
  Pagination,
  Tabs,
  Button,
  Modal,
  Textarea,
  Input,
  Field,
  StatusBadge,
  Badge,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { formatDate, formatPrice, truncate } from '../../utils/format'
import { RETURN_STATUSES, RETURN_STATUS_MAP } from '../../constants'

const PER_PAGE = 10

/** Return request review desk — approve, reject or complete customer returns. */
export default function Returns() {
  const { profile } = useAuth()
  const toast = useToast()

  const [tab, setTab] = useState('')
  const [page, setPage] = useState(1)
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState(null)
  const [note, setNote] = useState('')
  const [refund, setRefund] = useState('')
  const [refundError, setRefundError] = useState(null)
  const [busy, setBusy] = useState(null) // 'approved' | 'rejected' | 'completed'

  const load = useCallback(async () => {
    setLoading(true)
    const res = await adminService.listReturns({ page, perPage: PER_PAGE, status: tab })
    setItems(res.items || [])
    setTotal(res.total || 0)
    setPages(res.pages || 1)
    if (res.error) toast.error(res.error)
    setLoading(false)
  }, [page, tab, toast])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    setPage(1)
  }, [tab])

  const openReview = (row) => {
    setActive(row)
    setNote(row.admin_note || '')
    const defaultRefund =
      row.refund_amount !== null && row.refund_amount !== undefined
        ? String(row.refund_amount)
        : String(((Number(row.item?.unit_price) || 0) * (Number(row.item?.quantity) || 0)).toFixed(2))
    setRefund(defaultRefund)
    setRefundError(null)
  }

  const decide = async (status) => {
    if (!active) return
    if (status === 'approved') {
      const amount = Number(refund)
      if (refund === '' || Number.isNaN(amount) || amount <= 0) {
        setRefundError('Enter a refund amount greater than 0.')
        return
      }
    }
    setBusy(status)
    const payload = { status, handledBy: profile?.id, adminNote: note.trim() }
    if (status === 'approved') payload.refundAmount = Number(Number(refund).toFixed(2))
    if (status === 'rejected') payload.refundAmount = null
    if (status === 'completed') payload.refundAmount = active.refund_amount ?? null

    const res = await adminService.updateReturnStatus(active.id, payload)
    setBusy(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      status === 'approved'
        ? 'Return approved — refund record created for the Super Admin.'
        : status === 'rejected'
          ? 'Return request rejected.'
          : 'Return marked as completed.'
    )
    setActive(null)
    load()
  }

  const columns = [
    {
      key: 'requested',
      label: 'Requested',
      render: (r) => <span className="text-ink-600">{formatDate(r.created_at)}</span>,
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink-700">{r.requester?.full_name || 'Unknown'}</p>
          <p className="truncate text-xs text-ink-400">{r.requester?.email || '—'}</p>
        </div>
      ),
    },
    {
      key: 'item',
      label: 'Item',
      render: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink-700">{r.item?.product_name || '—'}</p>
          <p className="text-xs text-ink-400">Qty {r.item?.quantity ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'order',
      label: 'Order',
      render: (r) => <span className="font-mono text-xs font-semibold text-ink-600">{r.order?.order_number || '—'}</span>,
    },
    {
      key: 'reason',
      label: 'Reason',
      render: (r) => <span className="text-ink-500">{truncate(r.reason, 40) || '—'}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <StatusBadge value={r.status} map={RETURN_STATUS_MAP} />,
    },
    {
      key: 'refund',
      label: 'Refund',
      align: 'right',
      render: (r) =>
        r.refund_amount !== null && r.refund_amount !== undefined ? (
          <span className="font-bold text-emerald-600">{formatPrice(r.refund_amount)}</span>
        ) : (
          <span className="text-ink-300">—</span>
        ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <Button variant="outline" size="sm" onClick={() => openReview(r)}>
          <RotateCcw className="h-3.5 w-3.5" /> Review
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader title="Return requests" description="Review customer return requests and decide refunds." />

      <Card className="overflow-hidden">
        <div className="px-4 pt-2">
          <Tabs
            accent="admin"
            tabs={[{ key: '', label: 'All' }, ...RETURN_STATUSES.map((s) => ({ key: s.value, label: s.label }))]}
            active={tab}
            onChange={setTab}
          />
        </div>

        <DataTable
          columns={columns}
          data={items}
          loading={loading}
          rowKey="id"
          emptyTitle={tab ? `No ${RETURN_STATUS_MAP[tab]?.label.toLowerCase()} requests` : 'No return requests'}
          emptyDescription={
            tab
              ? `Nothing with status "${RETURN_STATUS_MAP[tab]?.label}" right now.`
              : 'Customer return requests will appear here for review.'
          }
        />
        <div className="border-t border-ink-100 px-4">
          <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="requests" />
        </div>
      </Card>

      {/* Review modal */}
      <Modal
        open={!!active}
        onClose={() => setActive(null)}
        size="lg"
        title="Review return request"
        description={active ? `Requested on ${formatDate(active.created_at)}` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setActive(null)} disabled={!!busy}>
              Close
            </Button>
            {active?.status === 'approved' && (
              <Button
                variant="secondary"
                onClick={() => decide('completed')}
                loading={busy === 'completed'}
                disabled={!!busy && busy !== 'completed'}
              >
                <PackageCheck className="h-4 w-4" /> Mark completed
              </Button>
            )}
            {active?.status === 'pending' && (
              <Button variant="danger" onClick={() => decide('rejected')} loading={busy === 'rejected'} disabled={!!busy && busy !== 'rejected'}>
                <XCircle className="h-4 w-4" /> Reject
              </Button>
            )}
            {active?.status === 'pending' && (
              <Button variant="success" onClick={() => decide('approved')} loading={busy === 'approved'} disabled={!!busy && busy !== 'approved'}>
                <CheckCircle2 className="h-4 w-4" /> Approve
              </Button>
            )}
          </>
        }
      >
        {active && (
          <div className="space-y-5">
            {/* Details */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-ink-50 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Customer</p>
                <p className="mt-1 text-sm font-semibold text-ink-800">{active.requester?.full_name || 'Unknown'}</p>
                <p className="text-xs text-ink-500">{active.requester?.email || '—'}</p>
              </div>
              <div className="rounded-xl bg-ink-50 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Order</p>
                <p className="mt-1 text-sm font-semibold text-ink-800">{active.order?.order_number || '—'}</p>
                <p className="text-xs text-ink-500">Order total {formatPrice(active.order?.total)}</p>
              </div>
              <div className="rounded-xl bg-ink-50 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Item</p>
                <p className="mt-1 text-sm font-semibold text-ink-800">{active.item?.product_name || '—'}</p>
                <p className="text-xs text-ink-500">
                  {active.item?.quantity ?? '—'} × {formatPrice(active.item?.unit_price)} ={' '}
                  {formatPrice((Number(active.item?.unit_price) || 0) * (Number(active.item?.quantity) || 0))}
                </p>
              </div>
              <div className="rounded-xl bg-ink-50 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Current status</p>
                <div className="mt-1.5">
                  <StatusBadge value={active.status} map={RETURN_STATUS_MAP} />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-ink-100 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Reason</p>
              <p className="mt-1 text-sm font-semibold text-ink-800">{active.reason || '—'}</p>
              {active.description && (
                <>
                  <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-ink-400">Customer description</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-600">{active.description}</p>
                </>
              )}
            </div>

            {/* Decision inputs */}
            <div className="space-y-4">
              <Field label="Admin note" hint="Shared with the customer in the return notification.">
                <Textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Approved — please ship the item back within 7 days."
                />
              </Field>
              <Field
                label="Refund amount (USD)"
                error={refundError}
                hint="Defaults to the item line total. Only applied when approving."
              >
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={refund}
                  onChange={(e) => {
                    setRefund(e.target.value)
                    setRefundError(null)
                  }}
                  error={refundError}
                />
              </Field>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-sky-50 p-3.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
              <p className="text-xs leading-relaxed text-sky-800">
                Approving automatically creates a refund record for the Super Admin to process. The customer is notified
                the moment you decide.
              </p>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
